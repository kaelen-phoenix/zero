import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answer, factoryStatus, mergePullRequest, requestWork, retryJob, stop } from "../src/app.js";
import type { AgentRequest, AgentRun } from "../src/agent.js";
import type { QuotaReport } from "../src/engines/index.js";
import { failedTests, MAX_CHECK_FIXES, MAX_FAILED_TESTS, MAX_REFRESHES, mergeKey, pollMerges, watchedJobs, type Check, type MergeApi, type MergeState, type PullRequestState } from "../src/line/automerge.js";
import { cleanupKey } from "../src/line/cleanup.js";
import { saveTrain } from "../src/line/train.js";
import { finalizeJob, prRefreshKey } from "../src/line/finish.js";
import { runJob, type RunnerDeps } from "../src/line/runner.js";
import { log } from "../src/log.js";
import { conflictMarkers, workCopyAt } from "../src/workspace.js";
import { memoryCoord, claimJob } from "../src/coord/protocol.js";
import { pushProgress, pushedKey } from "../src/coord/progress.js";
import { integrate } from "../src/line/integrate.js";
import { machineIdentity } from "../src/machine.js";
import { cleanup, fakeAgents, gitIn, gitRepo, run, simulatedBox, tempDir, testFactory, writeTree } from "./helpers.js";

// These suites drive many real git clones and merges, and passed the 60 s limit when the whole suite ran in parallel on Windows.
vi.setConfig({ testTimeout: 180_000 });

afterEach(() => {
  vi.unstubAllEnvs();
  return cleanup();
});

const URL = "https://github.com/kaelen/demo/pull/10";
const green: Check[] = [{ name: "check", done: true, ok: true }];
const usedUp: QuotaReport = { billing: "subscription", limited: true, windows: [{ name: "five_hour", label: "5 horas", utilization: 1, status: "exhausted", resetsAt: new Date(Date.now() + 3_600_000).toISOString() }] };

type Build = (req: AgentRequest<any>) => Partial<AgentRun<any>> | void;

/**
 * A line with a real bare remote (its path looks like GitHub, so the first
 * delivery goes the normal way), with a job delivered as a pull request that
 * changed `shared.txt`, and a second clone standing for other people.
 */
async function delivered(opts: { level?: string; maxAttempts?: number; verify?: string[]; isolation?: string; change?: Record<string, string>; over?: Record<string, unknown> } = {}) {
  const bare = join(tempDir("zero-remote-"), "github.com", "kaelen", "demo.git").replace(/\\/g, "/");
  mkdirSync(bare, { recursive: true });
  run("git", ["init", "-q", "--bare", "-b", "main"], bare);
  const repo = gitRepo({ "shared.txt": "base\n", "README.md": "# demo\n" });
  gitIn(repo, "remote", "add", "origin", bare);
  gitIn(repo, "push", "-q", "origin", "main");
  const other = tempDir("zero-other-");
  run("git", ["clone", "-q", "-c", "core.autocrlf=false", bare, "."], other);
  vi.stubEnv("GH_TOKEN", "test-token");

  const isolation = opts.isolation ?? "worktree";
  const ctx = testFactory({ level: opts.level ?? "L2", isolation, lines: [{ name: "demo", repo, integrate: "pull-request", autoMerge: true, maxAttempts: opts.maxAttempts ?? 3, verify: opts.verify ?? [`node -e "process.exit(0)"`] }], ...opts.over });
  let build: Build = (req) => void writeTree(req.cwd, opts.change ?? { "shared.txt": "job\n" });
  const agents = fakeAgents({ build: (req) => build(req) });
  const opened: string[] = [];
  const box = isolation === "container" ? simulatedBox(agents.runner).box : undefined;
  const deps: RunnerDeps = { ...ctx, runAgent: agents.runner, box, pullRequests: () => ({ openPullRequest: async ({ head }) => (opened.push(head), URL) }) };

  const { job } = requestWork(ctx, { text: "cambiá shared.txt" });
  let first = await runJob(job.id, deps);
  while (first.status === "waiting") {
    await answer(ctx, job.id, "approve");
    first = await runJob(job.id, deps);
  }
  expect(first).toMatchObject({ status: "delivered", attempt: 1, delivery: { url: URL, autoMerge: true } });
  const branch = `zero/${job.id}`;
  const remoteTip = () => run("git", ["rev-parse", `refs/heads/${branch}`], bare);
  const localTip = () => run("git", ["rev-parse", `refs/heads/${branch}`], repo);
  const head = remoteTip();
  expect(localTip()).toBe(head);

  /** The base moves on GitHub, in a way that conflicts with the job unless told otherwise. */
  const moveBase = (file = "shared.txt", content = "theirs\n") => {
    gitIn(other, "checkout", "-q", "main");
    gitIn(other, "pull", "-q", "origin", "main");
    writeTree(other, { [file]: content });
    gitIn(other, "add", "-A");
    gitIn(other, "commit", "-q", "-m", `base: ${file}`);
    gitIn(other, "push", "-q", "origin", "main");
    return run("git", ["rev-parse", "refs/heads/main"], bare);
  };

  const did: string[] = [];
  const state = { pr: { open: true, merged: false, mergeable: false, headSha: head } as PullRequestState, checks: green };
  const gh: MergeApi = {
    pullRequest: async () => state.pr,
    checks: async () => state.checks,
    merge: async (_n, sha) => {
      did.push(`merge ${sha}`);
      state.pr = { ...state.pr, open: false, merged: true };
      return "merged-sha";
    },
    deleteBranch: async () => {},
    comment: async (_n, body) => void did.push(`comment: ${body}`),
  };
  const pass = () => pollMerges(ctx, () => gh);
  const merge = () => JSON.parse(ctx.store.getKv(mergeKey(job.id))!) as MergeState;
  const again = () => runJob(job.id, deps);
  const parents = (rev: string) => run("git", ["rev-list", "--parents", "-n", "1", rev], bare).split(" ").length - 1;
  const contained = (rev: string, tip: string) => run("git", ["merge-base", "--is-ancestor", rev, tip], bare);
  return { ctx, repo, bare, other, job, branch, head, remoteTip, localTip, moveBase, did, state, gh, pass, merge, again, parents, contained, agents, opened, delivery: first.delivery, setBuild: (b: Build) => void (build = b) };
}

const resolves = (content = "resolved\n"): Build => (req) => void writeTree(req.cwd, { "shared.txt": content });
const leavesMarkers: Build = (req) => void writeTree(req.cwd, { "shared.txt": "<<<<<<< HEAD\njob\n=======\ntheirs\n>>>>>>> origin/main\n" });
const merging = (cwd: string) => gitIn(cwd, "rev-parse", "--git-path", "MERGE_HEAD");
const inMerge = (cwd: string) => existsSync(resolve(cwd, merging(cwd)));
const unmerged = (cwd: string) => gitIn(cwd, "diff", "--name-only", "--diff-filter=U");

describe("a pull request in conflict with its base", () => {
  it("merges the base, resolves the conflict as one more attempt and pushes to the same pull request", async () => {
    const f = await delivered();
    const base = f.moveBase();
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)).toMatchObject({ status: "queued", delivery: f.delivery });
    expect(f.ctx.store.getJob(f.job.id)!.finishedAt).toBeUndefined();
    expect(f.did).toEqual([]);
    expect(f.merge().resolving).toBe(f.head);

    const prompts: string[] = [];
    f.setBuild((req) => {
      prompts.push(req.prompt);
      expect(inMerge(req.cwd)).toBe(true);
      return resolves()(req);
    });
    const done = await f.again();

    expect(prompts[0]).toContain("shared.txt");
    expect(done).toMatchObject({ status: "delivered", attempt: 2, delivery: f.delivery });
    expect(f.opened).toHaveLength(1);
    const tip = f.remoteTip();
    expect(tip).not.toBe(f.head);
    f.contained(f.head, tip);
    f.contained(base, tip);
    expect(f.parents(tip)).toBe(2);
    expect(run("git", ["show", `${tip}:shared.txt`], f.bare)).toBe("resolved");
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
    expect(watchedJobs(f.ctx).map((j) => j.id)).toEqual([f.job.id]);
    expect(f.did).toEqual([]);
  });

  it("resolves it even when the first build spent every attempt", async () => {
    const f = await delivered();
    f.ctx.store.updateJob(f.job.id, { attempt: 3 });
    f.moveBase();
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)).toMatchObject({ status: "queued", attempt: 2 });
    expect(f.merge()).toMatchObject({ resolving: f.head, resolutions: 1 });
    f.setBuild(resolves());
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 3, delivery: f.delivery });
    expect(f.remoteTip()).not.toBe(f.head);
    expect(run("git", ["show", `${f.remoteTip()}:shared.txt`], f.bare)).toBe("resolved");
    expect(f.opened).toHaveLength(1);
  });

  it("concludes the merge with two parents even when the resolution equals HEAD", async () => {
    const f = await delivered();
    f.moveBase();
    await f.pass();
    f.setBuild(resolves("job\n"));
    expect((await f.again()).status).toBe("delivered");
    expect(f.parents(f.remoteTip())).toBe(2);
  });

  it("spends no attempt and calls no build when the merge is clean, but verifies again", async () => {
    const log = join(tempDir("zero-log-"), "verify.log").replace(/\\/g, "/");
    const f = await delivered({ verify: [`node -e "require('fs').appendFileSync('${log}','x')"`] });
    const verified = readFileSync(log, "utf8").length;
    const builds = f.agents.count.build;
    const reviews = f.agents.count.review!;
    const base = f.moveBase("other.txt", "new\n");
    await f.pass();
    const done = await f.again();
    expect(done).toMatchObject({ status: "delivered", attempt: 1, delivery: f.delivery });
    expect(f.agents.count.build).toBe(builds);
    expect(f.agents.count.review).toBe(reviews + 1);
    expect(readFileSync(log, "utf8").length).toBe(verified + 1);
    f.contained(base, f.remoteTip());
    f.contained(f.head, f.remoteTip());
    expect(f.remoteTip()).not.toBe(f.head);
  });

  it("resolves imports in conflict without a model and goes on at verify without spending an attempt", async () => {
    const f = await delivered({ change: { "shared.txt": `import { a } from "./a.js";\nbase\n` } });
    const builds = f.agents.count.build;
    const base = f.moveBase("shared.txt", `import { b } from "./b.js";\nbase\n`);
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)).toMatchObject({ status: "queued", attempt: 1 });
    f.setBuild(() => {
      throw new Error("build must not be called");
    });
    const done = await f.again();
    expect(done).toMatchObject({ status: "delivered", attempt: 1, delivery: f.delivery });
    expect(f.agents.count.build).toBe(builds);
    const tip = f.remoteTip();
    f.contained(base, tip);
    f.contained(f.head, tip);
    expect(f.parents(tip)).toBe(2);
    expect(run("git", ["show", `${tip}:shared.txt`], f.bare)).toBe(`import { a } from "./a.js";\nimport { b } from "./b.js";\nbase`);
    expect(f.ctx.store.spansForJob(f.job.id).some((s) => s.name === "zero.conflicts.simple")).toBe(true);
  });

  /** The pull request blocked in conflict, as the merges pass leaves it, then retried by the person in charge. */
  const retried = (f: Awaited<ReturnType<typeof delivered>>) => {
    const state: MergeState = { status: "blocked", why: "en conflicto con la rama base", backoff: { sha: f.head, mergeable: false, why: "en conflicto con la rama base", delayMs: 300_000, nextChecksAt: new Date(Date.now() - 1000).toISOString() } };
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify(state));
    expect(retryJob(f.ctx, f.job.id)).toMatchObject({ kind: "pull-request", job: { attempt: 0 } });
  };

  it("resumes at verify without building when a retried pull request at attempt 0 merges the base cleanly", async () => {
    const log = join(tempDir("zero-log-"), "verify.log").replace(/\\/g, "/");
    const f = await delivered({ verify: [`node -e "require('fs').appendFileSync('${log}','x')"`] });
    retried(f);
    const verified = readFileSync(log, "utf8").length;
    const builds = f.agents.count.build;
    const reviews = f.agents.count.review!;
    const base = f.moveBase("other.txt", "new\n");
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)).toMatchObject({ status: "queued", attempt: 0 });
    const spansBefore = new Set(f.ctx.store.spansForJob(f.job.id).map((s) => s.id));
    const done = await f.again();
    expect(done).toMatchObject({ status: "delivered", attempt: 0, delivery: f.delivery });
    expect(f.agents.count.build).toBe(builds);
    expect(f.agents.count.review).toBe(reviews + 1);
    expect(readFileSync(log, "utf8").length).toBe(verified + 1);
    f.contained(base, f.remoteTip());
    f.contained(f.head, f.remoteTip());
    const attempts = f.ctx.store.spansForJob(f.job.id).filter((s) => s.name === "zero.attempt" && !spansBefore.has(s.id));
    expect(attempts.map((s) => s.attrs["zero.attempt"])).toEqual([1]);
  });

  it("still builds a retried pull request at attempt 0 when its base merge conflicts", async () => {
    const f = await delivered();
    retried(f);
    f.moveBase();
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)).toMatchObject({ status: "queued", attempt: 0 });
    const builds = f.agents.count.build!;
    f.setBuild((req) => {
      expect(inMerge(req.cwd)).toBe(true);
      return resolves()(req);
    });
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 1, delivery: f.delivery });
    expect(f.agents.count.build).toBe(builds + 1);
  });

  it("builds a fresh job, which has no refresh mark", async () => {
    const f = await delivered();
    expect(f.agents.count.build).toBe(1);
    expect(f.ctx.store.getJob(f.job.id)!.attempt).toBe(1);
  });

  it("gives the replacement engine the same merge in progress when the plan cuts the build", async () => {
    const f = await delivered({ over: { engine: "claude", fallback: ["codex"] } });
    f.moveBase();
    await f.pass();
    const seen: { engine?: string; inMerge: boolean; unmerged: string }[] = [];
    f.setBuild((req) => {
      seen.push({ engine: req.engine?.name, inMerge: inMerge(req.cwd), unmerged: unmerged(req.cwd) });
      if (seen.length > 1) return resolves()(req);
      writeTree(req.cwd, { "half-done.txt": "x" });
      return { ok: false, text: "limit", quota: usedUp };
    });
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 2 });
    expect(seen).toEqual([
      { engine: "claude", inMerge: true, unmerged: "shared.txt" },
      { engine: "codex", inMerge: true, unmerged: "shared.txt" },
    ]);
    expect(f.parents(f.remoteTip())).toBe(2);
    expect(run("git", ["ls-tree", "--name-only", f.remoteTip()], f.bare)).not.toContain("half-done");
  });

  it("updates through the isolation box's clone too", async () => {
    const f = await delivered({ isolation: "container" });
    const base = f.moveBase();
    await f.pass();
    f.setBuild(resolves());
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 2, delivery: f.delivery });
    const tip = f.remoteTip();
    f.contained(base, tip);
    f.contained(f.head, tip);
    expect(f.parents(tip)).toBe(2);
    expect(f.localTip()).toBe(tip);
  });

  it("goes back to the queue once more when the base moves again after a good update", async () => {
    const f = await delivered({ maxAttempts: 4 });
    f.moveBase();
    await f.pass();
    f.setBuild(resolves());
    await f.again();
    const updated = f.remoteTip();
    f.moveBase("shared.txt", "theirs again\n");
    f.state.pr = { ...f.state.pr, headSha: updated };
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("queued");
    expect(f.merge().resolving).toBe(updated);
    f.setBuild(resolves("resolved twice\n"));
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 3 });
    f.contained(updated, f.remoteTip());
    // Three whole deliveries on real git in one test, the slowest of the file: under the full suite's load (on Windows
    // above all) they do not fit in the default limit.
  }, 120_000);
});

describe("a pull request with failed checks GitHub has not called mergeable", () => {
  const red: Check[] = [{ name: "test", done: true, ok: false, run: 7 }];
  /** Failed checks, `mergeable: null`, and every way to unblock it on GitHub recorded. */
  const failing = async () => {
    const f = await delivered();
    f.state.pr = { ...f.state.pr, mergeable: null };
    f.state.checks = red;
    f.gh.behind = async () => (f.did.push("behind"), true);
    f.gh.updateBranch = async () => void f.did.push("updateBranch");
    f.gh.rerun = async () => void f.did.push("rerun");
    f.gh.failedLog = async () => (f.did.push("failedLog"), "log");
    return f;
  };

  it("is tested locally and taken back when the base conflicts with it", async () => {
    const f = await failing();
    f.moveBase();
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)).toMatchObject({ status: "queued", delivery: f.delivery });
    expect(JSON.parse(f.ctx.store.getKv(prRefreshKey(f.job.id))!)).toMatchObject({ head: f.head });
    expect(f.merge()).toMatchObject({ status: "waiting", resolving: f.head, resolutions: 1, conflict: f.head });
    expect(f.did).toEqual([]);
  });

  it("is reported as in conflict, not as failed checks, once the resolutions are used up", async () => {
    const f = await failing();
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "waiting", resolutions: 2 } satisfies MergeState));
    f.moveBase();
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
    const state = f.merge();
    expect(state.status).toBe("blocked");
    expect(state.why).toMatch(/^en conflicto con la rama base; ya se usaron las 2 resoluciones/);
    expect(f.did).toHaveLength(1);
    expect(f.did[0]).toMatch(/^comment: .*en conflicto con la rama base/);
    expect(f.did[0]).not.toContain("fallaron los checks");

    // Looked at again later, it stays a conflict without asking for its checks.
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ ...f.merge(), backoff: undefined } satisfies MergeState));
    await f.pass();
    expect(f.merge().why).toMatch(/^en conflicto con la rama base/);
    expect(f.did).toHaveLength(1);
  });

  it("keeps the checks path when it merges cleanly with its base", async () => {
    const f = await failing();
    f.moveBase("other.txt", "new\n");
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
    expect(f.merge().conflict).toBeUndefined();
    expect(f.merge().resolving).toBeUndefined();
    expect(f.did).toContain("rerun");
  });
});

describe("conflict markers", () => {
  it("fails the attempt without a commit, names the file and starts the merge again", async () => {
    const f = await delivered();
    const base = f.moveBase();
    await f.pass();
    const prompts: string[] = [];
    const heads: string[] = [];
    f.setBuild((req) => {
      prompts.push(req.prompt);
      heads.push(gitIn(req.cwd, "rev-parse", "HEAD"));
      expect(inMerge(req.cwd)).toBe(true);
      expect(unmerged(req.cwd)).toBe("shared.txt");
      return prompts.length === 1 ? leavesMarkers(req) : resolves()(req);
    });
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 3 });
    expect(heads).toEqual([f.head, f.head]);
    expect(prompts[1]).toMatch(/marcadores de conflicto/);
    expect(prompts[1]).toContain("shared.txt");
    for (const commit of run("git", ["rev-list", `${base}..${f.remoteTip()}`], f.bare).split("\n")) {
      expect(run("git", ["show", `${commit}:shared.txt`], f.bare)).not.toContain("<<<<<<<");
    }
  });

  it("pushes nothing when every attempt leaves markers, and tells the pull request once", async () => {
    const f = await delivered();
    f.moveBase();
    await f.pass();
    f.setBuild(leavesMarkers);
    const done = await f.again();
    expect(done).toMatchObject({ status: "delivered", attempt: 3, delivery: f.delivery });
    expect(done.reason).toBeUndefined();
    expect(f.remoteTip()).toBe(f.head);
    expect(f.localTip()).toBe(f.head);
    expect(watchedJobs(f.ctx).map((j) => j.id)).toEqual([f.job.id]);
    expect((await f.ctx.townhall.recall({ kinds: ["blocker"] })).map((p) => p.body).join()).toMatch(/No se actualizó el pull request/);

    await f.pass();
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.did).toEqual([expect.stringMatching(/^comment: .*en conflicto con la rama base/)]);

    // A person fixes it with a push: it merges like any other.
    f.state.pr = { ...f.state.pr, mergeable: true, headSha: "fixed" };
    await f.pass();
    expect(f.did.at(-1)).toBe("merge fixed");
  });

  it("does not keep a commit the agent made on its own with markers", async () => {
    const f = await delivered();
    f.moveBase();
    await f.pass();
    let calls = 0;
    let own = "";
    f.setBuild((req) => {
      if (++calls > 1) {
        expect(gitIn(req.cwd, "rev-parse", "HEAD")).toBe(f.head);
        expect(inMerge(req.cwd)).toBe(true);
        return resolves()(req);
      }
      leavesMarkers(req);
      gitIn(req.cwd, "add", "-A");
      gitIn(req.cwd, "commit", "-q", "-m", "yo commiteo");
      own = gitIn(req.cwd, "rev-parse", "HEAD");
    });
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 3 });
    expect(calls).toBe(2);
    const history = run("git", ["rev-list", f.remoteTip()], f.bare).split("\n");
    expect(history).not.toContain(own);
  });

  it("does not take an aborted merge for a resolved one", async () => {
    const f = await delivered();
    f.moveBase();
    await f.pass();
    let calls = 0;
    f.setBuild((req) => {
      if (++calls > 1) return resolves()(req);
      gitIn(req.cwd, "merge", "--abort");
      writeTree(req.cwd, { "shared.txt": "sin mezcla\n" });
    });
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 3 });
    expect(f.parents(f.remoteTip())).toBe(2);
    expect(run("git", ["show", `${f.remoteTip()}:shared.txt`], f.bare)).toBe("resolved");
  });

  it("finds them per file: regular files only, CRLF tolerated, bare ======= allowed", () => {
    const dir = tempDir();
    writeTree(dir, {
      "conflict.txt": "a\n<<<<<<< HEAD\nb\n",
      "crlf.txt": "a\r\n|||||||\r\nb\r\n",
      "closing.txt": ">>>>>>> main\n",
      "doc.md": "Title\n=======\n",
      "inner.txt": "x <<<<<<< y\n",
    });
    mkdirSync(join(dir, "folder"));
    expect(conflictMarkers(dir, ["conflict.txt", "crlf.txt", "closing.txt", "doc.md", "inner.txt", "folder", "gone.txt"])).toEqual(["conflict.txt", "crlf.txt", "closing.txt"]);
  });
});

describe("a base that keeps moving during the update", () => {
  type Delivered = Awaited<ReturnType<typeof delivered>>;
  /** A fetch by anyone else in the line's repository, like the daemon's passes: origin/main is shared with this job's worktree. */
  const moveAndFetch = (f: Delivered, file: string, content: string) => {
    const moved = f.moveBase(file, content);
    gitIn(f.repo, "fetch", "-q", "origin", "main");
    expect(gitIn(f.repo, "rev-parse", "refs/remotes/origin/main")).toBe(moved);
    return moved;
  };
  const isAncestor = (f: Delivered, rev: string, tip: string) => spawnSync("git", ["merge-base", "--is-ancestor", rev, tip], { cwd: f.bare }).status === 0;
  const twoFiles = { "shared.txt": "job\n", "second.txt": "job second\n" };

  it("restarts the same merge after a failed attempt, so no conflict appears that the mark does not name", async () => {
    const f = await delivered({ change: twoFiles });
    const base = f.moveBase();
    await f.pass();
    let later = "";
    const prompts: string[] = [];
    f.setBuild((req) => {
      prompts.push(req.prompt);
      expect(unmerged(req.cwd)).toBe("shared.txt");
      expect(readFileSync(join(req.cwd, "second.txt"), "utf8")).toBe("job second\n");
      if (prompts.length > 1) return resolves()(req);
      // Merged as it is now, this base would also conflict in second.txt, which no marker check looks at.
      later = moveAndFetch(f, "second.txt", "theirs second\n");
      return leavesMarkers(req);
    });
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 3, delivery: f.delivery });
    expect(prompts).toHaveLength(2);
    const tip = f.remoteTip();
    expect(run("git", ["show", `${tip}:second.txt`], f.bare)).toBe("job second");
    expect(run("git", ["show", `${tip}:shared.txt`], f.bare)).toBe("resolved");
    expect(isAncestor(f, base, tip)).toBe(true);
    expect(isAncestor(f, later, tip)).toBe(false);
  });

  it("restarts the same merge for the replacement engine when the plan cuts the build", async () => {
    const f = await delivered({ change: twoFiles, over: { engine: "claude", fallback: ["codex"] } });
    f.moveBase();
    await f.pass();
    const seen: string[] = [];
    f.setBuild((req) => {
      seen.push(unmerged(req.cwd));
      if (seen.length > 1) return resolves()(req);
      moveAndFetch(f, "second.txt", "theirs second\n");
      return { ok: false, text: "limit", quota: usedUp };
    });
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 2 });
    expect(seen).toEqual(["shared.txt", "shared.txt"]);
  });

  it("keeps a good resolution when the base moved during the build, and the new tip gets its own turn", async () => {
    const f = await delivered();
    const base = f.moveBase();
    await f.pass();
    let later = "";
    f.setBuild((req) => {
      later = moveAndFetch(f, "other.txt", "new\n");
      return resolves()(req);
    });
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 2, delivery: f.delivery });
    const tip = f.remoteTip();
    expect(tip).not.toBe(f.head);
    expect(isAncestor(f, base, tip)).toBe(true);
    expect(isAncestor(f, later, tip)).toBe(false);
    expect(f.parents(tip)).toBe(2);

    f.state.pr = { ...f.state.pr, headSha: tip };
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("queued");
    expect(f.merge().resolving).toBe(tip);
    expect(f.did).toEqual([]);
  });

  it("still pushes when the base moved during the approval wait", async () => {
    const f = await delivered({ level: "L0" });
    const base = f.moveBase();
    await f.pass();
    f.setBuild(resolves());
    expect(await f.again()).toMatchObject({ status: "waiting", question: { kind: "before-integrate" } });
    const later = moveAndFetch(f, "other.txt", "new\n");
    await answer(f.ctx, f.job.id, "approve");
    expect(await f.again()).toMatchObject({ status: "delivered", delivery: f.delivery });
    const tip = f.remoteTip();
    expect(tip).not.toBe(f.head);
    expect(isAncestor(f, base, tip)).toBe(true);
    expect(isAncestor(f, later, tip)).toBe(false);
  });
});

describe("what is not pushed", () => {
  it("keeps a commit that reached the remote branch during the update", async () => {
    const f = await delivered();
    f.moveBase();
    await f.pass();
    let theirs = "";
    f.setBuild((req) => {
      gitIn(f.other, "fetch", "-q", "origin");
      gitIn(f.other, "checkout", "-q", "-b", "person", `origin/${f.branch}`);
      writeTree(f.other, { "person.txt": "mine\n" });
      gitIn(f.other, "add", "-A");
      gitIn(f.other, "commit", "-q", "-m", "a person's commit");
      gitIn(f.other, "push", "-q", "origin", `person:${f.branch}`);
      theirs = gitIn(f.other, "rev-parse", "HEAD");
      return resolves()(req);
    });
    const done = await f.again();
    expect(done).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(f.remoteTip()).toBe(theirs);
    expect(f.localTip()).toBe(f.head);
    expect(f.opened).toHaveLength(1);
  });

  it("leaves the remote branch alone when the verification fails and no attempts are left", async () => {
    const verify = `node -e "process.exit(require('fs').readFileSync('shared.txt','utf8').includes('malo') ? 1 : 0)"`;
    const f = await delivered({ maxAttempts: 2, verify: [verify] });
    f.moveBase();
    await f.pass();
    f.setBuild(resolves("malo\n"));
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 2, delivery: f.delivery });
    expect(f.remoteTip()).toBe(f.head);
    expect(f.localTip()).toBe(f.head);
    expect(watchedJobs(f.ctx).map((j) => j.id)).toEqual([f.job.id]);
  });

  it("returns to delivered when the person stops the job during the update", async () => {
    const f = await delivered();
    f.moveBase();
    await f.pass();
    const controller = new AbortController();
    f.setBuild(() => (controller.abort("stop"), { ok: false, text: "cancelled" }));
    const done = await runJob(f.job.id, { ...f.ctx, runAgent: f.agents.runner }, controller.signal);
    expect(done).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(done.reason).toBeUndefined();
    expect(f.remoteTip()).toBe(f.head);
    expect(f.localTip()).toBe(f.head);
    expect(watchedJobs(f.ctx).map((j) => j.id)).toEqual([f.job.id]);
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
  });

  it("returns to delivered when a queued update is stopped", async () => {
    const f = await delivered();
    f.moveBase();
    await f.pass();
    const { job } = await stop(f.ctx, f.job.id);
    expect(job).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(f.localTip()).toBe(f.head);
  });

  it("waits while the job's last work copy is still pending removal, then takes it back", async () => {
    const f = await delivered();
    f.moveBase();
    f.ctx.store.setKv(cleanupKey(f.job.id), JSON.stringify({ repo: f.repo, path: "/some/copy", error: "EBUSY", since: new Date().toISOString() }));
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
    expect(f.merge().resolving).toBeUndefined();

    f.ctx.store.deleteKv(cleanupKey(f.job.id));
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ ...f.merge(), backoff: undefined } satisfies MergeState));
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("queued");
    expect(f.merge().resolving).toBe(f.head);
  });

  it("gives up when the merge finds nothing to do", async () => {
    const f = await delivered();
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("queued");
    expect(await f.again()).toMatchObject({ status: "delivered", attempt: 1, delivery: f.delivery });
    expect(f.remoteTip()).toBe(f.head);
    await f.pass();
    expect(f.did).toEqual([expect.stringMatching(/en conflicto con la rama base; falló la resolución automática de este head/)]);
  });
});

describe("an earlier approval", () => {
  it("does not cover the merged code: on L1 it asks again before pushing", async () => {
    const f = await delivered({ level: "L1" });
    f.ctx.store.updateJob(f.job.id, { approvals: { ...f.ctx.store.getJob(f.job.id)!.approvals, integrate: true } });
    f.moveBase();
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.approvals.integrate).toBeUndefined();
    f.setBuild(resolves());
    expect(await f.again()).toMatchObject({ status: "waiting", question: { kind: "before-integrate" } });
    expect(f.remoteTip()).toBe(f.head);

    await answer(f.ctx, f.job.id, "approve");
    expect(await f.again()).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(f.remoteTip()).not.toBe(f.head);
    expect(f.parents(f.remoteTip())).toBe(2);
  });

  it("does not ask on L1 when nobody approved anything before", async () => {
    const f = await delivered({ level: "L1" });
    f.moveBase();
    await f.pass();
    f.setBuild(resolves());
    expect(await f.again()).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(f.remoteTip()).not.toBe(f.head);
  });

  it("returns to delivered when the new question is rejected", async () => {
    const f = await delivered({ level: "L0" });
    f.moveBase();
    await f.pass();
    f.setBuild(resolves());
    await f.again();
    expect(await answer(f.ctx, f.job.id, "reject")).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(f.remoteTip()).toBe(f.head);
    expect(f.localTip()).toBe(f.head);
  });
});

describe("mergeBase", () => {
  it("merges, says when there is nothing to do, and refuses without leaving a merge behind", () => {
    const repo = gitRepo({ "a.txt": "a\n" });
    gitIn(repo, "checkout", "-q", "-b", "work");
    writeTree(repo, { "b.txt": "b\n" });
    gitIn(repo, "add", "-A");
    gitIn(repo, "commit", "-q", "-m", "work");
    const copy = workCopyAt(repo, "main", "work");
    expect(copy.mergeBase("m")).toEqual({ outcome: "up-to-date" });

    gitIn(repo, "checkout", "-q", "main");
    writeTree(repo, { "c.txt": "c\n" });
    gitIn(repo, "add", "-A");
    gitIn(repo, "commit", "-q", "-m", "main moves");
    gitIn(repo, "checkout", "-q", "work");
    writeTree(repo, { "c.txt": "untracked\n" });
    const refused = copy.mergeBase("m");
    expect(refused).toMatchObject({ outcome: "refused", reason: expect.stringContaining("c.txt") });
    expect(inMerge(repo)).toBe(false);

    const tip = gitIn(repo, "rev-parse", "HEAD");
    expect(copy.mergeBase("m", tip)).toEqual({ outcome: "merged" });
    expect(gitIn(repo, "log", "-1", "--format=%s %an")).toBe("m zero");
  });

  it("leaves a conflict in progress, and starts it again from the tip", () => {
    const repo = gitRepo({ "a.txt": "a\n" });
    gitIn(repo, "checkout", "-q", "-b", "work");
    writeTree(repo, { "a.txt": "work\n" });
    gitIn(repo, "add", "-A");
    gitIn(repo, "commit", "-q", "-m", "work");
    gitIn(repo, "checkout", "-q", "main");
    writeTree(repo, { "a.txt": "main\n" });
    gitIn(repo, "add", "-A");
    gitIn(repo, "commit", "-q", "-m", "main");
    gitIn(repo, "checkout", "-q", "work");
    const tip = gitIn(repo, "rev-parse", "HEAD");
    const copy = workCopyAt(repo, "main", "work");
    expect(copy.mergeBase("m")).toEqual({ outcome: "conflict", paths: ["a.txt"] });
    writeTree(repo, { "a.txt": "half\n" });
    expect(copy.mergeBase("m", tip)).toEqual({ outcome: "conflict", paths: ["a.txt"] });
    expect(readFileSync(join(repo, "a.txt"), "utf8")).toContain("<<<<<<<");
    writeTree(repo, { "a.txt": "work\n" });
    expect(copy.commitAll("done")).toBe(true);
    expect(gitIn(repo, "rev-list", "--parents", "-n", "1", "HEAD").split(" ")).toHaveLength(3);
    expect(copy.commitAll("nothing")).toBe(false);
  });

  it("merges the commit it is given, not where the base's ref is now", () => {
    const repo = gitRepo({ "a.txt": "a\n" });
    gitIn(repo, "checkout", "-q", "-b", "work");
    writeTree(repo, { "b.txt": "b\n" });
    gitIn(repo, "add", "-A");
    gitIn(repo, "commit", "-q", "-m", "work");
    const tip = gitIn(repo, "rev-parse", "HEAD");
    gitIn(repo, "checkout", "-q", "main");
    writeTree(repo, { "c.txt": "c\n" });
    gitIn(repo, "add", "-A");
    gitIn(repo, "commit", "-q", "-m", "pinned");
    const pinned = gitIn(repo, "rev-parse", "HEAD");
    writeTree(repo, { "d.txt": "d\n" });
    gitIn(repo, "add", "-A");
    gitIn(repo, "commit", "-q", "-m", "later");
    gitIn(repo, "checkout", "-q", "work");
    expect(workCopyAt(repo, "main", "work").mergeBase("m", tip, pinned)).toEqual({ outcome: "merged" });
    expect(existsSync(join(repo, "c.txt"))).toBe(true);
    expect(existsSync(join(repo, "d.txt"))).toBe(false);
  });
});

describe("a pull request whose checks fail for the change's own reasons", () => {
  const red: Check[] = [{ name: "test", done: true, ok: false, run: 7 }];
  const token = `ghp_${"a".repeat(36)}`;
  const ciLog = [
    "2026-11-12T10:00:00.0000000Z > vitest run",
    "2026-11-12T10:00:01.0000000Z \x1b[31m FAIL  test/foo.test.ts > adds\x1b[39m",
    `2026-11-12T10:00:02.0000000Z GH_TOKEN ${token}`,
    "2026-11-12T10:00:03.0000000Z Error: Process completed with exit code 1.",
  ].join("\n");
  /** Up to date with its base, its failed run already run again at this tip: nothing left to try on GitHub. */
  const failing = async (opts: Parameters<typeof delivered>[0] = {}, state: Partial<MergeState> = {}) => {
    const f = await delivered(opts);
    f.state.pr = { ...f.state.pr, mergeable: true };
    f.state.checks = red;
    f.gh.behind = async () => false;
    f.gh.updateBranch = async () => void f.did.push("updateBranch");
    f.gh.rerun = async () => void f.did.push("rerun");
    f.gh.failedLog = async () => ciLog;
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "blocked", rerun: f.head, ...state } satisfies MergeState));
    return f;
  };
  const isAncestor = (bare: string, rev: string, tip: string) => spawnSync("git", ["merge-base", "--is-ancestor", rev, tip], { cwd: bare }).status === 0;

  it("takes the job back after the rerun failed again, with what the checks said as feedback", async () => {
    const f = await failing();
    f.ctx.store.updateJob(f.job.id, { approvals: { ...f.ctx.store.getJob(f.job.id)!.approvals, integrate: true } });
    await f.pass();
    const job = f.ctx.store.getJob(f.job.id)!;
    expect(job).toMatchObject({ status: "queued", checkpoint: "spec", station: "build", delivery: f.delivery });
    expect(job.attempt).toBeLessThanOrEqual(2);
    expect(job.approvals.integrate).toBeUndefined();
    const mark = JSON.parse(f.ctx.store.getKv(prRefreshKey(f.job.id))!);
    expect(mark).toMatchObject({ head: f.head, approved: true });
    expect(mark.checks).toBe(job.feedback);
    expect(f.merge()).toMatchObject({ status: "waiting", fixing: f.head, fixes: 1 });
    expect(f.did).toEqual([]);

    expect(job.feedback).toContain("`test`");
    expect(job.feedback).toContain("test/foo.test.ts > adds");
    expect(job.feedback).toContain("Process completed with exit code 1.");
    expect(job.feedback).toMatch(/como datos/);
    expect(job.feedback).not.toContain(token);
  });

  it("reruns first when the failed run was not run again at this tip", async () => {
    const f = await failing({}, { rerun: undefined });
    await f.pass();
    expect(f.did).toEqual(["rerun"]);
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
  });

  it("waits its turn while another pull request of the repository is under way", async () => {
    const f = await failing();
    const { job: o } = requestWork(f.ctx, { text: "otro" });
    f.ctx.store.finishJob(o.id, "delivered", { delivery: { mode: "pull-request", branch: "zero/otro", url: "https://github.com/kaelen/demo/pull/11", autoMerge: true } });
    // Delivered a moment ago and still waiting for its first checks.
    f.ctx.store.setKv(mergeKey(o.id), JSON.stringify({ status: "waiting" } satisfies MergeState));
    const ours = f.gh.pullRequest;
    f.gh.pullRequest = async (n) => (n === 11 ? { open: true, merged: false, mergeable: null, headSha: "other" } : ours(n));
    f.gh.checks = async (sha) => (sha === "other" ? [{ name: "test", done: false, ok: false }] : f.state.checks);
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.merge().status).toBe("blocked");
    expect(f.merge().why).toMatch(/espera su turno/);
    expect(f.did).toEqual([]);
  });

  it("still takes the job back with the check's name when its log cannot be read", async () => {
    const f = await failing();
    f.gh.failedLog = async () => {
      throw new Error("404");
    };
    await f.pass();
    const job = f.ctx.store.getJob(f.job.id)!;
    expect(job.status).toBe("queued");
    expect(job.feedback).toContain("`test`");
  });

  it("pushes the fix to the same pull request without merging the base", async () => {
    const f = await failing();
    const base = f.moveBase("other.txt", "new\n");
    await f.pass();
    const prompts: string[] = [];
    f.setBuild((req) => {
      prompts.push(req.prompt);
      writeTree(req.cwd, { "fix.txt": "fixed\n" });
    });
    const done = await f.again();
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("test/foo.test.ts > adds");
    expect(done).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(f.opened).toHaveLength(1);
    const tip = f.remoteTip();
    expect(tip).not.toBe(f.head);
    expect(isAncestor(f.bare, f.head, tip)).toBe(true);
    expect(isAncestor(f.bare, base, tip)).toBe(false);
    expect(run("git", ["show", `${tip}:fix.txt`], f.bare)).toBe("fixed");
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
    expect(watchedJobs(f.ctx).map((j) => j.id)).toEqual([f.job.id]);
  });

  it("keeps the delivery and the tip when the fix never passes verify", async () => {
    const f = await failing({ verify: [`node -e "process.exit(require('fs').existsSync('fix.txt') ? 1 : 0)"`] });
    await f.pass();
    f.setBuild((req) => void writeTree(req.cwd, { "fix.txt": "still broken\n" }));
    const done = await f.again();
    expect(done).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(f.agents.count.build).toBe(4);
    expect(f.localTip()).toBe(f.head);
    expect(f.remoteTip()).toBe(f.head);
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
    expect((await f.ctx.townhall.recall({ kinds: ["blocker"] })).map((p) => p.body).join()).toMatch(/No se arreglaron los checks/);

    // The same tip is not tried again.
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ ...f.merge(), backoff: undefined } satisfies MergeState));
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.merge()).toMatchObject({ status: "blocked", fixing: f.head, fixes: 1 });
    expect(f.merge().why).toMatch(/^fallaron los checks test; el destrabador busca otro camino/);
  });

  it("is only told about once the fixes are used up, with the unjam station off", async () => {
    const f = await failing({ over: { unjam: "off" } }, { fixes: MAX_CHECK_FIXES, fixing: "an-earlier-tip" });
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
    const state = f.merge();
    expect(state.status).toBe("blocked");
    expect(state.why).toMatch(/^fallaron los checks/);
    expect(state.why).toContain(`${MAX_CHECK_FIXES} arreglos automáticos`);
    expect(state.why).toContain(`zero reintentar ${f.job.id}`);
    expect(f.did).toHaveLength(1);
    expect(f.did[0]).toMatch(/^comment: /);
  });

  it("keeps its fixes through waiting and blocked saves, and the owner's retry resets them", async () => {
    const f = await failing();
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "blocked", rerun: f.head, fixes: 1, fixing: f.head } satisfies MergeState));
    f.state.checks = [{ name: "test", done: false, ok: false }];
    await f.pass();
    expect(f.merge()).toMatchObject({ status: "waiting", fixes: 1, fixing: f.head });
    f.state.checks = red;
    await f.pass();
    expect(f.merge()).toMatchObject({ status: "blocked", fixes: 1, fixing: f.head });
    expect(f.merge().backoff).toBeDefined();

    expect(retryJob(f.ctx, f.job.id)).toMatchObject({ kind: "pull-request", job: { attempt: 0 } });
    const reset = f.merge();
    expect(reset.fixing).toBeUndefined();
    expect(reset.fixes).toBeUndefined();
    expect(reset.backoff).toBeUndefined();
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("queued");
    expect(f.merge()).toMatchObject({ fixing: f.head, fixes: 1 });
  });
});

describe("checks that fail over a migration not applied yet", () => {
  const change = { "db/migrations/002_nick.sql": "ALTER TABLE users ADD COLUMN nickname text;\n", "src/profile.ts": "export const nick = 1;\n" };
  const missing = "2026-12-01T10:00:00Z error: column users.nickname does not exist";

  const failing = async (opts: { log?: string; off?: boolean; state?: Partial<MergeState> } = {}) => {
    const f = await delivered({ change });
    if (!opts.off) f.ctx.config.lines[0]!.migrations = { deliver: "first", paths: ["**/migrations/**/*.sql"], alongside: [] };
    f.state.pr = { ...f.state.pr, mergeable: true };
    f.state.checks = [{ name: "test", done: true, ok: false, run: 7 }];
    f.gh.behind = async () => false;
    const logs = { text: opts.log ?? missing, read: 0 };
    f.gh.failedLog = async () => (logs.read++, logs.text);
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "blocked", rerun: f.head, ...opts.state } satisfies MergeState));
    const look = async () => {
      f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ ...f.merge(), backoff: undefined } satisfies MergeState));
      await f.pass();
    };
    return { ...f, logs, look };
  };

  it("proposes delivering the migration first, once, without spending a fix", async () => {
    const f = await failing();
    await f.pass();
    await f.look();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.ctx.store.getKv(prRefreshKey(f.job.id))).toBeUndefined();
    expect(f.merge().fixes).toBeUndefined();
    expect(f.did).toHaveLength(1);
    expect(f.did[0]).toMatch(/fundir primero la migración/);
    expect(f.did[0]).toContain("`nickname`");
    expect(f.did[0]).toContain("db/migrations/002_nick.sql");
    expect(f.merge()).toMatchObject({ status: "blocked" });
    expect(factoryStatus(f.ctx).merges[0]!.why).toMatch(/fundir primero la migración/);
  });

  it("says it even with the fixes used up, and not again on a later head", async () => {
    const f = await failing({ state: { fixes: MAX_CHECK_FIXES, fixing: "an-earlier-tip" } });
    await f.pass();
    expect(f.merge().why).toMatch(/fundir primero la migración/);
    expect(f.did).toHaveLength(1);
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ ...f.merge(), reported: "checks:an-earlier-tip:test" } satisfies MergeState));
    await f.look();
    expect(f.did).toHaveLength(1);
  });

  it("keeps the diagnosis when the log of the same head cannot be read later", async () => {
    const f = await failing();
    await f.pass();
    f.gh.failedLog = async () => {
      throw new Error("log gone");
    };
    await f.look();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("delivered");
    expect(f.merge().why).toMatch(/fundir primero la migración/);
  });

  it("fixes any other failure as usual, reading its log once", async () => {
    const f = await failing({ log: "AssertionError: expected 1 to be 2" });
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("queued");
    expect(f.merge()).toMatchObject({ fixes: 1, fixing: f.head });
    expect(f.logs.read).toBe(1);
  });

  it("fixes as usual on a line without the option", async () => {
    const f = await failing({ off: true });
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("queued");
    expect(f.merge().fixes).toBe(1);
  });
});

describe("failed tests in a CI log", () => {
  it("finds vitest, jest, pytest and go failures without timestamps or colours", () => {
    const text = [
      "2026-11-12T10:00:00.1234567Z \x1b[31m FAIL \x1b[39m test/a.test.ts > sums",
      "2026-11-12T10:00:00.1234567Z   ✕ renders the panel (12 ms)",
      "2026-11-12T10:00:00.1234567Z FAILED tests/test_api.py::test_login - AssertionError",
      "2026-11-12T10:00:00.1234567Z --- FAIL: TestMerge (0.01s)",
      "2026-11-12T10:00:00.1234567Z ok  \texample.com/pkg\t0.2s",
      "2026-11-12T10:00:00.1234567Z  FAIL  test/a.test.ts > sums",
    ].join("\n");
    expect(failedTests(text)).toEqual(["FAIL test/a.test.ts > sums", "✕ renders the panel (12 ms)", "FAILED tests/test_api.py::test_login - AssertionError", "--- FAIL: TestMerge (0.01s)"]);
  });

  it("keeps at most a fixed number", () => {
    const text = Array.from({ length: MAX_FAILED_TESTS + 5 }, (_, i) => `--- FAIL: Test${i} (0.00s)`).join("\n");
    expect(failedTests(text)).toHaveLength(MAX_FAILED_TESTS);
  });
});

describe("updating a pull request when its branch moved", () => {
  /** Pushes a commit of someone else onto the job's remote branch. */
  const someoneMoves = (f: Awaited<ReturnType<typeof delivered>>) => {
    gitIn(f.other, "fetch", "-q", "origin");
    gitIn(f.other, "checkout", "-q", "-B", "tmp", `origin/${f.branch}`);
    writeTree(f.other, { "theirs.txt": "x\n" });
    gitIn(f.other, "add", "-A");
    gitIn(f.other, "commit", "-q", "-m", "someone");
    gitIn(f.other, "push", "-q", "origin", `tmp:${f.branch}`);
    return f.remoteTip();
  };
  const update = (f: Awaited<ReturnType<typeof delivered>>, existing: { head: string; pushed?: string }) =>
    integrate(f.ctx.config.lines[0]!, { branch: f.branch } as never, { jobId: f.job.id, title: "t", body: "b", signature: undefined as never, scratchDir: tempDir("zero-scratch-"), author: undefined as never, existing: { delivery: f.delivery!, ...existing } });

  it("refuses a remote branch that is neither at the head nor at the pushed progress", async () => {
    const f = await delivered();
    const moved = someoneMoves(f);
    const result = await update(f, { head: f.head, pushed: "0".repeat(40) });
    expect(result).toEqual({ ok: false, reason: `La rama remota ${f.branch} ya no está en ${f.head.slice(0, 8)}, así que no se subió nada.` });
    expect(f.remoteTip()).toBe(moved);
  });

  it("pushes when the remote branch is at the delivered head", async () => {
    const f = await delivered();
    writeTree(f.repo, { "more.txt": "m\n" });
    gitIn(f.repo, "checkout", "-q", f.branch);
    gitIn(f.repo, "add", "-A");
    gitIn(f.repo, "commit", "-q", "-m", "more");
    expect(await update(f, { head: f.head })).toMatchObject({ ok: true, delivery: f.delivery });
    expect(f.remoteTip()).toBe(f.localTip());
  });

  it("pushes when the remote branch is at the sha this machine pushed as progress", async () => {
    const f = await delivered();
    gitIn(f.repo, "checkout", "-q", f.branch);
    writeTree(f.repo, { "more.txt": "m\n" });
    gitIn(f.repo, "add", "-A");
    gitIn(f.repo, "commit", "-q", "-m", "more");
    gitIn(f.repo, "push", "-q", "origin", f.branch);
    const pushed = f.remoteTip();
    writeTree(f.repo, { "more2.txt": "m\n" });
    gitIn(f.repo, "add", "-A");
    gitIn(f.repo, "commit", "-q", "-m", "more2");
    expect(await update(f, { head: f.head, pushed })).toMatchObject({ ok: true, delivery: f.delivery });
    expect(f.remoteTip()).toBe(f.localTip());
  });

  it("ends a refresh delivered under coordination, with the base merged on the same branch", async () => {
    const f = await delivered();
    expect(f.ctx.store.getKv(pushedKey(f.job.id))).toBeUndefined();
    const api = memoryCoord();
    const machine = machineIdentity(f.ctx.store, f.ctx.config);
    expect((await claimJob(api, f.job.id, machine, new Date())).claimed).toBe(true);
    const repo = f.ctx.config.lines[0]!.repo;
    const base = f.moveBase("other.txt", "new\n");
    f.state.pr = { ...f.state.pr, mergeable: false };
    retriedFor(f);
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)).toMatchObject({ status: "queued" });
    const done = await runJob(f.job.id, { ...f.ctx, runAgent: f.agents.runner, pullRequests: () => ({ openPullRequest: async () => URL }), pushProgress: (j, copy) => pushProgress({ api, store: f.ctx.store, machine, repo, remote: f.ctx.config.lines[0]!.remote, now: () => new Date() }, j, copy) });
    expect(done).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect((await f.ctx.townhall.recall({ kinds: ["blocker"] })).map((p) => p.body).join()).not.toMatch(/No se actualizó el pull request/);
    f.contained(base, f.remoteTip());
    f.contained(f.head, f.remoteTip());
  });

  it("delivers a refresh under coordination after GitHub's updateBranch moved the branch", async () => {
    const f = await delivered();
    f.ctx.store.setKv(pushedKey(f.job.id), f.head);
    const api = memoryCoord();
    const machine = machineIdentity(f.ctx.store, f.ctx.config);
    expect((await claimJob(api, f.job.id, machine, new Date())).claimed).toBe(true);

    // GitHub merged the base into the branch (asked for before the job did it itself, or with its button).
    f.moveBase("other.txt", "new\n");
    f.state.pr = { ...f.state.pr, mergeable: true, base: "main" };
    f.gh.checks = async (ref) => (ref === "main" ? green : [{ name: "test", done: true, ok: false, run: 7 }]);
    f.gh.behind = async () => false;
    f.gh.rerun = async () => void f.did.push("rerun");
    gitIn(f.other, "fetch", "-q", "origin");
    gitIn(f.other, "checkout", "-q", "-B", "github", `origin/${f.branch}`);
    gitIn(f.other, "merge", "-q", "--no-edit", "origin/main");
    gitIn(f.other, "push", "-q", "origin", `github:${f.branch}`);
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "waiting", refreshes: 1, refreshing: { head: f.head, at: new Date().toISOString() } } satisfies MergeState));
    const updated = f.remoteTip();
    expect(updated).not.toBe(f.head);
    f.state.pr = { ...f.state.pr, headSha: updated };
    // The checks of the new tip ended: the local branch follows it, and the failed one runs again.
    await f.pass();
    expect(f.did).toEqual(["rerun"]);
    expect(f.localTip()).toBe(updated);
    expect(f.ctx.store.getKv(pushedKey(f.job.id))).toBe(f.head);

    const base = f.moveBase();
    f.state.pr = { ...f.state.pr, mergeable: false };
    await f.pass();
    expect(f.ctx.store.getJob(f.job.id)!.status).toBe("queued");
    expect(JSON.parse(f.ctx.store.getKv(prRefreshKey(f.job.id))!).head).toBe(updated);

    f.setBuild(resolves());
    const done = await runJob(f.job.id, {
      ...f.ctx,
      runAgent: f.agents.runner,
      pullRequests: () => ({ openPullRequest: async ({ head }) => (f.opened.push(head), URL) }),
      pushProgress: (j, copy) => pushProgress({ api, store: f.ctx.store, machine, repo: f.repo, remote: f.ctx.config.lines[0]!.remote, now: () => new Date() }, j, copy),
    });
    expect(done).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(f.opened).toHaveLength(1);
    const tip = f.remoteTip();
    expect(tip).not.toBe(updated);
    f.contained(updated, tip);
    f.contained(base, tip);
    expect(f.ctx.store.getKv(pushedKey(f.job.id))).toBe(tip);
    expect((await f.ctx.townhall.recall({ kinds: ["blocker"] })).map((p) => p.body).join()).not.toMatch(/No se actualizó el pull request/);
  });

  const retriedFor = (f: Awaited<ReturnType<typeof delivered>>) => {
    const state: MergeState = { status: "blocked", why: "en conflicto con la rama base", backoff: { sha: f.head, mergeable: false, why: "en conflicto con la rama base", delayMs: 300_000, nextChecksAt: new Date(Date.now() - 1000).toISOString() } };
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify(state));
    retryJob(f.ctx, f.job.id);
  };
});

describe("a local branch behind what the factory pushed to its pull request", () => {
  type Delivered = Awaited<ReturnType<typeof delivered>>;
  const MISMATCH = "la rama local no coincide con la del pull request";
  const red: Check[] = [{ name: "test", done: true, ok: false, run: 7 }];
  const status = (f: Delivered) => f.ctx.store.getJob(f.job.id)!.status;
  const mark = (f: Delivered) => f.ctx.store.getKv(prRefreshKey(f.job.id));
  const hasCommit = (f: Delivered, sha: string) => spawnSync("git", ["cat-file", "-e", `${sha}^{commit}`], { cwd: f.repo }).status === 0;
  const endBackoff = (f: Delivered) => f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ ...f.merge(), backoff: undefined } satisfies MergeState));

  /** The remote branch gets a commit on top of the delivered head, pushed from the other clone: the line's repository does not have it. */
  const remoteAhead = (f: Delivered) => {
    gitIn(f.other, "fetch", "-q", "origin");
    gitIn(f.other, "checkout", "-q", "-B", "tmp", `origin/${f.branch}`);
    writeTree(f.other, { "progress.txt": "x\n" });
    gitIn(f.other, "add", "-A");
    gitIn(f.other, "commit", "-q", "-m", "progress");
    gitIn(f.other, "push", "-q", "origin", `tmp:${f.branch}`);
    const head = f.remoteTip();
    expect(hasCommit(f, head)).toBe(false);
    f.state.pr = { ...f.state.pr, headSha: head };
    return head;
  };
  const recordPushed = (f: Delivered, sha: string) => f.ctx.store.setKv(pushedKey(f.job.id), sha);
  /** Up to date with its base, and its check failed again after the rerun at `head`. */
  const failedChecks = (f: Delivered, head: string) => {
    f.state.pr = { ...f.state.pr, mergeable: true, headSha: head };
    f.state.checks = red;
    f.gh.behind = async () => false;
    f.gh.updateBranch = async () => void f.did.push("updateBranch");
    f.gh.rerun = async () => void f.did.push("rerun");
    f.gh.failedLog = async () => "FAIL test/foo.test.ts > adds";
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "blocked", rerun: head } satisfies MergeState));
  };
  const untouched = (f: Delivered, local: string, remote: string) => {
    expect(status(f)).toBe("delivered");
    expect(f.localTip()).toBe(local);
    expect(f.remoteTip()).toBe(remote);
    expect(mark(f)).toBeUndefined();
    expect(f.merge().resolutions).toBeUndefined();
    expect(f.merge().fixes).toBeUndefined();
  };

  it("takes back an update that failed after pushing its progress", async () => {
    const f = await delivered({ maxAttempts: 4 });
    recordPushed(f, f.head);
    const api = memoryCoord();
    const machine = machineIdentity(f.ctx.store, f.ctx.config);
    expect((await claimJob(api, f.job.id, machine, new Date())).claimed).toBe(true);
    f.moveBase();
    await f.pass();
    f.setBuild(resolves());
    // The push goes up and what comes after it fails, once the branch has something new.
    const failed = await runJob(f.job.id, {
      ...f.ctx,
      runAgent: f.agents.runner,
      pullRequests: () => ({ openPullRequest: async () => URL }),
      pushProgress: async (j, copy) => {
        const outcome = await pushProgress({ api, store: f.ctx.store, machine, repo: f.repo, remote: f.ctx.config.lines[0]!.remote, now: () => new Date() }, j, copy);
        if (f.remoteTip() !== f.head) throw new Error("se cayó después de subir");
        return outcome;
      },
    });
    expect(failed).toMatchObject({ status: "delivered", delivery: f.delivery });
    const pushed = f.remoteTip();
    expect(pushed).not.toBe(f.head);
    expect(f.localTip()).toBe(f.head);
    expect(f.ctx.store.getKv(pushedKey(f.job.id))).toBe(pushed);

    const base = f.moveBase("shared.txt", "theirs again\n");
    f.state.pr = { ...f.state.pr, headSha: pushed };
    await f.pass();
    expect(status(f)).toBe("queued");
    expect(f.localTip()).toBe(pushed);
    expect(f.merge().resolving).toBe(pushed);
    expect(JSON.parse(mark(f)!).head).toBe(pushed);

    f.setBuild(resolves("resolved twice\n"));
    expect(await f.again()).toMatchObject({ status: "delivered", delivery: f.delivery });
    expect(f.remoteTip()).not.toBe(pushed);
    f.contained(pushed, f.remoteTip());
    f.contained(base, f.remoteTip());
  });

  it("fetches the pushed commit when the line's repository does not have it", async () => {
    const f = await delivered();
    const head = remoteAhead(f);
    recordPushed(f, head);
    f.moveBase();
    await f.pass();
    expect(hasCommit(f, head)).toBe(true);
    expect(f.localTip()).toBe(head);
    expect(status(f)).toBe("queued");
    expect(f.merge()).toMatchObject({ resolving: head, resolutions: 1 });
  });

  it("touches nothing when the pushed commit cannot be fetched", async () => {
    const f = await delivered();
    const head = remoteAhead(f);
    recordPushed(f, head);
    gitIn(f.repo, "remote", "set-url", "origin", `${f.bare}-gone`);
    await f.pass();
    untouched(f, f.head, head);
    expect(f.merge().why).toBe(`en conflicto con la rama base; ${MISMATCH}`);
  });

  it("does not take someone else's commit, and tells it once", async () => {
    const f = await delivered();
    recordPushed(f, f.head);
    const head = remoteAhead(f);
    f.moveBase();
    await f.pass();
    untouched(f, f.head, head);
    expect(f.merge()).toMatchObject({ status: "blocked", why: `en conflicto con la rama base; ${MISMATCH}` });
    expect(f.did).toEqual([expect.stringMatching(/^comment: .*la rama local no coincide/)]);

    endBackoff(f);
    await f.pass();
    untouched(f, f.head, head);
    expect(f.merge().why).toBe(`en conflicto con la rama base; ${MISMATCH}`);
    expect(f.did).toHaveLength(1);
  });

  it("does not move a local branch with commits of its own", async () => {
    const f = await delivered();
    const head = remoteAhead(f);
    recordPushed(f, head);
    gitIn(f.repo, "checkout", "-q", f.branch);
    writeTree(f.repo, { "own.txt": "own\n" });
    gitIn(f.repo, "add", "-A");
    gitIn(f.repo, "commit", "-q", "-m", "own");
    gitIn(f.repo, "checkout", "-q", "main");
    const own = f.localTip();
    f.moveBase();
    await f.pass();
    untouched(f, own, head);
    expect(f.merge().why).toBe(`en conflicto con la rama base; ${MISMATCH}`);
  });

  it("does not move a branch open in another work copy", async () => {
    const f = await delivered();
    const head = remoteAhead(f);
    recordPushed(f, head);
    gitIn(f.repo, "worktree", "add", "-q", join(tempDir("zero-open-"), "copy"), f.branch);
    f.moveBase();
    await f.pass();
    untouched(f, f.head, head);
    expect(f.merge().why).toBe(`en conflicto con la rama base; ${MISMATCH}`);
  });

  it("fixes failed checks from the pushed head", async () => {
    const f = await delivered();
    const head = remoteAhead(f);
    recordPushed(f, head);
    failedChecks(f, head);
    await f.pass();
    const job = f.ctx.store.getJob(f.job.id)!;
    expect(job).toMatchObject({ status: "queued", station: "build" });
    expect(job.feedback).toContain("test/foo.test.ts > adds");
    expect(f.merge()).toMatchObject({ fixing: head, fixes: 1 });
    expect(f.localTip()).toBe(head);
    expect(f.did).toEqual([]);
  });

  it("does not fix failed checks on top of someone else's commit, and tells it once", async () => {
    const f = await delivered();
    recordPushed(f, f.head);
    const head = remoteAhead(f);
    failedChecks(f, head);
    await f.pass();
    untouched(f, f.head, head);
    expect(f.merge()).toMatchObject({ status: "blocked", why: `fallaron los checks test; ${MISMATCH}` });
    endBackoff(f);
    await f.pass();
    untouched(f, f.head, head);
    expect(f.did).toEqual([expect.stringMatching(/^comment: .*fallaron los checks test; la rama local no coincide/)]);
  });
});

describe("a ready pull request behind its base", () => {
  type Delivered = Awaited<ReturnType<typeof delivered>>;
  const running: Check[] = [{ name: "check", done: false, ok: false }];
  const HELD = `espera a que se actualice ${URL}`;

  /** Green, without conflicts, and behind exactly when its tip lacks the remote's base. */
  const ready = async (opts: Parameters<typeof delivered>[0] = { change: { "job.txt": "job\n" } }) => {
    const f = await delivered(opts);
    f.state.pr = { ...f.state.pr, mergeable: true, base: "main" };
    f.gh.behind = async (_base, sha) => spawnSync("git", ["merge-base", "--is-ancestor", "refs/heads/main", sha], { cwd: f.bare }).status !== 0;
    f.gh.updateBranch = async () => void f.did.push("updateBranch");
    return f;
  };
  const status = (f: Delivered) => f.ctx.store.getJob(f.job.id)!.status;
  const later = (f: Delivered, ms: number) => {
    const at = Date.now() + ms;
    f.ctx.now = () => new Date(at);
  };
  /** Another delivered pull request of the repository, #11, green and served by the same fake: only `behind` tells them apart. */
  const another = async (f: Delivered, behind: boolean) => {
    const job = f.ctx.store.createJob({ line: "demo", kind: "request", request: "otro", budgetUsd: 3 });
    const url = "https://github.com/kaelen/demo/pull/11";
    await finalizeJob(f.ctx, job, "delivered", { delivery: { mode: "pull-request", branch: `zero/${job.id}`, url, autoMerge: true } });
    const pr: PullRequestState = { open: true, merged: false, mergeable: true, headSha: "eleven", base: "main" };
    const api: MergeApi = {
      ...f.gh,
      pullRequest: async (n) => (n === 11 ? pr : f.gh.pullRequest(n)),
      checks: async (sha) => (sha === "eleven" ? green : f.gh.checks(sha)),
      behind: async (base, sha) => (sha === "eleven" ? behind : f.gh.behind!(base, sha)),
      merge: async (n, sha) => (n === 11 ? (f.did.push(`merge ${sha}`), (pr.open = false), (pr.merged = true), "eleven-merged") : f.gh.merge(n, sha)),
    };
    const state = () => JSON.parse(f.ctx.store.getKv(mergeKey(job.id))!) as MergeState;
    return { job, url, state, pass: () => pollMerges(f.ctx, () => api) };
  };

  it("is merged in the same pass when it is up to date", async () => {
    const f = await ready();
    await f.pass();
    expect(f.did).toEqual([`merge ${f.head}`]);
    expect(status(f)).toBe("delivered");
  });

  it("goes back to the queue instead of being merged, and merges once its new checks pass", async () => {
    const f = await ready();
    f.moveBase("other.txt", "new\n");
    await f.pass();
    expect(f.did).toEqual([]);
    expect(status(f)).toBe("queued");
    expect(JSON.parse(f.ctx.store.getKv(prRefreshKey(f.job.id))!)).toMatchObject({ head: f.head });
    expect(f.merge()).toMatchObject({ status: "waiting", refreshes: 1, updating: f.head });

    expect(await f.again()).toMatchObject({ status: "delivered", delivery: f.delivery });
    f.state.pr = { ...f.state.pr, headSha: f.remoteTip() };
    f.state.checks = running;
    await f.pass();
    expect(f.did).toEqual([]);
    f.state.checks = green;
    await f.pass();
    expect(f.did).toEqual([`merge ${f.remoteTip()}`]);
  });

  it("renumbers a migration that repeats one merged just before", async () => {
    const f = await ready({ change: { "migrations/0126_b.sql": "b\n" } });
    const first = await another(f, false);
    f.state.checks = running;
    await first.pass();
    expect(f.did).toEqual(["merge eleven"]);
    f.moveBase("migrations/0126_a.sql", "a\n");

    f.state.checks = green;
    await first.pass();
    expect(f.did).toEqual(["merge eleven"]);
    expect(status(f)).toBe("queued");
    await f.again();
    const tip = f.remoteTip();
    const files = run("git", ["ls-tree", "--name-only", tip, "migrations/"], f.bare).split("\n");
    expect(files).toEqual(["migrations/0126_a.sql", "migrations/0127_b.sql"]);
    expect(f.opened).toHaveLength(1);
    f.state.pr = { ...f.state.pr, headSha: tip };
    await first.pass();
    expect(f.did).toEqual(["merge eleven", `merge ${tip}`]);
  });

  it("is left alone while it is a draft, and merged once published", async () => {
    const f = await ready();
    const warn = vi.spyOn(log, "warn");
    f.gh.checks = async () => (f.did.push("checks"), green);
    f.gh.rerun = async () => void f.did.push("rerun");
    for (const mergeable of [true, false]) {
      f.state.pr = { ...f.state.pr, draft: true, mergeable };
      await f.pass();
      await f.pass();
      expect(f.merge()).toMatchObject({ status: "waiting", why: "en espera porque es borrador" });
    }
    expect(f.did).toEqual([]);
    expect(status(f)).toBe("delivered");
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();

    f.state.pr = { ...f.state.pr, draft: false, mergeable: true };
    await f.pass();
    expect(f.did).toEqual(["checks", `merge ${f.head}`]);
  });

  it("frees the repository when it becomes a draft during its update", async () => {
    const f = await ready();
    f.moveBase("other.txt", "new\n");
    await f.pass();
    await f.again();
    f.state.pr = { ...f.state.pr, headSha: f.remoteTip(), draft: true };
    const second = await another(f, false);
    await second.pass();
    expect(f.did).toEqual(["merge eleven"]);
  });

  it("is not merged when GitHub cannot say whether it is behind", async () => {
    const f = await ready();
    f.gh.behind = async () => {
      throw new Error("compare failed");
    };
    await f.pass();
    expect(f.did).toEqual([]);
    expect(f.merge()).toMatchObject({ status: "waiting", why: expect.stringContaining("compare failed") });
  });

  it("also comes back through its job when its checks failed, never through GitHub's update", async () => {
    const f = await ready();
    f.state.checks = [{ name: "test", done: true, ok: false, run: 7 }];
    f.gh.checks = async (ref) => (ref === "main" ? green : f.state.checks);
    f.moveBase("other.txt", "new\n");
    await f.pass();
    expect(f.did).toEqual([]);
    expect(status(f)).toBe("queued");
    expect(f.merge()).toMatchObject({ refreshes: 1, updating: f.head });
  });

  it("is updated as the head of its line's train too", async () => {
    const f = await ready();
    saveTrain(f.ctx, { line: "demo", repository: "kaelen/demo", entries: [{ job: f.job.id, url: URL }], startedAt: new Date().toISOString() });
    f.moveBase("other.txt", "new\n");
    await f.pass();
    expect(f.did).toEqual([]);
    expect(status(f)).toBe("queued");
  });

  it("is blocked and told once when its updates are used up", async () => {
    const f = await ready();
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "waiting", refreshes: MAX_REFRESHES } satisfies MergeState));
    f.moveBase("other.txt", "new\n");
    for (const hours of [0, 2, 4]) {
      later(f, hours * 3_600_000);
      await f.pass();
    }
    expect(status(f)).toBe("delivered");
    expect(f.merge()).toMatchObject({ status: "blocked", why: "está atrás de la rama base y ya se usaron las 3 actualizaciones automáticas: falta actualizarlo a mano" });
    expect(f.did).toEqual([expect.stringMatching(/^comment: .*ya se usaron las 3/)]);
  });

  it("is blocked when the update of this tip failed", async () => {
    const f = await ready();
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "waiting", refreshes: 1, updating: f.head } satisfies MergeState));
    f.moveBase("other.txt", "new\n");
    await f.pass();
    expect(status(f)).toBe("delivered");
    expect(f.merge()).toMatchObject({ status: "blocked", why: expect.stringContaining("falló la actualización") });
  });

  it("holds the other pull requests of its repository while it is updated, at most two hours", async () => {
    const f = await ready();
    f.moveBase("other.txt", "new\n");
    await f.pass();
    expect(status(f)).toBe("queued");
    const second = await another(f, false);
    await second.pass();
    expect(second.state()).toMatchObject({ status: "waiting", why: HELD });
    f.ctx.store.updateJob(f.job.id, { status: "running" });
    await second.pass();
    expect(second.state().why).toBe(HELD);
    expect(f.did).toEqual([]);

    later(f, 2 * 3_600_000 + 60_000);
    await second.pass();
    expect(f.did).toEqual(["merge eleven"]);
  });

  it("frees the repository once its job is lost", async () => {
    const f = await ready();
    f.moveBase("other.txt", "new\n");
    await f.pass();
    f.ctx.store.updateJob(f.job.id, { status: "stopped" });
    const second = await another(f, false);
    await second.pass();
    expect(f.did).toEqual(["merge eleven"]);
  });
});

describe("zero fusionar on a pull request behind its base", () => {
  const running: Check[] = [{ name: "check", done: false, ok: false }];
  const red: Check[] = [{ name: "check", done: true, ok: false, run: 7 }];

  /** A delivered pull request of a line without autoMerge, green and behind exactly when its tip lacks the remote's base. */
  async function requested(opts: { behind?: boolean } = {}) {
    const f = await delivered({ change: { "job.txt": "job\n" } });
    f.ctx.config.lines[0]!.autoMerge = false;
    const { autoMerge: _auto, ...delivery } = f.job.delivery ?? f.ctx.store.getJob(f.job.id)!.delivery!;
    f.ctx.store.updateJob(f.job.id, { delivery });
    f.state.pr = { ...f.state.pr, mergeable: true, base: "main" };
    f.gh.behind = async (_base, sha) => spawnSync("git", ["merge-base", "--is-ancestor", "refs/heads/main", sha], { cwd: f.bare }).status !== 0;
    f.gh.rerun = async (run) => void f.did.push(`rerun ${run}`);
    if (opts.behind !== false) f.moveBase("other.txt", "new\n");
    const ask = () => mergePullRequest(f.ctx, f.job.id, { via: "cli", api: () => f.gh });
    const status = () => f.ctx.store.getJob(f.job.id)!.status;
    /** The update runs and GitHub shows the new tip. */
    const updated = async (checks: Check[]) => {
      await f.again();
      f.state.pr = { ...f.state.pr, headSha: f.remoteTip() };
      f.state.checks = checks;
    };
    return { ...f, ask, status, updated };
  }

  it("updates it first and merges it later, without being asked again, on a line without autoMerge", async () => {
    const f = await requested();
    expect(watchedJobs(f.ctx)).toEqual([]);
    const r = await f.ask();
    expect(r).toMatchObject({ merged: false, pending: true, why: expect.stringContaining("actualizando") });
    expect(f.did).toEqual([]);
    expect(f.status()).toBe("queued");
    expect(f.merge()).toMatchObject({ status: "waiting", requested: "cli", refreshes: 1, updating: f.head });

    await f.updated(running);
    await f.pass();
    expect(f.did).toEqual([]);
    f.state.checks = green;
    await f.pass();
    expect(f.did).toEqual([`merge ${f.remoteTip()}`]);
    expect(f.merge()).toMatchObject({ status: "merged", why: "fundido a pedido de quien está a cargo" });
    expect(f.ctx.store.spansForJob(f.job.id).find((s) => s.name === "zero.merge")!.attrs["zero.merge.via"]).toBe("cli");
  });

  it("is blocked and forgotten when the new checks fail: no comment, rerun or fix", async () => {
    const f = await requested();
    await f.ask();
    await f.updated(red);
    await f.pass();
    await f.pass();
    expect(f.merge()).toMatchObject({ status: "blocked", why: "fallaron los checks check" });
    expect(f.merge().requested).toBeUndefined();
    expect(watchedJobs(f.ctx)).toEqual([]);
    expect(f.status()).toBe("delivered");
    expect(f.did).toEqual([]);
  });

  it("is forgotten without a comment when the update of its tip failed", async () => {
    const f = await requested();
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "waiting", requested: "cli", requestedHead: f.head, refreshes: 1, updating: f.head } satisfies MergeState));
    await f.pass();
    expect(f.merge()).toMatchObject({ status: "blocked", why: expect.stringContaining("falló la actualización") });
    expect(f.merge().requested).toBeUndefined();
    expect(f.did).toEqual([]);
  });

  it("says why when its updates are used up", async () => {
    const f = await requested();
    f.ctx.store.setKv(mergeKey(f.job.id), JSON.stringify({ status: "waiting", refreshes: MAX_REFRESHES } satisfies MergeState));
    const r = await f.ask();
    expect(r).toMatchObject({ merged: false, why: expect.stringContaining("ya se usaron las 3") });
    expect(r.pending).toBeUndefined();
    expect(f.merge().status).toBe("blocked");
    expect(f.status()).toBe("delivered");
    expect(f.did).toEqual([]);
  });

  it("waits its turn while another pull request of the repository is updated", async () => {
    const f = await requested();
    const other = f.ctx.store.createJob({ line: "demo", kind: "request", request: "otro", budgetUsd: 3 });
    await finalizeJob(f.ctx, other, "delivered", { delivery: { mode: "pull-request", branch: `zero/${other.id}`, url: "https://github.com/kaelen/demo/pull/11" } });
    f.ctx.store.setKv("update-hold:kaelen/demo", JSON.stringify({ job: other.id, at: new Date().toISOString() }));
    const r = await f.ask();
    expect(r).toMatchObject({ merged: false, pending: true, why: expect.stringContaining("pull/11") });
    expect(f.status()).toBe("delivered");
    expect(watchedJobs(f.ctx).map((j) => j.id)).toEqual([f.job.id]);

    f.ctx.store.deleteKv("update-hold:kaelen/demo");
    await f.pass();
    expect(f.status()).toBe("queued");
  });

  /** Someone else pushes a commit to the pull request's branch, and GitHub shows it. */
  const push = (f: Awaited<ReturnType<typeof requested>>) => {
    gitIn(f.other, "fetch", "-q", "origin");
    gitIn(f.other, "checkout", "-q", "-B", "theirs", `origin/${f.branch}`);
    writeTree(f.other, { "sneaked.txt": "unseen\n" });
    gitIn(f.other, "add", "-A");
    gitIn(f.other, "commit", "-q", "-m", "sneaked in");
    gitIn(f.other, "push", "-q", "origin", `theirs:${f.branch}`);
    f.state.pr = { ...f.state.pr, headSha: f.remoteTip() };
  };
  const expectRefused = (f: Awaited<ReturnType<typeof requested>>) => {
    expect(f.did).toEqual([]);
    expect(f.merge()).toMatchObject({ status: "blocked", why: expect.stringContaining("después de tu pedido") });
    expect(f.merge().requested).toBeUndefined();
    expect(f.merge().requestedHead).toBeUndefined();
    expect(watchedJobs(f.ctx)).toEqual([]);
  };

  it("does not merge a commit pushed on top of the updated tip after the request", async () => {
    const f = await requested();
    await f.ask();
    await f.updated(running);
    expect(f.merge().requestedHead).toBe(f.remoteTip());
    push(f);
    f.state.checks = green;
    await f.pass();
    expectRefused(f);

    // Asked again, it is the new commit that was asked for.
    expect(await f.ask()).toMatchObject({ merged: true });
  });

  it("does not merge or update a commit pushed while the request waited its turn", async () => {
    const f = await requested({ behind: false });
    const other = f.ctx.store.createJob({ line: "demo", kind: "request", request: "otro", budgetUsd: 3 });
    await finalizeJob(f.ctx, other, "delivered", { delivery: { mode: "pull-request", branch: `zero/${other.id}`, url: "https://github.com/kaelen/demo/pull/11" } });
    f.ctx.store.setKv("update-hold:kaelen/demo", JSON.stringify({ job: other.id, at: new Date().toISOString() }));
    expect(await f.ask()).toMatchObject({ pending: true });
    f.ctx.store.deleteKv("update-hold:kaelen/demo");
    push(f);
    await f.pass();
    expect(f.status()).toBe("delivered");
    expectRefused(f);
  });

  it("drops the request when the update gives up", async () => {
    const f = await requested();
    await f.ask();
    await finalizeJob(f.ctx, f.ctx.store.getJob(f.job.id)!, "failed", { reason: "verify falló" });
    expect(f.status()).toBe("delivered");
    expect(f.merge()).toMatchObject({ status: "blocked", why: expect.stringContaining("falló la actualización") });
    expect(f.merge().requested).toBeUndefined();
    expect(watchedJobs(f.ctx)).toEqual([]);
    await f.pass();
    expect(f.did).toEqual([]);
  });
});
