import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answer, requestWork, type FactoryContext } from "../src/app.js";
import { runDaemon } from "../src/daemon.js";
import type { Check, PullRequestState } from "../src/line/automerge.js";
import type { WorkflowRun } from "../src/line/deploy.js";
import { migrationHold, migrationRecord } from "../src/line/migration-delivery.js";
import { migrationPass, type MigrationApi } from "../src/line/migration-wait.js";
import { runJob, type RunnerDeps } from "../src/line/runner.js";
import type { PullRequestsFactory } from "../src/tracker.js";
import { cleanup, fakeAgents, gitIn, gitRepo, tempDir, testFactory, writeTree } from "./helpers.js";

afterEach(() => {
  vi.unstubAllEnvs();
  return cleanup();
});

const URLS = ["https://github.com/kaelen/demo/pull/7", "https://github.com/kaelen/demo/pull/8"];
const MIGRATION = "db/migrations/002_nick.sql";
const RUN_URL = "https://github.com/kaelen/demo/actions/runs/5";
/** Fails once the base has `BROKEN` and the change has the code. */
const verifyCommand = `node -e "const fs=require('fs');process.exit(fs.existsSync('BROKEN')&&fs.existsSync('src/nick.ts')&&!fs.existsSync('src/fixed.ts')?1:0)"`;

interface Setup {
  autoMerge?: boolean;
  applied?: boolean;
  level?: string;
}

/** A line whose first pull request is already open, with the remote reachable through a fake ssh. */
async function held(opts: Setup = {}) {
  const repo = gitRepo({ "src/types.ts": "export type T = 1;\n", "src/profile.ts": "export const p = 1;\n", "db/migrations/001_users.sql": "CREATE TABLE users (id int);\n" });
  const bare = tempDir("zero-bare-");
  gitIn(bare, "init", "-q", "--bare");
  gitIn(repo, "push", "-q", bare, "main");
  gitIn(repo, "remote", "add", "origin", "git@github.com:kaelen/demo.git");
  vi.stubEnv("GH_TOKEN", "test-token");
  vi.stubEnv("GIT_SSH_VARIANT", "simple");
  // With forward slashes: sed and the shell would eat the backslashes of a Windows path.
  vi.stubEnv("GIT_SSH_COMMAND", `f() { eval "$(printf %s "$2" | sed "s#kaelen/demo.git#${bare.replaceAll("\\", "/")}#")"; }; f`);

  let clock = new Date("2026-12-30T12:00:00Z").getTime();
  const migrations = { deliver: "first", alongside: ["src/types.ts"], ...(opts.applied !== false && { applied: { workflows: ["Migraciones"], timeoutMinutes: 30 } }) };
  const ctx = testFactory(
    { level: opts.level ?? "L2", isolation: "worktree", lines: [{ name: "demo", repo, integrate: "pull-request", verify: [verifyCommand], migrations, ...(opts.autoMerge && { autoMerge: true }) }] },
    () => new Date(clock),
  );
  const opened: { head: string; body: string }[] = [];
  const pullRequests: PullRequestsFactory = () => ({
    openPullRequest: async ({ head, body }) => (opened.push({ head, body }), URLS[opened.length - 1]!),
  });
  const { job } = requestWork(ctx, { text: "apodo en el perfil", line: "demo" });
  const agents = fakeAgents({
    build: (req, call) =>
      void writeTree(req.cwd, call === 1 ? { [MIGRATION]: "ALTER TABLE users ADD COLUMN nickname text;\n", "src/profile.ts": "export const p = 2;\n", "src/nick.ts": "export const n = 1;\n" } : { "src/fixed.ts": "export {};\n" }),
  });
  const deps: RunnerDeps = { ...ctx, runAgent: agents.runner, pullRequests };
  // What a stricter level asks before the split is approved.
  while ((await runJob(job.id, deps)).status === "waiting") {
    await answer(ctx, job.id, "approve");
    // Each question of a job needs its own time.
    clock += 60_000;
  }
  const branch = `zero/${job.id}-migracion`;

  const gh = {
    pr: {} as Partial<PullRequestState>,
    checks: [{ name: "ci", done: true, ok: true }] as Check[],
    runs: [] as WorkflowRun[],
    merged: [] as string[],
    deleted: [] as string[],
    comments: [] as string[],
    behind: false,
  };
  const api: MigrationApi = {
    pullRequest: async () => ({ open: true, merged: false, mergeable: true, base: "main", headSha: gitIn(bare, "rev-parse", "--verify", branch), ...gh.pr }),
    checks: async () => gh.checks,
    merge: async (_n, sha) => (gh.merged.push(sha), "c0ffee"),
    deleteBranch: async (name) => void gh.deleted.push(name),
    comment: async (_n, body) => void gh.comments.push(body),
    behind: async () => gh.behind,
    workflowRuns: async () => gh.runs,
  };
  const pass = () => migrationPass(ctx, () => api);
  const later = (minutes: number) => (clock += minutes * 60_000);
  const current = () => ctx.store.getJob(job.id)!;
  /** Commits on the remote's main, as another pull request or the first one's merge would. */
  const pushMain = (files: Record<string, string>, from = "main") => {
    const dir = tempDir("zero-other-");
    gitIn(dir, "clone", "-q", "--branch", "main", bare, ".");
    if (from !== "main") gitIn(dir, "merge", "-q", "--no-ff", "--no-edit", `origin/${from}`);
    writeTree(dir, files);
    gitIn(dir, "add", "-A");
    gitIn(dir, "commit", "-q", "--allow-empty", "-m", "otro");
    gitIn(dir, "push", "-q", "origin", "main");
  };
  return { repo, bare, ctx, job, branch, opened, agents, deps, gh, pass, later, current, pushMain };
}

const succeeded = (over: Partial<WorkflowRun> = {}): WorkflowRun => ({ id: 5, name: "Migraciones", path: ".github/workflows/migrate.yml", status: "completed", conclusion: "success", url: RUN_URL, ...over });
const released = (ctx: FactoryContext, id: string) => migrationRecord(ctx.store, id)?.released === true;

describe("merging the first pull request", () => {
  it("merges it, pinned to the verified head, only with autoMerge and green checks", async () => {
    const t = await held({ autoMerge: true });
    t.gh.checks = [{ name: "ci", done: false, ok: false }];
    await t.pass();
    expect(t.gh.merged).toEqual([]);

    t.gh.checks = [{ name: "ci", done: true, ok: true }];
    await t.pass();

    expect(t.gh.merged).toEqual([migrationRecord(t.ctx.store, t.job.id)!.head]);
    expect(t.gh.deleted).toEqual([t.branch]);
    // Merged, but the workflow has not run yet.
    expect(migrationHold(t.ctx.store, t.job.id)).toBeDefined();
  });

  it("leaves it to a person without autoMerge", async () => {
    const t = await held();
    await t.pass();
    expect(t.gh.merged).toEqual([]);
    expect(t.current().status).toBe("queued");
    expect(migrationHold(t.ctx.store, t.job.id)!.why).toContain("persona");
  });

  it("does not merge a head zero did not verify", async () => {
    const t = await held({ autoMerge: true });
    t.gh.pr = { headSha: "0000000000000000000000000000000000000000" };
    await t.pass();
    expect(t.gh.merged).toEqual([]);
  });

  it("brings the base into a late one without forcing, renumbering, and waits for the new checks", async () => {
    const t = await held({ autoMerge: true });
    const before = gitIn(t.bare, "rev-parse", t.branch);
    t.pushMain({ "db/migrations/002_other.sql": "CREATE TABLE other (id int);\n" });
    t.gh.behind = true;
    await t.pass();
    expect(t.gh.merged).toEqual([]);
    expect(migrationHold(t.ctx.store, t.job.id)).toBeUndefined();

    await runJob(t.job.id, t.deps);

    const head = gitIn(t.bare, "rev-parse", t.branch);
    expect(head).not.toBe(before);
    expect(gitIn(t.bare, "merge-base", "--is-ancestor", before, head)).toBe("");
    expect(gitIn(t.bare, "ls-tree", "--name-only", head, "db/migrations/").split("\n")).toContain("db/migrations/003_nick.sql");
    expect(t.current().status).toBe("queued");
    expect(migrationHold(t.ctx.store, t.job.id)).toMatchObject({ head, updates: 1 });
    expect(t.agents.count.build).toBe(1);

    t.gh.behind = false;
    t.gh.checks = [{ name: "ci", done: false, ok: false }];
    await t.pass();
    expect(t.gh.merged).toEqual([]);
    t.gh.checks = [{ name: "ci", done: true, ok: true }];
    await t.pass();
    expect(t.gh.merged).toEqual([head]);

    // The second pull request carries the renamed migration only once.
    t.pushMain({}, t.branch);
    t.gh.runs = [succeeded()];
    await t.pass();
    expect(await runJob(t.job.id, t.deps)).toMatchObject({ status: "delivered" });
    expect(gitIn(t.repo, "ls-tree", "--name-only", `zero/${t.job.id}`, "db/migrations/").split("\n")).toEqual(["db/migrations/001_users.sql", "db/migrations/002_other.sql", "db/migrations/003_nick.sql"]);
  });

  it("asks once the updates are used up", async () => {
    const t = await held({ autoMerge: true });
    t.gh.behind = true;
    for (let i = 0; i < 3; i++) {
      await t.pass();
      t.pushMain({ [`f${i}.txt`]: "x\n" });
      await runJob(t.job.id, t.deps);
    }
    await t.pass();
    expect(t.current()).toMatchObject({ status: "waiting", question: { kind: "migration-wait", onTimeout: "reject" } });
    expect(t.current().question!.text).toContain("actualizaciones");
  });
});

describe("confirming the migration was applied", () => {
  const merged = { merged: true, open: false, mergeCommitSha: "c0ffee" };

  it("waits while the workflow runs and releases on success", async () => {
    const t = await held();
    t.gh.pr = merged;
    t.gh.runs = [succeeded({ status: "in_progress", conclusion: undefined })];
    await t.pass();
    expect(released(t.ctx, t.job.id)).toBe(false);
    expect(t.opened).toHaveLength(1);

    t.gh.runs = [succeeded()];
    await t.pass();
    expect(released(t.ctx, t.job.id)).toBe(true);
    expect(t.current()).toMatchObject({ status: "queued", checkpoint: "spec", station: "verify", base: "origin/main" });
  });

  it("releases on the merge when the line declares no applied", async () => {
    const t = await held({ applied: false });
    t.gh.pr = merged;
    await t.pass();
    expect(released(t.ctx, t.job.id)).toBe(true);
  });

  it("keeps what it learned when GitHub fails afterwards", async () => {
    const t = await held({ autoMerge: true });
    const failing: MigrationApi = {
      pullRequest: async () => ({ open: false, merged: true, mergeable: null, headSha: "x", mergeCommitSha: "c0ffee" }),
      checks: async () => [],
      merge: async () => undefined,
      deleteBranch: async () => {},
      comment: async () => {},
      workflowRuns: async () => {
        throw new Error("boom");
      },
    };
    await migrationPass(t.ctx, () => failing);
    expect(migrationRecord(t.ctx.store, t.job.id)).toMatchObject({ merged: { commit: "c0ffee" }, why: expect.stringContaining("boom") });
  });

  it("asks naming the failed workflow, and goes on once approved after it passes", async () => {
    const t = await held();
    t.ctx.store.updateJob(t.job.id, { source: { kind: "github-issue", number: 12, url: "https://github.com/kaelen/demo/issues/12" } as never });
    t.gh.pr = merged;
    t.gh.runs = [succeeded({ conclusion: "failure" })];
    await t.pass();
    expect(t.current()).toMatchObject({ status: "waiting", attempt: 1, question: { kind: "migration-wait" } });
    expect(t.current().question!.text).toContain("Migraciones");
    expect(t.current().question!.text).toContain(RUN_URL);
    expect(t.opened).toHaveLength(1);

    t.gh.runs = [succeeded()];
    await answer(t.ctx, t.job.id, "approve");
    await t.pass();
    expect(released(t.ctx, t.job.id)).toBe(true);
  });

  it("asks after timeoutMinutes, and approving gives a new term", async () => {
    const t = await held();
    t.gh.pr = merged;
    await t.pass();
    t.later(31);
    await t.pass();
    expect(t.current().status).toBe("waiting");

    await answer(t.ctx, t.job.id, "approve");
    await t.pass();
    expect(t.current().status).toBe("queued");
    expect(released(t.ctx, t.job.id)).toBe(false);
  });

  it.each([
    ["closed without merging", { pr: { open: false } }, "sin fundir"],
    ["in conflict", { pr: { mergeable: false } }, "conflictos"],
    ["with failed checks", { checks: [{ name: "ci", done: true, ok: false }] }, "ci"],
  ])("asks about a first pull request %s, and rejecting stops the job", async (_name, seen: { pr?: Partial<PullRequestState>; checks?: Check[] }, word) => {
    const t = await held();
    t.gh.pr = seen.pr ?? {};
    if (seen.checks) t.gh.checks = seen.checks;
    await t.pass();
    expect(t.current().question!.text).toContain(word);
    expect(t.opened).toHaveLength(1);
    expect((await answer(t.ctx, t.job.id, "reject")).status).toBe("stopped");
  });

  it("asks after 14 days without a merge", async () => {
    const t = await held();
    t.later(14 * 24 * 60 + 1);
    await t.pass();
    expect(t.current().question!.text).toContain("14 días");
  });
});

describe("the second pull request", () => {
  async function confirmed(extra: Record<string, string> = {}, opts: Setup = {}) {
    const t = await held(opts);
    t.pushMain(extra, t.branch);
    t.gh.pr = { merged: true, open: false, mergeCommitSha: "c0ffee" };
    t.gh.runs = [succeeded()];
    await t.pass();
    return t;
  }

  it("carries the rest of the change, without building again", async () => {
    const t = await confirmed();

    const done = await runJob(t.job.id, t.deps);

    expect(done).toMatchObject({ status: "delivered", delivery: { url: URLS[1] } });
    expect(t.opened.map((o) => o.head)).toEqual([t.branch, `zero/${t.job.id}`]);
    const diff = gitIn(t.bare, "diff", "--name-only", `main...zero/${t.job.id}`).split("\n");
    expect(diff).toContain("src/profile.ts");
    expect(diff).not.toContain(MIGRATION);
    expect(t.agents.count.build).toBe(1);
    expect(t.agents.count.review).toBe(2);
    expect(migrationRecord(t.ctx.store, t.job.id)).toBeUndefined();
  });

  it.each([
    ["edited", MIGRATION],
    ["renamed", "db/migrations/002_apodo.sql"],
  ])("takes the base's migration when a person %s it before merging", async (_how, path) => {
    const t = await held();
    const sql = "ALTER TABLE users ADD COLUMN nickname varchar(40);\n";
    if (path === MIGRATION) t.pushMain({ [path]: sql }, t.branch);
    // Renamed: the base gets it under the new name only, as squashing an amended pull request would.
    else t.pushMain({ [path]: sql, "src/types.ts": "export type T = 1;\n" });
    t.gh.pr = { merged: true, open: false, mergeCommitSha: "c0ffee" };
    t.gh.runs = [succeeded()];
    await t.pass();

    expect(await runJob(t.job.id, t.deps)).toMatchObject({ status: "delivered" });

    expect(gitIn(t.bare, "diff", "--name-only", `main...zero/${t.job.id}`, "--", "db/migrations")).toBe("");
    expect(gitIn(t.repo, "ls-tree", "--name-only", `zero/${t.job.id}`, "db/migrations/").split("\n")).toEqual(["db/migrations/001_users.sql", path]);
    expect(gitIn(t.repo, "show", `zero/${t.job.id}:${path}`)).toBe(sql.trim());
  });

  it("keeps the approval given before the split when nothing is rebuilt", async () => {
    const t = await confirmed({}, { level: "L0" });

    expect(await runJob(t.job.id, t.deps)).toMatchObject({ status: "delivered" });
  });

  it("asks again before integrating what was built after the split", async () => {
    const t = await confirmed({ BROKEN: "x\n" }, { level: "L0" });

    const parked = await runJob(t.job.id, t.deps);

    expect(t.agents.count.build).toBe(2);
    expect(parked).toMatchObject({ status: "waiting", question: { kind: "before-integrate" } });
    expect(t.opened).toHaveLength(1);
    await answer(t.ctx, t.job.id, "approve");
    expect(await runJob(t.job.id, t.deps)).toMatchObject({ status: "delivered", delivery: { url: URLS[1] } });
  });

  it("builds again within maxAttempts when verify fails with the base", async () => {
    const t = await confirmed({ BROKEN: "x\n" });

    const done = await runJob(t.job.id, t.deps);

    expect(done).toMatchObject({ status: "delivered", attempt: 2 });
    expect(t.agents.count.build).toBe(2);
  });

  it("hands a conflict with the base to build", async () => {
    const t = await confirmed({ "src/profile.ts": "export const p = 'other';\n" });
    const resolve = fakeAgents({ build: (req) => void writeFileSync(join(req.cwd, "src/profile.ts"), "export const p = 3;\n") });

    const done = await runJob(t.job.id, { ...t.deps, runAgent: resolve.runner });

    expect(done.status).toBe("delivered");
    expect(resolve.count.build).toBe(1);
    expect(gitIn(t.bare, "show", `zero/${t.job.id}:src/profile.ts`)).toBe("export const p = 3;");
  });
});

describe("the daemon", () => {
  it("follows a held job although no line has autoMerge", async () => {
    const t = await held({ applied: false });
    const seen: string[] = [];
    const api: MigrationApi = {
      pullRequest: async () => (seen.push("pr"), { open: false, merged: true, mergeable: null, headSha: "x" }),
      checks: async () => [],
      merge: async () => undefined,
      deleteBranch: async () => {},
      comment: async () => {},
      workflowRuns: async () => [],
    };

    await runDaemon(t.ctx, { once: true, pollMs: 10, agentRunner: () => t.agents.runner, scout: false, research: false, migrations: () => api });

    expect(seen).toEqual(["pr"]);
    expect(released(t.ctx, t.job.id)).toBe(true);
  });
});
