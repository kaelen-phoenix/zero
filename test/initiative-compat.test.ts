import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import { requestWork } from "../src/app.js";
import { coordPass, PROBE_KEY } from "../src/coord/pass.js";
import { memoryCoord, queueRef, readQueueRecord } from "../src/coord/protocol.js";
import { sourceKey } from "../src/coord/queue.js";
import { Store } from "../src/state/store.js";
import { cleanup, gitRepo, testFactory } from "./helpers.js";

afterEach(cleanup);

const REPOSITORY = "me/zero-coord";
const sqlite = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

describe("state.db with the old name", () => {
  it("renames the source kind, the proposal's decider and the kv keys, once", () => {
    const dir = mkdtempSync(join(tmpdir(), "zero-init-"));
    try {
      const path = join(dir, "state.db");
      const first = new Store(path);
      const job = first.createJob({ line: "demo", kind: "request", request: "x", budgetUsd: 1, source: { kind: "initiative", proposal: "p1", autonomy: "auto" } });
      const proposal = first.createProposal({ line: "demo", title: "t", why: "w", change: "c", estimatedUsd: 1, paths: [] });
      first.updateProposal(proposal.id, { status: "approved", jobId: job.id, decidedBy: "initiative" });
      first.setKv("thing:night-shift:x", "v");
      first.close();
      const raw = new sqlite.DatabaseSync(path);
      raw.exec(`UPDATE jobs SET source = '{"kind":"night-shift","proposal":"p1","autonomy":"auto"}'; UPDATE proposals SET decided_by = 'night-shift'`);
      raw.exec("UPDATE kv SET key = 'thing:night-shift:x'");
      raw.close();

      const store = new Store(path);
      expect(store.getJob(job.id)?.source).toMatchObject({ kind: "initiative", proposal: "p1", autonomy: "auto" });
      expect(store.getProposal(proposal.id)?.decidedBy).toBe("initiative");
      expect(store.autonomousJobsSince(new Date(0))).toBe(1);
      expect(store.getKv("thing:initiative:x")).toBe("v");
      expect(store.getKv("thing:night-shift:x")).toBeUndefined();
      store.close();
      const again = new Store(path);
      expect(again.getJob(job.id)?.source).toMatchObject({ kind: "initiative" });
      expect(again.getKv("thing:initiative:x")).toBe("v");
      again.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the coordination wire", () => {
  const record = (kind: string) => ({ id: "ab12", line: "demo", kind: "request", request: "x", priority: "baja", source: { kind, proposal: "x" }, createdAt: new Date().toISOString(), needs: { box: false, engines: ["claude"] } });
  const ref = (kind: string) => ({ name: queueRef("ab12"), sha: "d".repeat(40), data: JSON.stringify(record(kind)) });

  it("reads records of either kind", () => {
    expect(readQueueRecord(ref("night-shift"))?.source?.kind).toBe("night-shift");
    expect(readQueueRecord(ref("initiative"))?.source?.kind).toBe("initiative");
  });

  it("keeps the key the previous version made", () => {
    const old = sourceKey({ kind: "initiative", proposal: "x" }, "j");
    expect(old).toBe(sourceKey({ kind: "night-shift", proposal: "x" } as never, "j"));
    expect(old).toMatch(/^night-shift-[0-9a-f]{32}$/);
  });

  it("publishes with the legacy kind and imports it as initiative", async () => {
    const api = memoryCoord();
    const make = (machine: string) => {
      const ctx = testFactory({ level: "L2", isolation: "worktree", distributed: { repository: REPOSITORY, machine }, lines: [{ name: "demo", repo: gitRepo(), verify: [`node -e "process.exit(0)"`] }] });
      ctx.store.setKv(PROBE_KEY, JSON.stringify({ repository: REPOSITORY, at: new Date().toISOString(), ok: true }));
      return ctx;
    };
    const a = make("pc-a");
    const b = make("pc-b");
    const { job } = requestWork(a, { text: "Otra", source: { kind: "initiative", proposal: "pp", autonomy: "build" } });
    await coordPass(a, api, undefined, new Date());
    expect(JSON.parse(api.refs.get(queueRef(job.id))!.data).source.kind).toBe("night-shift");
    await coordPass(b, api, undefined, new Date());
    expect(b.store.getJob(job.id)?.source).toMatchObject({ kind: "initiative", proposal: "pp" });
  });
});

describe("the old name is gone from visible texts", () => {
  it("only the migration and the wire constants keep it", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { posix } = await import("node:path");
    const files = (path: string): string[] =>
      statSync(path).isDirectory() ? readdirSync(path).flatMap((name) => files(posix.join(path, name))) : [path];
    const old = /night[- ]?shift|turno (de )?noct|turno (de )?noche|nocturno/i;
    const out = ["src", "agents", "site", "README.md", "README.es.md", "AGENTS.md", "docs/agents"]
      .flatMap(files)
      .filter((file) => old.test(readFileSync(file, "utf8")))
      .sort();
    expect(out).toEqual(["src/config.ts", "src/coord/protocol.ts", "src/coord/queue.ts", "src/state/store.ts"]);
  });
});
