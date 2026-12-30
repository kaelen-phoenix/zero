import { afterEach, describe, expect, it } from "vitest";
import { requestWork, stop } from "../src/app.js";
import { runDaemon, waitsItsTurn } from "../src/daemon.js";
import { activeJobs } from "../src/line-pause.js";
import { waitingFor } from "../src/line/after.js";
import { dependencyPass } from "../src/line/after-pass.js";
import { answerJob } from "../src/line/answer.js";
import type { MergeApi, PullRequestState } from "../src/line/automerge.js";
import { discardedByFactory } from "../src/line/finish.js";
import type { Dependency, Job } from "../src/state/store.js";
import { cleanup, fakeAgents, gitIn, gitRepo, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const passes = `node -e "process.exit(0)"`;
const URL = "https://github.com/kaelen/demo/pull/12";
const PR: Dependency = { kind: "pr", repository: "kaelen/demo", number: 12, url: URL };
const on = (job: Job): Dependency => ({ kind: "job", id: job.id });

function factory(line: Record<string, unknown> = {}) {
  const repo = gitRepo();
  const ctx = testFactory({ level: "L3", isolation: "worktree", lines: [{ name: "demo", repo, verify: [passes], integrate: "branch", ...line }] });
  const add = (after?: Dependency[], text = "pedido") => requestWork(ctx, { text }, after).job;
  const get = (job: Job) => ctx.store.getJob(job.id)!;
  const pass = (pulls?: ReturnType<typeof github>) => dependencyPass(ctx, pulls);
  return { ctx, repo, add, get, pass };
}

/** GitHub answering each pull request number with what `prs` holds now. */
function github(prs: Record<number, Partial<PullRequestState>>) {
  return () =>
    ({
      pullRequest: async (n: number) => {
        if (!prs[n]) throw Object.assign(new Error("Not Found"), { status: 404 });
        return { open: true, merged: false, mergeable: true, headSha: "a".repeat(40), base: "main", ...prs[n] };
      },
    }) as unknown as MergeApi;
}

const head = (repo: string, ref = "HEAD") => gitIn(repo, "rev-parse", ref);
const merged = (commit: string) => ({ open: false, merged: true, mergeCommitSha: commit });

/** Commits `zero/<id>` on its own branch and leaves the repository on main. */
function branchFor(repo: string, job: Job) {
  gitIn(repo, "checkout", "-q", "-b", `zero/${job.id}`);
  writeTree(repo, { [`${job.id}.txt`]: "work" });
  gitIn(repo, "add", "-A");
  gitIn(repo, "commit", "-q", "-m", `zero(${job.id}): intento 1`);
  gitIn(repo, "checkout", "-q", "main");
}

describe("when a dependency is met", () => {
  it.each(["queued", "running", "waiting"] as const)("keeps waiting while the job is %s", async (status) => {
    const f = factory();
    const a = f.add();
    f.ctx.store.updateJob(a.id, { status });
    const b = f.add([on(a)]);
    await f.pass();
    expect(f.get(b)).toMatchObject({ status: "queued", after: [on(a)] });
    expect(f.get(b).after![0]!.done).toBeUndefined();
  });

  it("waits for a delivered branch until it is in the base", async () => {
    const f = factory();
    const a = f.add();
    branchFor(f.repo, a);
    f.ctx.store.finishJob(a.id, "delivered", { delivery: { mode: "branch", branch: `zero/${a.id}` } });
    const b = f.add([on(a)]);
    await f.pass();
    expect(f.get(b).after![0]!.done).toBeUndefined();
    gitIn(f.repo, "merge", "-q", "--no-ff", `zero/${a.id}`, "-m", "merge");
    gitIn(f.repo, "branch", "-q", "-d", `zero/${a.id}`);
    await f.pass();
    expect(f.get(b).after![0]!.done).toBe("merged");
  });

  it("takes a merge delivery with its commit and a job the factory closed as already in", async () => {
    const f = factory();
    const [a, c] = [f.add(), f.add()];
    f.ctx.store.finishJob(a.id, "delivered", { delivery: { mode: "merge", branch: `zero/${a.id}`, commit: head(f.repo) } });
    branchFor(f.repo, c);
    gitIn(f.repo, "merge", "-q", "--no-ff", `zero/${c.id}`, "-m", "merge");
    f.ctx.store.finishJob(c.id, "stopped", { reason: discardedByFactory("su rama ya está en la base") });
    const b = f.add([on(a), on(c)]);
    await f.pass();
    expect(f.get(b).after!.map((d) => d.done)).toEqual(["merged", "merged"]);
  });

  it("takes one the factory closed as already in although its pull request was closed unmerged", async () => {
    const f = factory();
    const a = f.add();
    branchFor(f.repo, a);
    gitIn(f.repo, "merge", "-q", "--no-ff", `zero/${a.id}`, "-m", "merge");
    f.ctx.store.finishJob(a.id, "stopped", { reason: discardedByFactory("los cambios ya están en la base"), delivery: { mode: "pull-request", branch: `zero/${a.id}`, url: URL } });
    const b = f.add([on(a)]);
    await f.pass(github({ 12: { open: false } }));
    expect(f.get(b).after![0]!.done).toBe("merged");
  });

  it("sees a pull request merged by hand, but not one still open", async () => {
    const f = factory();
    const a = f.add();
    f.ctx.store.finishJob(a.id, "delivered", { delivery: { mode: "pull-request", branch: `zero/${a.id}`, url: URL } });
    const b = f.add([on(a)]);
    const prs: Record<number, Partial<PullRequestState>> = { 12: {} };
    await f.pass(github(prs));
    expect(f.get(b).after![0]!.done).toBeUndefined();
    prs[12] = merged(head(f.repo));
    await f.pass(github(prs));
    expect(f.get(b).after![0]!.done).toBe("merged");
  });

  it("waits for the local base to have what GitHub merged, and says so", async () => {
    const f = factory();
    gitIn(f.repo, "checkout", "-q", "-b", "elsewhere");
    gitIn(f.repo, "commit", "-q", "--allow-empty", "-m", "merged on GitHub");
    const commit = head(f.repo);
    gitIn(f.repo, "checkout", "-q", "main");
    const b = f.add([PR]);
    const gh = github({ 12: merged(commit) });
    await f.pass(gh);
    expect(f.get(b).after![0]!.done).toBeUndefined();
    expect(waitingFor(f.get(b))).toMatch(/^espera a #12.*actualizar la base/);
    gitIn(f.repo, "merge", "-q", "--ff-only", "elsewhere");
    await f.pass(gh);
    expect(f.get(b).after).toEqual([{ ...PR, done: "merged" }]);
  });

  it("says it cannot check a pull request without GitHub", async () => {
    const f = factory();
    const b = f.add([PR]);
    await f.pass();
    expect(f.get(b).status).toBe("queued");
    expect(waitingFor(f.get(b))).toContain("sin acceso a GitHub");
  });
});

describe("a broken dependency", () => {
  const failedDependency = async () => {
    const f = factory();
    const [a, c] = [f.add(), f.add()];
    f.ctx.store.finishJob(a.id, "failed", { reason: "x" });
    const b = f.add([on(a), on(c)]);
    await f.pass();
    return { ...f, a, b, c };
  };

  it("asks, with rejecting as the default", async () => {
    const { get, a, b } = await failedDependency();
    expect(get(b)).toMatchObject({ status: "waiting", question: { kind: "dependency", onTimeout: "reject", text: expect.stringContaining(a.id) } });
  });

  it.each([
    ["stopped", (f: ReturnType<typeof factory>, a: Job) => void f.ctx.store.finishJob(a.id, "stopped", { reason: "Lo descartaste vos." })],
    ["gone", () => {}],
  ] as const)("asks when the job is %s", async (name, end) => {
    const f = factory();
    const a = name === "gone" ? ({ id: "ffffffff" } as Job) : f.add();
    end(f, a);
    const b = f.add([on(a)]);
    await f.pass();
    expect(f.get(b).question?.kind).toBe("dependency");
  });

  it("asks the same when the pull request is closed without merging", async () => {
    const f = factory();
    const b = f.add([PR]);
    await f.pass(github({ 12: { open: false } }));
    expect(f.get(b).question).toMatchObject({ kind: "dependency", onTimeout: "reject", text: expect.stringContaining("#12") });
    // Unable to ask again, the question stays.
    await f.pass();
    expect(f.get(b).status).toBe("waiting");
  });

  it("goes on without it when approved, still waiting for the rest", async () => {
    const f = await failedDependency();
    await answerJob(f.ctx, f.get(f.b), "approve");
    expect(f.get(f.b).status).toBe("queued");
    expect(f.get(f.b).after!.map((d) => d.done)).toEqual(["waived", undefined]);
    await f.pass();
    expect(f.get(f.b).status).toBe("queued");
    expect(waitingFor(f.get(f.b))).toBe(`espera a ${f.c.id}`);
  });

  it("ends the job stopped, never started, when rejected", async () => {
    const f = await failedDependency();
    await answerJob(f.ctx, f.get(f.b), "reject");
    expect(f.get(f.b)).toMatchObject({ status: "stopped", checkpoint: "none" });
    expect(f.ctx.store.spansForJob(f.b.id).find((s) => s.name === "zero.job")!.end).toBeTruthy();
  });

  it("withdraws the question when the dependency is retried or met", async () => {
    const f = await failedDependency();
    f.ctx.store.updateJob(f.a.id, { status: "queued" });
    await f.pass();
    expect(f.get(f.b)).toMatchObject({ status: "queued" });
    expect(f.get(f.b).question ?? null).toBeNull();

    f.ctx.store.finishJob(f.a.id, "failed", { reason: "x" });
    await f.pass();
    f.ctx.store.finishJob(f.a.id, "delivered", { delivery: { mode: "merge", branch: "x", commit: head(f.repo) } });
    await f.pass();
    expect(f.get(f.b)).toMatchObject({ status: "queued" });
    expect(f.get(f.b).after![0]!.done).toBe("merged");
  });

  it("does not ask about a job that was asked to stop", async () => {
    const f = factory();
    const a = f.add();
    f.ctx.store.finishJob(a.id, "failed", { reason: "x" });
    const b = f.add([on(a)]);
    await stop(f.ctx, b.id);
    await f.pass();
    expect(f.get(b).status).toBe("stopped");
  });
});

describe("held jobs and the queue", () => {
  const builder = () => fakeAgents({ build: (req) => void writeTree(req.cwd, { [`src/${Math.random().toString(36).slice(2)}.ts`]: "ok" }) });
  const daemon = (f: ReturnType<typeof factory>, prs: Record<number, Partial<PullRequestState>> = {}) =>
    runDaemon(f.ctx, { once: true, pollMs: 10, agentRunner: () => builder().runner, merges: github(prs) });

  it("do not count for another job's turn", () => {
    const f = factory();
    const low = requestWork(f.ctx, { text: "low", priority: "baja" }).job;
    const held = f.add([on(low)]);
    expect(activeJobs(f.ctx.store).map((j) => j.id)).toEqual([low.id]);
    expect(waitsItsTurn(low, [], activeJobs(f.ctx.store))).toBe(false);
    expect(f.get(held).status).toBe("queued");
  });

  it("let a low priority dependency run, and newer jobs of the line", async () => {
    const f = factory();
    const low = requestWork(f.ctx, { text: "low", priority: "baja" }).job;
    const held = f.add([on(low)]);
    const free = f.add();
    await daemon(f);
    expect(f.get(low).status).toBe("delivered");
    expect(f.get(free).status).toBe("delivered");
    // Delivered is not merged.
    expect(f.get(held)).toMatchObject({ status: "queued", checkpoint: "none" });
  });

  it("start once the daemon learns their pull request was merged", async () => {
    const f = factory();
    const b = f.add([PR]);
    await daemon(f, { 12: {} });
    expect(f.get(b).status).toBe("queued");
    await daemon(f, { 12: merged(head(f.repo)) });
    expect(f.get(b).status).toBe("delivered");
  });

  it("are not held again once they started", async () => {
    const f = factory();
    const b = f.add([PR]);
    f.ctx.store.updateJob(b.id, { checkpoint: "spec" });
    expect(activeJobs(f.ctx.store).map((j) => j.id)).toEqual([b.id]);
  });
});
