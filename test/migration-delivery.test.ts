import { afterEach, describe, expect, it, vi } from "vitest";
import { answer, factoryStatus, requestWork, type FactoryContext } from "../src/app.js";
import { runDaemon } from "../src/daemon.js";
import { formatStatus } from "../src/format.js";
import { activeJobs } from "../src/line-pause.js";
import { migrationHold, splitsDelivery } from "../src/line/migration-delivery.js";
import { runJob, type RunnerDeps } from "../src/line/runner.js";
import { overviewPage } from "../src/panel/html.js";
import type { PullRequestsFactory } from "../src/tracker.js";
import { cleanup, fakeAgents, gitIn, gitRepo, simulatedBox, testFactory, writeTree } from "./helpers.js";

afterEach(() => {
  vi.unstubAllEnvs();
  return cleanup();
});

const passes = `node -e "process.exit(0)"`;
/** Passes on the base and on the whole change, fails with the migration and `types.ts` alone. */
const needsCode = `node -e "const fs=require('fs');process.exit(fs.readFileSync('src/types.ts','utf8').includes('nickname')&&!fs.existsSync('src/nick.ts')?1:0)"`;
const URL = "https://github.com/kaelen/demo/pull/7";
const MIGRATION = "db/migrations/002_nick.sql";
const ADDITIVE = "-- drop table users\nALTER TABLE users ADD COLUMN nickname text;\n";

interface Opened {
  head: string;
  title: string;
  body: string;
}

function setup(opts: { line?: Record<string, unknown>; migrations?: boolean; other?: boolean; factory?: Record<string, unknown> } = {}) {
  const repo = gitRepo({ "src/types.ts": "export type T = 1;\n", "src/profile.ts": "export const p = 1;\n", "db/migrations/001_users.sql": "CREATE TABLE users (id int);\n" });
  const bare = gitRepo({ "README.md": "# bare\n" });
  gitIn(bare, "config", "receive.denyCurrentBranch", "ignore");
  gitIn(repo, "remote", "add", "origin", "https://github.com/kaelen/demo.git");
  gitIn(repo, "remote", "set-url", "--push", "origin", bare);
  vi.stubEnv("GH_TOKEN", "test-token");
  const lines: Record<string, unknown>[] = [
    { name: "demo", repo, integrate: "pull-request", verify: [passes], ...(opts.migrations !== false && { migrations: { deliver: "first", alongside: ["src/types.ts"] } }), ...opts.line },
  ];
  if (opts.other) lines.push({ name: "otra", repo: gitRepo(), verify: [passes] });
  const ctx = testFactory({ level: "L2", isolation: "worktree", lines, ...opts.factory });
  const opened: Opened[] = [];
  const pullRequests: PullRequestsFactory = () => ({
    openPullRequest: async ({ head, title, body }) => (opened.push({ head, title, body }), URL),
  });
  return { repo, bare, ctx, opened, pullRequests };
}

/** A job of the line `demo` whose build writes the migration, the types and the code that uses them. */
function change(ctx: FactoryContext, sql = ADDITIVE, extra: Record<string, string> = {}) {
  const { job } = requestWork(ctx, { text: "apodo en el perfil", line: "demo" });
  // A fixed base keeps the job from fetching the remote's.
  ctx.store.updateJob(job.id, { base: "main" });
  const agents = fakeAgents({
    build: (req) =>
      void writeTree(req.cwd, { [MIGRATION]: sql, "src/types.ts": "export type T = { nickname: string };\n", "src/profile.ts": "export const p = 2;\n", "src/nick.ts": "export const n = 'nickname';\n", ...extra }),
  });
  return { job, agents };
}

const deps = (ctx: FactoryContext, runner: RunnerDeps["runAgent"], pullRequests: PullRequestsFactory, more: Partial<RunnerDeps> = {}): RunnerDeps => ({ ...ctx, runAgent: runner, pullRequests, ...more });
const diff = (repo: string, branch: string) => gitIn(repo, "diff", "--name-only", `main...${branch}`).split("\n").filter(Boolean).sort();

describe("first pull request", () => {
  it("opens only the migration and what travels with it, and holds the job", async () => {
    const { repo, bare, ctx, opened, pullRequests } = setup();
    const { job, agents } = change(ctx);
    ctx.store.updateJob(job.id, { source: { kind: "github-issue", number: 12, url: "https://github.com/kaelen/demo/issues/12" } as never });

    const held = await runJob(job.id, deps(ctx, agents.runner, pullRequests));

    const branch = `zero/${job.id}-migracion`;
    expect(held).toMatchObject({ status: "queued", checkpoint: "review" });
    expect(opened.map((o) => o.head)).toEqual([branch]);
    expect(diff(repo, branch)).toEqual([MIGRATION, "src/types.ts"]);
    expect(gitIn(bare, "rev-parse", branch)).toBe(gitIn(repo, "rev-parse", branch));
    expect(opened[0]!.body).toContain("Refs #12");
    expect(opened[0]!.body).not.toMatch(/\b(close[sd]?|fix(es|ed)?|resolve[sd]?) #/i);
    expect(gitIn(repo, "log", "--format=%an %B", `main..${branch}`)).not.toMatch(/co-authored-by|claude|generated with/i);
    // The job's own branch keeps the whole change, and its copy goes back to it.
    expect(diff(repo, `zero/${job.id}`)).toContain("src/profile.ts");
    expect(gitIn(held.worktree!, "rev-parse", "--abbrev-ref", "HEAD")).toBe(`zero/${job.id}`);
    expect(migrationHold(ctx.store, job.id)).toMatchObject({ url: URL, branch, head: gitIn(repo, "rev-parse", branch) });

    // Held: another run does nothing.
    expect(await runJob(job.id, deps(ctx, agents.runner, pullRequests))).toMatchObject({ status: "queued" });
    expect(opened).toHaveLength(1);
    expect(agents.count.build).toBe(1);
  });

  it("builds, verifies and publishes it from the box's copy", async () => {
    const { repo, ctx, opened, pullRequests } = setup({ factory: { isolation: "container" } });
    const { job, agents } = change(ctx);
    const { box, calls } = simulatedBox(agents.runner);

    const held = await runJob(job.id, deps(ctx, agents.runner, pullRequests, { box }));

    const branch = `zero/${job.id}-migracion`;
    expect(held.status).toBe("queued");
    expect(opened.map((o) => o.head)).toEqual([branch]);
    expect(diff(repo, branch)).toEqual([MIGRATION, "src/types.ts"]);
    expect(calls.filter((c) => c.command === passes)).toHaveLength(2);
  });

  it("delivers in one pull request with the option off", async () => {
    const { ctx, opened, pullRequests } = setup({ migrations: false });
    const { job, agents } = change(ctx, "ALTER TABLE users DROP COLUMN id;");

    expect((await runJob(job.id, deps(ctx, agents.runner, pullRequests))).status).toBe("delivered");
    expect(opened.map((o) => o.head)).toEqual([`zero/${job.id}`]);
  });

  it("never splits a job that updates or already has a pull request", () => {
    const { ctx } = setup();
    const { job } = change(ctx);
    const line = ctx.config.lines[0]!;
    const files = [{ status: "A", path: MIGRATION }, { status: "M", path: "src/profile.ts" }];
    expect(splitsDelivery(line, job, false, files)).toBeDefined();
    expect(splitsDelivery(line, job, true, files)).toBeUndefined();
    expect(splitsDelivery(line, { ...job, delivery: { mode: "pull-request", branch: "x", url: URL } }, false, files)).toBeUndefined();
    expect(splitsDelivery(line, { ...job, source: { kind: "pull-request" } as never }, false, files)).toBeUndefined();
    expect(splitsDelivery(line, { ...job, approvals: { migrationTogether: true } }, false, files)).toBeUndefined();
  });
});

describe("a first part that does not go alone", () => {
  it("asks about a destructive migration, and approving delivers everything in one pull request", async () => {
    const { repo, ctx, opened, pullRequests } = setup({ factory: { approvals: { onTimeout: "approve" } } });
    const { job, agents } = change(ctx, "ALTER TABLE users DROP COLUMN name;");

    const waiting = await runJob(job.id, deps(ctx, agents.runner, pullRequests));

    expect(waiting).toMatchObject({ status: "waiting", question: { kind: "migration-split", onTimeout: "reject" } });
    expect(waiting.question!.text).toContain(MIGRATION);
    expect(waiting.question!.text).toContain("DROP");
    expect(opened).toEqual([]);
    expect(gitIn(repo, "branch", "--list", `zero/${job.id}`)).toContain(job.id);

    await answer(ctx, job.id, "approve");
    const done = await runJob(job.id, deps(ctx, agents.runner, pullRequests));
    expect(done).toMatchObject({ status: "delivered", delivery: { url: URL } });
    expect(opened.map((o) => o.head)).toEqual([`zero/${job.id}`]);
    expect(agents.count.build).toBe(1);
  });

  it("stops the job and keeps the branch when rejected", async () => {
    const { repo, ctx, opened, pullRequests } = setup();
    const { job, agents } = change(ctx, "ALTER TABLE users ADD COLUMN nickname text NOT NULL;");
    await runJob(job.id, deps(ctx, agents.runner, pullRequests));

    const stopped = await answer(ctx, job.id, "reject");

    expect(stopped.status).toBe("stopped");
    expect(stopped.reason).toContain(`zero/${job.id}`);
    expect(opened).toEqual([]);
    expect(gitIn(repo, "branch", "--list", `zero/${job.id}`)).toContain(job.id);
  });

  it("publishes nothing when the first part fails verify on its own", async () => {
    const { repo, ctx, opened, pullRequests } = setup({ line: { verify: [needsCode] } });
    const { job, agents } = change(ctx);

    const waiting = await runJob(job.id, deps(ctx, agents.runner, pullRequests));

    expect(waiting).toMatchObject({ status: "waiting", question: { kind: "migration-split" } });
    expect(waiting.question!.text).toContain("no pasa la verificación sola");
    expect(opened).toEqual([]);
    expect(gitIn(repo, "ls-remote", ".", "refs/heads/zero/*")).not.toContain("-migracion\n");
    expect(gitIn(waiting.worktree!, "rev-parse", "--abbrev-ref", "HEAD")).toBe(`zero/${job.id}`);
  });
});

describe("a held job in the queue", () => {
  const noBox = { ready: false, problems: ["sin caja"], runtime: undefined, image: undefined } as never;

  it("does not count as work, does not start and does not hold back low-priority work", async () => {
    const { ctx, opened, pullRequests } = setup({ other: true });
    const { job, agents } = change(ctx);
    await runJob(job.id, deps(ctx, agents.runner, pullRequests));
    const low = requestWork(ctx, { text: "algo menor", line: "otra" }).job;
    ctx.store.updateJob(low.id, { priority: "baja" });
    expect(activeJobs(ctx.store).map((j) => j.id)).toEqual([low.id]);

    const builder = fakeAgents({ build: (req) => void writeTree(req.cwd, { "src/a.ts": "export {};\n" }) });
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => builder.runner, inspectBox: () => noBox, scout: false, research: false });

    expect(ctx.store.getJob(low.id)!.status).toBe("delivered");
    expect(ctx.store.getJob(job.id)!.status).toBe("queued");
    expect(opened).toHaveLength(1);
  });

  it("shows what it waits for in the status and the panel", async () => {
    const { ctx, pullRequests } = setup();
    const { job, agents } = change(ctx);
    await runJob(job.id, deps(ctx, agents.runner, pullRequests));

    const status = factoryStatus(ctx);

    expect(status.migrationHolds).toEqual([{ job: job.id, url: URL }]);
    expect(formatStatus(status)).toContain(`Espera la migración: ${URL} (${job.id})`);
    const page = overviewPage(status, ["demo"], "n");
    expect(page).toContain("Espera la migración");
    expect(page).toContain(URL);
  });
});
