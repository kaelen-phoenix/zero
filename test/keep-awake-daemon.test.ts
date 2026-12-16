import { afterEach, describe, expect, it, vi } from "vitest";
import { requestWork, factoryStatus } from "../src/app.js";
import { runDaemon } from "../src/daemon.js";
import { formatStatus } from "../src/format.js";
import { KEEP_AWAKE_KEY, type Helper, type Spawner } from "../src/keep-awake.js";
import { overviewPage } from "../src/panel/html.js";
import { cleanup, fakeAgents, gitRepo, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const passes = `node -e "process.exit(0)"`;
const noBox = { ready: false, image: "zero-box:test", problems: [], checkedAt: "2026-11-05T00:00:00Z" };

function factory(over: Record<string, unknown> = {}) {
  return testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo: gitRepo(), verify: [passes] }], ...over });
}

function spawns() {
  const log: { pid: number; killed: boolean; args: string[] }[] = [];
  const spawner: Spawner = (_c, args) => {
    const entry = { pid: 1000 + log.length, killed: false, args };
    log.push(entry);
    const h: Helper = { pid: entry.pid, kill: () => void (entry.killed = true), onExit: () => {} };
    return h;
  };
  return { log, spawner };
}

async function until(cond: () => boolean) {
  await vi.waitFor(() => expect(cond()).toBe(true), { timeout: 10_000, interval: 5 });
}

describe("keep awake in the daemon", () => {
  it("working: holds while a job runs and kills the helper at shutdown, saying so in status and panel", async () => {
    const ctx = factory();
    const s = spawns();
    let during = "";
    const agents = fakeAgents({
      build: async (req) => {
        await until(() => s.log.length > 0);
        during = JSON.stringify(factoryStatus(ctx).keepAwake) + formatStatus(factoryStatus(ctx)) + overviewPage(factoryStatus(ctx), ["demo"], "nonce");
        writeTree(req.cwd, { "src/a.ts": "ok" });
      },
    });
    requestWork(ctx, { text: "trabajo" });
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => agents.runner, inspectBox: () => noBox, keepAwake: { platform: "linux", pid: 4242, spawner: s.spawner, inContainer: () => false } });
    expect(s.log).toHaveLength(1);
    expect(s.log[0]!.args.join(" ")).toContain("4242");
    expect(s.log[0]!.killed).toBe(true);
    expect(during).toContain("mantiene la máquina despierta (1 trabajo corriendo)");
    expect(ctx.store.getKv(KEEP_AWAKE_KEY)).toBeUndefined();
    expect(formatStatus(factoryStatus(ctx))).toContain("la máquina puede dormirse");
  });

  it("restart: a second daemon takes its own hold with its own pid", async () => {
    const ctx = factory({ keepAwake: "always" });
    const first = spawns();
    const second = spawns();
    const common = { once: true, pollMs: 10, agentRunner: () => fakeAgents({}).runner, inspectBox: () => noBox } as const;
    await runDaemon(ctx, { ...common, keepAwake: { platform: "linux", pid: 1, spawner: first.spawner, inContainer: () => false } });
    await runDaemon(ctx, { ...common, keepAwake: { platform: "linux", pid: 2, spawner: second.spawner, inContainer: () => false } });
    expect(first.log).toHaveLength(1);
    expect(first.log[0]!.killed).toBe(true);
    expect(second.log).toHaveLength(1);
    expect(second.log[0]!.args.join(" ")).toContain("kill -0 2 ");
  });

  it("off: nothing is spawned with a job running", async () => {
    const ctx = factory({ keepAwake: "off" });
    const s = spawns();
    requestWork(ctx, { text: "trabajo" });
    const agents = fakeAgents({ build: (req) => void writeTree(req.cwd, { "src/a.ts": "ok" }) });
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => agents.runner, inspectBox: () => noBox, keepAwake: { platform: "linux", spawner: s.spawner, inContainer: () => false } });
    expect(s.log).toEqual([]);
  });
});

describe("keep awake in the status", () => {
  it("says the machine can sleep with nothing held, and warns about the lid on macOS", () => {
    const ctx = factory();
    const s = factoryStatus(ctx);
    expect(formatStatus(s)).toContain("la máquina puede dormirse");
    const mac = { ...s, keepAwake: { ...s.keepAwake, lidSleeps: true, distributed: true } };
    const text = formatStatus(mac);
    expect(text).toContain("cerrar la tapa");
    expect(text).toContain("otra máquina");
    expect(overviewPage(mac, ["demo"], "nonce")).toContain("la máquina puede dormirse");
  });

  it("with keepAwake off shows only that the machine can sleep", () => {
    const s = factoryStatus(factory({ keepAwake: "off" }));
    const text = formatStatus({ ...s, keepAwake: { ...s.keepAwake, lidSleeps: true } });
    expect(text).toContain("la máquina puede dormirse");
    expect(text).not.toContain("cerrar la tapa");
  });
});
