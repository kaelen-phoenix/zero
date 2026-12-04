import { afterEach, describe, expect, it } from "vitest";
import { factoryStatus, requestWork } from "../src/app.js";
import { runDaemon } from "../src/daemon.js";
import { formatStatus } from "../src/format.js";
import { linePaused, linePauseKey, pauseLine, resumeLine } from "../src/line-pause.js";
import { cleanup, fakeAgents, gitRepo, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const passes = `node -e "process.exit(0)"`;

function factory() {
  return testFactory({
    level: "L2",
    isolation: "worktree",
    lines: [
      { name: "newoman", repo: gitRepo(), verify: [passes] },
      { name: "otra", repo: gitRepo(), verify: [passes] },
    ],
  });
}

const builder = () => fakeAgents({ build: (req) => void writeTree(req.cwd, { [`src/${Math.random().toString(36).slice(2)}.ts`]: "ok" }) });

describe("pausing a line", () => {
  it("pauses and resumes it", () => {
    const ctx = factory();
    const paused = pauseLine(ctx, "newoman");
    expect(paused.changed).toBe(true);
    expect(paused.text).toContain("en pausa");
    const since = linePaused(ctx.store, "newoman");
    expect(since).toBe(new Date(since!).toISOString());
    expect(linePaused(ctx.store, "otra")).toBeUndefined();
    const resumed = resumeLine(ctx, "newoman");
    expect(resumed.changed).toBe(true);
    expect(resumed.text).toContain("reanudada");
    expect(linePaused(ctx.store, "newoman")).toBeUndefined();
  });

  it("an unknown line is an error naming the lines, and nothing is written", () => {
    const ctx = factory();
    expect(() => pauseLine(ctx, "no-existe")).toThrow(/newoman, otra/);
    expect(ctx.store.getKv(linePauseKey("no-existe"))).toBeUndefined();
    expect(() => resumeLine(ctx, "no-existe")).toThrow(/newoman, otra/);
  });

  it("pausing twice keeps the first start and says it already was paused", () => {
    const ctx = factory();
    pauseLine(ctx, "newoman", new Date("2026-12-01T10:00:00Z"));
    const again = pauseLine(ctx, "newoman", new Date("2026-12-02T10:00:00Z"));
    expect(again.changed).toBe(false);
    expect(again.text).toContain("ya estaba en pausa");
    expect(linePaused(ctx.store, "newoman")).toBe("2026-12-01T10:00:00.000Z");
  });

  it("resuming a line that is not paused does not fail", () => {
    const ctx = factory();
    const r = resumeLine(ctx, "newoman");
    expect(r.changed).toBe(false);
    expect(r.text).toContain("no estaba en pausa");
  });
});

describe("a paused line's jobs", () => {
  it("wait queued while the other line's jobs run, and start once it is resumed", async () => {
    const ctx = factory();
    pauseLine(ctx, "newoman");
    const waits = requestWork(ctx, { text: "espera", line: "newoman" }).job;
    const runs = requestWork(ctx, { text: "corre", line: "otra" }).job;
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => builder().runner });
    expect(ctx.store.getJob(runs.id)!.status).toBe("delivered");
    expect(ctx.store.getJob(waits.id)!.status).toBe("queued");

    resumeLine(ctx, "newoman");
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => builder().runner });
    expect(ctx.store.getJob(waits.id)!.status).toBe("delivered");
  });

  it("do not hold back a low-priority job of another line", async () => {
    const ctx = factory();
    pauseLine(ctx, "newoman");
    const waits = requestWork(ctx, { text: "espera", line: "newoman" }).job;
    const low = requestWork(ctx, { text: "de a poco", line: "otra", priority: "baja" }).job;
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => builder().runner });
    expect(ctx.store.getJob(low.id)!.status).toBe("delivered");
    expect(ctx.store.getJob(waits.id)!.status).toBe("queued");
  });

  it("a request for a paused line is queued and says it waits", () => {
    const ctx = factory();
    pauseLine(ctx, "newoman");
    const r = requestWork(ctx, { text: "espera", line: "newoman" });
    expect(r.job.status).toBe("queued");
    expect(r.next).toContain("está en pausa");
    expect(r.next).toContain("espera en la cola hasta que la reanudes");
    expect(requestWork(ctx, { text: "normal", line: "otra" }).next).not.toContain("en pausa");
  });

  it("the status shows the paused line, since when and its queued jobs", () => {
    const ctx = factory();
    const { since } = pauseLine(ctx, "newoman");
    requestWork(ctx, { text: "espera", line: "newoman" });
    requestWork(ctx, { text: "otra cosa", line: "otra" });
    const status = factoryStatus(ctx);
    expect(status.pausedLines).toEqual([{ line: "newoman", since, queued: 1 }]);
    const text = formatStatus(status);
    expect(text).toContain("Línea newoman en pausa");
    expect(text).toContain("1 trabajo espera");
    resumeLine(ctx, "newoman");
    expect(factoryStatus(ctx).pausedLines).toEqual([]);
    expect(formatStatus(factoryStatus(ctx))).not.toContain("en pausa");
  });
});
