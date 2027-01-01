import { createRequire } from "node:module";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Store, type JobStatus } from "../src/state/store.js";
import { computeMetrics, dailyBudgetReached, spentToday, AGENT_SPAN, APPROVAL_SPAN } from "../src/telemetry/metrics.js";
import { deniedText, renderTrace, Tracer } from "../src/telemetry/tracer.js";
import { cleanup, tempDir } from "./helpers.js";

afterEach(cleanup);

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

/** SQLite's plan for the one query `read` runs, asked with the same text and parameters. */
function planOf(store: Store, read: () => unknown): string {
  const prepare = store.db.prepare.bind(store.db);
  const ran: { sql: string; values: unknown[] }[] = [];
  const spy = vi.spyOn(store.db, "prepare").mockImplementation((sql) => {
    const statement = prepare(sql);
    const all = statement.all.bind(statement) as (...values: unknown[]) => never;
    statement.all = ((...values: unknown[]) => (ran.push({ sql, values }), all(...values))) as typeof statement.all;
    return statement;
  });
  try {
    read();
  } finally {
    spy.mockRestore();
  }
  expect(ran).toHaveLength(1);
  return (prepare(`EXPLAIN QUERY PLAN ${ran[0]!.sql}`).all(...(ran[0]!.values as string[])) as { detail: string }[]).map((r) => r.detail).join("\n");
}

describe("store", () => {
  it("creates, updates and finishes jobs", () => {
    const store = new Store(":memory:");
    const job = store.createJob({ line: "api", kind: "request", request: "add health", budgetUsd: 3 });
    expect(job).toMatchObject({ status: "queued", checkpoint: "none", attempt: 0, costUsd: 0, approvals: {} });
    const updated = store.updateJob(job.id, { status: "running", station: "build", approvals: { spec: true }, spec: { title: "x" } });
    expect(updated).toMatchObject({ status: "running", station: "build", approvals: { spec: true }, spec: { title: "x" } });
    const cleared = store.updateJob(job.id, { station: null });
    expect(cleared.station).toBeUndefined();
    const done = store.finishJob(job.id, "delivered");
    expect(done.status).toBe("delivered");
    expect(done.finishedAt).toBeTruthy();
    expect(store.listJobs({ status: ["queued", "running"] })).toEqual([]);
  });

  it("shares state between connections to the same file", () => {
    const path = join(tempDir(), "state.db");
    const a = new Store(path);
    const b = new Store(path);
    const job = a.createJob({ line: "api", kind: "request", request: "x", budgetUsd: 1 });
    expect(b.getJob(job.id)?.request).toBe("x");
    b.setKv("andon", "on");
    expect(a.getKv("andon")).toBe("on");
    a.close();
    b.close();
  });

  it("adds the proposal issue columns to factories created before them", () => {
    const path = join(tempDir(), "state.db");
    const old = new DatabaseSync(path);
    old.exec("CREATE TABLE proposals (id TEXT PRIMARY KEY, line TEXT NOT NULL, title TEXT NOT NULL, why TEXT NOT NULL, change TEXT NOT NULL, estimated_usd REAL NOT NULL DEFAULT 0, paths TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, decided_at TEXT, note TEXT, job_id TEXT)");
    old.close();
    const store = new Store(path);
    const p = store.createProposal({ line: "api", title: "x", why: "y", change: "z", estimatedUsd: 1, paths: [] });
    store.setProposalIssue(p.id, { number: 3, url: "https://github.com/a/b/issues/3" });
    store.updateProposal(p.id, { status: "rejected", note: "no" });
    store.markProposalIssueTold(p.id, "rejected");
    expect(store.getProposal(p.id)).toMatchObject({ issueNumber: 3, issueUrl: "https://github.com/a/b/issues/3", issueTold: "rejected" });
    store.close();
  });

  it("adds the research note issue columns to factories created before them", () => {
    const path = join(tempDir(), "state.db");
    const old = new DatabaseSync(path);
    old.exec("CREATE TABLE research_notes (id TEXT PRIMARY KEY, line TEXT NOT NULL, topic TEXT NOT NULL, findings TEXT NOT NULL, sources TEXT NOT NULL DEFAULT '[]', serves TEXT NOT NULL DEFAULT '', maturity TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)");
    old.close();
    const store = new Store(path);
    const n = store.createResearchNote({ line: "api", topic: "t", findings: "f", sources: ["https://a.b"], serves: "s", maturity: "m" });
    expect(store.getResearchNote(n.id)!.issueNumber).toBeUndefined();
    store.setResearchNoteIssue(n.id, { number: 4, url: "https://github.com/a/b/issues/4" });
    expect(store.getResearchNote(n.id)).toMatchObject({ issueNumber: 4, issueUrl: "https://github.com/a/b/issues/4" });
    store.close();
  });

  it("lists a line's rejections, most recently decided first", () => {
    let clock = new Date("2030-01-01T00:00:00Z");
    const store = new Store(":memory:", () => clock);
    const make = (title: string, line = "api") => store.createProposal({ line, title, why: "y", change: "z", estimatedUsd: 1, paths: [] });
    const [a, b, other] = [make("a"), make("b"), make("d", "web")];
    make("c");
    for (const p of [b, a, other]) {
      clock = new Date(clock.getTime() + 60_000);
      store.updateProposal(p!.id, { status: "rejected" });
    }
    expect(store.recentRejected("api", 20).map((p) => p.title)).toEqual(["a", "b"]);
    expect(store.recentRejected("api", 1).map((p) => p.title)).toEqual(["a"]);
  });
});

describe("key prefix lookup", () => {
  const withKeys = (...keys: string[]) => {
    const store = new Store(":memory:");
    for (const key of keys) store.setKv(key, `v ${key}`);
    return { store, keys: (prefix: string) => store.kvWithPrefix(prefix).map(([k]) => k) };
  };

  it("takes %, _ and # literally", () => {
    const { store, keys } = withKeys("axb:1", "a_b:1", "a%b:1", "issue:o/r#12", "issue:o/r2#1", "issue:o/r#1");
    expect(store.kvWithPrefix("a%b:")).toEqual([["a%b:1", "v a%b:1"]]);
    expect(keys("a_b:")).toEqual(["a_b:1"]);
    expect(keys("issue:o/r#")).toEqual(["issue:o/r#1", "issue:o/r#12"]);
  });

  it("leaves the neighbouring keys out", () => {
    const { keys } = withKeys("trainer:1", "train;a", "train;", "train:zzz", "train:a", "train:", "train");
    expect(keys("train:")).toEqual(["train:", "train:a", "train:zzz"]);
  });

  it("finds prefixes with characters outside ASCII and outside the basic plane", () => {
    const top = "\u{10FFFF}";
    const { keys } = withKeys(
      "ñandú:1", "ñandú:😀", "ñandú;", "nandu:1",
      "línea-é", "línea-é😀", "línea-ê", "línea-e",
      "😀:1", "😀:😀", "😀;", "😁:1",
      "a\uD7FF", "a\uD7FFz", "a\uD7FF😀", "a\uE000", "a\uD7FE",
      `b${top}`, `b${top}z`, `b${top}${top}`, "b\uFFFF", "c",
      top, `${top}z`,
    );
    expect(keys("ñandú:")).toEqual(["ñandú:1", "ñandú:😀"]);
    expect(keys("línea-é")).toEqual(["línea-é", "línea-é😀"]);
    expect(keys("😀:")).toEqual(["😀:1", "😀:😀"]);
    expect(keys("😀")).toEqual(["😀:1", "😀:😀", "😀;"]);
    expect(keys("a\uD7FF")).toEqual(["a\uD7FF", "a\uD7FFz", "a\uD7FF😀"]);
    expect(keys(`b${top}`)).toEqual([`b${top}`, `b${top}z`, `b${top}${top}`]);
    expect(keys(top)).toEqual([top, `${top}z`]);
  });

  it("returns everything for an empty prefix", () => {
    expect(withKeys("b", "ñ", "a:1", "😀", "B").keys("")).toEqual(["B", "a:1", "b", "ñ", "😀"]);
  });

  it("searches the primary key's index by range", () => {
    const { store } = withKeys("train:a");
    const plan = planOf(store, () => store.kvWithPrefix("train:"));
    expect(plan).toMatch(/SEARCH kv USING INDEX sqlite_autoindex_kv_1 \(key>\? AND key<\?\)/);
    expect(plan).not.toMatch(/SCAN|TEMP B-TREE/);
  });
});

describe("newest jobs", () => {
  const FINAL: JobStatus[] = ["delivered", "failed", "stopped"];
  const STATUSES: JobStatus[] = ["queued", "running", "waiting", ...FINAL];

  /** Jobs of two lines in every status, in groups of the same date, some queued with an earlier one. */
  function fill(store: Store, count: number) {
    store.transaction(() => {
      for (let i = 0; i < count; i++) {
        const minute = i % 9 === 0 ? 0 : Math.floor(i / 4);
        const job = store.createJob({ line: i % 3 ? "api" : "web", kind: "request", request: `n${i}`, budgetUsd: 1, createdAt: new Date(Date.UTC(2030, 0, 1, 0, minute)).toISOString() });
        store.updateJob(job.id, { status: STATUSES[i % 7 % STATUSES.length]! });
      }
    });
  }

  it("are those of the whole list, reversed and cut", () => {
    const store = new Store(":memory:");
    fill(store, 700);
    for (const line of [undefined, "api", "web"]) {
      for (const status of [undefined, ["queued", "running"], ["waiting"], FINAL, ["waiting", "failed"]] as (JobStatus[] | undefined)[]) {
        const all = store.listJobs({ line, status, limit: -1 });
        const newest = store.newestJobs({ line, status, limit: 200 });
        expect(newest.length).toBe(Math.min(200, all.length));
        expect(newest).toEqual(all.reverse().slice(0, 200));
      }
    }
  });

  it("walk the creation date index without sorting", () => {
    const store = new Store(":memory:");
    fill(store, 50);
    for (const filter of [{}, { line: "api" }, { status: FINAL }, { status: FINAL, line: "api" }]) {
      const plan = planOf(store, () => store.newestJobs({ ...filter, limit: 200 }));
      expect(plan).toContain("jobs_created");
      expect(plan).not.toContain("TEMP B-TREE");
    }
  });

  it("get their index in a database made before it", () => {
    const path = join(tempDir(), "state.db");
    const first = new Store(path);
    fill(first, 20);
    const jobs = first.listJobs();
    first.db.exec("DROP INDEX jobs_created");
    first.close();
    for (let i = 0; i < 2; i++) {
      const store = new Store(path);
      try {
        expect(store.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'index' AND name = 'jobs_created'").get()).toMatchObject({ n: 1 });
        expect(store.listJobs()).toEqual(jobs);
      } finally {
        store.close();
      }
    }
  });
});

describe("guest events", () => {
  it("are read before one of them and up to a limit, of everyone or of some guests", () => {
    const store = new Store(":memory:");
    for (let i = 1; i <= 12; i++) store.addGuestEvent({ guest: i % 3 ? "ana" : "beto", name: "x", kind: "view", target: `t${i}` });
    const seqs = (...args: Parameters<Store["listGuestEvents"]>) => store.listGuestEvents(...args).map((e) => e.seq);
    expect(seqs()).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(seqs(undefined, { before: 4 })).toEqual([3, 2, 1]);
    expect(seqs(undefined, { before: Infinity, limit: 2 })).toEqual([12, 11]);
    expect(seqs(undefined, { before: 10, limit: 3 })).toEqual([9, 8, 7]);
    expect(seqs(["ana"], { before: 10, limit: 3 })).toEqual([8, 7, 5]);
    expect(seqs(["beto"], { before: 9 })).toEqual([6, 3]);
  });
});

describe("tracing and metrics", () => {
  const at = (iso: string) => () => new Date(iso);

  it("renders a job trace as a tree with durations and cost", () => {
    let clock = Date.parse("2026-10-26T10:00:00Z");
    const now = () => new Date((clock += 1000));
    const store = new Store(":memory:", now);
    const tracer = new Tracer(store, now);
    const job = tracer.start("zero.job", { id: "job-1", jobId: "1" });
    const station = tracer.start("zero.station.build", { jobId: "1", parentId: job.id, attrs: { "zero.station": "build" } });
    const agent = tracer.start(AGENT_SPAN, { jobId: "1", parentId: station.id, attrs: { "gen_ai.agent.name": "build", "zero.engine": "claude" } });
    agent.end("ok", { "zero.cost.usd": 0.25, "zero.cost.source": "reported" });
    station.end();
    job.end("ok", { "zero.outcome": "delivered" });
    const out = renderTrace(store.spansForJob("1"));
    expect(out).toContain("✓ zero.job");
    expect(out).toContain("  ✓ zero.station.build");
    expect(out).toMatch(/    ✓ gen_ai\.invoke_agent  1\.0 s  build vía claude · \$0\.250/);
  });

  it("writes the denied tools of one or more spans in Spanish", () => {
    const denied = (count: number, tools?: string) => ({ "zero.engine.denied.count": count, ...(tools && { "zero.engine.denied.tools": tools }) });
    expect(deniedText([denied(3, "Bash, WebFetch")])).toBe("3 herramientas negadas: Bash, WebFetch");
    expect(deniedText([denied(1, "Bash")])).toBe("1 herramienta negada: Bash");
    expect(deniedText([denied(2, "Bash, WebFetch"), {}, denied(1, "Bash")])).toBe("3 herramientas negadas: Bash, WebFetch");
    expect(deniedText([denied(2)])).toBe("2 herramientas negadas");
    expect(deniedText([{ "zero.engine": "claude" }])).toBeUndefined();
    expect(deniedText([denied(0, "Bash")])).toBeUndefined();
    expect(deniedText([])).toBeUndefined();
  });

  it("shows an agent's denied tools on its own line of the trace only", () => {
    const render = (attrs: Record<string, string | number>) => {
      const store = new Store(":memory:");
      const tracer = new Tracer(store);
      const station = tracer.start("zero.station.spec", { jobId: "1" });
      tracer.start(AGENT_SPAN, { jobId: "1", parentId: station.id, attrs: { "gen_ai.agent.name": "spec", "zero.engine": "claude" } }).end("ok", { "zero.cost.usd": 0.25, ...attrs });
      station.end();
      return renderTrace(store.spansForJob("1"));
    };
    const [station, agent] = render({ "zero.engine.denied.count": 3, "zero.engine.denied.tools": "Bash, WebFetch" }).split("\n");
    expect(agent).toContain("$0.250 · 3 herramientas negadas: Bash, WebFetch");
    expect(station).toContain("zero.station.spec");
    expect(station).not.toContain("negada");
    expect(render({})).not.toContain("negada");
  });

  it("computes metrics once from jobs and spans", () => {
    const store = new Store(":memory:", at("2026-10-26T10:00:00Z"));
    const tracer = new Tracer(store, at("2026-10-26T10:00:00Z"));
    const a = store.createJob({ line: "api", kind: "request", request: "a", budgetUsd: 3 });
    const b = store.createJob({ line: "api", kind: "request", request: "b", budgetUsd: 3 });
    const c = store.createJob({ line: "api", kind: "request", request: "c", budgetUsd: 3 });
    store.finishJob(a.id, "delivered");
    store.finishJob(b.id, "failed");
    store.finishJob(c.id, "stopped");
    tracer.start(AGENT_SPAN, { jobId: a.id, attrs: { "zero.engine": "claude" } }).end("ok", { "zero.cost.usd": 1.5, "zero.cost.source": "reported" });
    tracer.start(AGENT_SPAN, { jobId: b.id, attrs: { "zero.engine": "codex" } }).end("ok", { "zero.cost.usd": 0, "zero.cost.source": "unknown" });
    tracer.start(APPROVAL_SPAN, { jobId: a.id }).end("ok");

    const m = computeMetrics(store, new Date("2026-10-26T00:00:00Z"), new Date("2026-10-27T00:00:00Z"));
    expect(m).toMatchObject({ delivered: 1, failed: 1, stopped: 1, successRate: 0.5, costUsd: 1.5, costPerDeliveryUsd: 1.5, unknownCostCalls: 1 });
    expect(m.byEngine).toEqual({ claude: { calls: 1, costUsd: 1.5, unknownCostCalls: 0 }, codex: { calls: 1, costUsd: 0, unknownCostCalls: 1 } });
    expect(spentToday(store, new Date("2026-10-26T12:00:00Z"))).toBe(1.5);
  });

  it("counts an approval that started before the period, ignoring one older than 30 days", () => {
    const store = new Store(":memory:");
    const span = (id: string, start: string, end: string) => store.insertSpan({ id, name: APPROVAL_SPAN, start, end, status: "ok", attrs: {} });
    span("x1", "2026-10-25T22:00:00Z", "2026-10-26T01:00:00Z");
    span("x2", "2026-09-01T00:00:00Z", "2026-10-26T02:00:00Z");
    const m = computeMetrics(store, new Date("2026-10-26T00:00:00Z"), new Date("2026-10-27T00:00:00Z"));
    expect(m.humanWaitMin).toBe(180);
  });

  it("uses the date indexes and reopens idempotently", () => {
    const path = join(tempDir(), "state.db");
    new Store(path).close();
    const store = new Store(path);
    try {
      const plan = (sql: string) => (store.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all("x") as { detail: string }[]).map((r) => r.detail).join("\n");
      const jobs = plan("SELECT * FROM jobs WHERE finished_at >= ? ORDER BY finished_at");
      expect(jobs).toContain("jobs_finished");
      expect(jobs).not.toMatch(/SCAN jobs/);
      const spans = plan("SELECT * FROM spans WHERE start >= ? ORDER BY start, rowid");
      expect(spans).toContain("spans_start");
      expect(spans).not.toMatch(/SCAN spans/);
      const n = store.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name IN ('jobs_finished','spans_start')").get() as { n: number };
      expect(n.n).toBe(2);
    } finally {
      store.close();
    }
  });

  it("treats a daily limit of 0 as free engines only", () => {
    expect(dailyBudgetReached(0, 0)).toBe(false);
    expect(dailyBudgetReached(0.01, 0)).toBe(true);
    expect(dailyBudgetReached(9.99, 10)).toBe(false);
    expect(dailyBudgetReached(10, 10)).toBe(true);
  });
});
