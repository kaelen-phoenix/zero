import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestWork, SHUTDOWN_KEY } from "../src/app.js";
import { PROBE_KEY } from "../src/coord/pass.js";
import { pushProgress, pushedKey, type ProgressRecord } from "../src/coord/progress.js";
import { claimJob, claimRef, memoryCoord, progressRef, readClaimOf } from "../src/coord/protocol.js";
import { runDaemon } from "../src/daemon.js";
import { daemonLockHeld } from "../src/daemon-lock.js";
import { LOST_TO_ANOTHER, prRefreshKey } from "../src/line/finish.js";
import { runJob } from "../src/line/runner.js";
import { log } from "../src/log.js";
import { machineIdentity } from "../src/machine.js";
import { tryGit } from "../src/shell.js";
import { workCopyAt } from "../src/workspace.js";
import { cleanup, fakeAgents, gitIn, gitRepo, run, tempDir, testFactory, validSpec, writeTree } from "./helpers.js";

afterEach(() => {
  vi.restoreAllMocks();
  return cleanup();
});

const DISTRIBUTED = { repository: "me/zero-coord", machine: "pc-vieja" };
const passes = `node -e "process.exit(0)"`;

interface Remotes {
  /** The line's configured remote; without it the line configures none and its repository has `origin`. */
  name?: string;
  /** With another name, also an `origin` that is another repository. */
  foreignOrigin?: boolean;
}

/** A bare repository added to `repo` as the remote `name`, with its base already there. */
function bareRemote(repo: string, name: string) {
  const remote = tempDir("zero-remote-");
  run("git", ["init", "-q", "--bare", "-b", "main"], remote);
  gitIn(repo, "remote", "add", name, remote);
  gitIn(repo, "push", "-q", name, "main");
  return remote;
}

/** A line whose repository has a bare remote, `origin` unless named otherwise. */
function factory({ name, foreignOrigin }: Remotes = {}) {
  const repo = gitRepo();
  const remote = bareRemote(repo, name ?? "origin");
  const origin = foreignOrigin ? bareRemote(repo, "origin") : undefined;
  const ctx = testFactory({ level: "L2", isolation: "worktree", distributed: DISTRIBUTED, lines: [{ name: "demo", repo, verify: [passes], ...(name && { remote: name }) }] });
  ctx.store.setKv(PROBE_KEY, JSON.stringify({ repository: DISTRIBUTED.repository, at: new Date().toISOString(), ok: true }));
  return { ctx, repo, remote, origin };
}

const remoteTip = (remote: string, branch: string) => tryGit(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], remote);
const refsOf = (remote: string) => run("git", ["for-each-ref", "--format=%(refname) %(objectname)"], remote);
const progressOf = (api: ReturnType<typeof memoryCoord>, job: string) => {
  const ref = api.refs.get(progressRef(job));
  return ref && (JSON.parse(ref.data) as ProgressRecord);
};
const pushes = (api: ReturnType<typeof memoryCoord>) => api.calls.filter((c) => c.includes("progress/"));

/** A runner with this machine's claim taken and the daemon's push dep, as the daemon builds it. */
async function claimed(ctx: ReturnType<typeof factory>["ctx"], api: ReturnType<typeof memoryCoord>, jobId: string) {
  const machine = machineIdentity(ctx.store, ctx.config);
  expect((await claimJob(api, jobId, machine, new Date())).claimed).toBe(true);
  const line = ctx.config.lines[0]!;
  return { machine, pushProgress: (j: Parameters<typeof pushProgress>[1], copy: Parameters<typeof pushProgress>[2]) => pushProgress({ api, store: ctx.store, machine, repo: line.repo, remote: line.remote, now: () => new Date() }, j, copy) };
}

const branchOf = (id: string) => `zero/${id}`;

describe("pushing the job's progress at each checkpoint", () => {
  it("pushes the branch and writes progress after the spec", async () => {
    const { ctx, repo, remote } = factory();
    const api = memoryCoord();
    const { job } = requestWork(ctx, { text: "x" });
    const { pushProgress, machine } = await claimed(ctx, api, job.id);
    let atBuild: { remote?: string; local?: string; progress?: ProgressRecord } = {};
    const agents = fakeAgents({
      build: (req) => {
        atBuild = { remote: remoteTip(remote, branchOf(job.id)), local: tryGit(["rev-parse", `refs/heads/${branchOf(job.id)}`], repo), progress: progressOf(api, job.id) };
        writeTree(req.cwd, { "src/a.ts": "ok" });
      },
    });
    const done = await runJob(job.id, { ...ctx, runAgent: agents.runner, pushProgress });
    expect(done.status).toBe("delivered");
    expect(atBuild.remote).toBeDefined();
    expect(atBuild.remote).toBe(atBuild.local);
    expect(atBuild.progress).toMatchObject({ job: job.id, machine: machine.id, checkpoint: "spec", stagesDone: 0, branch: branchOf(job.id), sha: atBuild.remote });
    expect(atBuild.progress?.title).toBe(validSpec().title);
    // Before integrating the last state went up too.
    expect(ctx.store.getKv(pushedKey(job.id))).toBe(progressOf(api, job.id)?.sha);
    expect(progressOf(api, job.id)?.checkpoint).toBe("review");
  });

  it("pushes the job's commits without AI attribution, only by fast-forward", async () => {
    const { ctx, remote } = factory();
    const api = memoryCoord();
    const { job } = requestWork(ctx, { text: "x" });
    const { pushProgress } = await claimed(ctx, api, job.id);
    const agents = fakeAgents({
      build: (req) => {
        writeTree(req.cwd, { "src/a.ts": "ok" });
        gitIn(req.cwd, "add", "-A");
        gitIn(req.cwd, "commit", "-q", "-m", "Add a\n\nCo-Authored-By: Claude <noreply@anthropic.com>");
      },
    });
    const done = await runJob(job.id, { ...ctx, runAgent: agents.runner, pushProgress });
    expect(done.status).toBe("delivered");
    const pushed = remoteTip(remote, branchOf(job.id))!;
    expect(ctx.store.getKv(pushedKey(job.id))).toBe(pushed);
    const messages = run("git", ["log", "--format=%B", pushed, "--not", "main"], remote);
    expect(messages).toContain("Add a");
    expect(messages).not.toContain("noreply@anthropic.com");
  });

  it("pushes each stage that passes verify", async () => {
    const { ctx, remote } = factory();
    const api = memoryCoord();
    const { job } = requestWork(ctx, { text: "x" });
    const { pushProgress } = await claimed(ctx, api, job.id);
    const seen: (ProgressRecord | undefined)[] = [];
    const agents = fakeAgents({
      spec: () => ({ output: validSpec({ stages: [{ title: "Base", tasks: ["a"] }, { title: "Vista", tasks: ["b"] }] }) }),
      build: (req, n) => {
        seen.push(progressOf(api, job.id));
        writeTree(req.cwd, { [`src/${n}.ts`]: "ok" });
      },
    });
    expect((await runJob(job.id, { ...ctx, runAgent: agents.runner, pushProgress })).status).toBe("delivered");
    const second = seen[1]!;
    expect(second).toMatchObject({ stagesDone: 1, checkpoint: "spec" });
    // The stage's commit is on the remote.
    expect(tryGit(["cat-file", "-e", `${second.sha}:src/1.ts`], remote)).toBeDefined();
  });

  it("ends the job as lost when someone else moved the remote branch, leaving it where it is", async () => {
    const { ctx, repo, remote } = factory();
    const api = memoryCoord();
    const { job } = requestWork(ctx, { text: "x" });
    const { pushProgress } = await claimed(ctx, api, job.id);
    const before = gitIn(repo, "rev-parse", "main");
    let moved = "";
    const agents = fakeAgents({
      build: (req) => {
        // Another clone pushes a commit this machine never pushed onto the job's branch.
        const other = tempDir("zero-other-");
        run("git", ["clone", "-q", "-b", branchOf(job.id), remote, other], tempDir());
        writeTree(other, { "otro.txt": "x" });
        gitIn(other, "add", "-A");
        gitIn(other, "commit", "-q", "-m", "otro");
        gitIn(other, "push", "-q", "origin", branchOf(job.id));
        moved = gitIn(other, "rev-parse", "HEAD");
        writeTree(req.cwd, { "src/a.ts": "ok" });
      },
    });
    const done = await runJob(job.id, { ...ctx, runAgent: agents.runner, pushProgress });
    expect(done).toMatchObject({ status: "stopped", reason: LOST_TO_ANOTHER });
    expect(remoteTip(remote, branchOf(job.id))).toBe(moved);
    expect(gitIn(repo, "rev-parse", "main")).toBe(before);
  });

  it("runs no git push once the job is not this machine's", async () => {
    const { ctx, remote } = factory();
    const api = memoryCoord();
    const { job } = requestWork(ctx, { text: "x" });
    const { pushProgress } = await claimed(ctx, api, job.id);
    const agents = fakeAgents({
      spec: () => {
        api.refs.set(claimRef(job.id), { name: claimRef(job.id), sha: "e".repeat(40), data: JSON.stringify({ job: job.id, machine: "otra", name: "mac", at: new Date().toISOString() }) });
        return undefined;
      },
    });
    const done = await runJob(job.id, { ...ctx, runAgent: agents.runner, pushProgress });
    expect(done).toMatchObject({ status: "stopped", reason: LOST_TO_ANOTHER });
    expect(remoteTip(remote, branchOf(job.id))).toBeUndefined();
    expect(pushes(api)).toEqual([]);
    expect(ctx.store.getKv(pushedKey(job.id))).toBeUndefined();
  });

  it("pushes from the daemon, and a delivered job's branch is on the remote", async () => {
    const { ctx, repo, remote } = factory();
    const api = memoryCoord();
    const { job } = requestWork(ctx, { text: "x" });
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => fakeAgents({ build: (req) => void writeTree(req.cwd, { "src/a.ts": "ok" }) }).runner, coord: () => api });
    expect(ctx.store.getJob(job.id)!.status).toBe("delivered");
    expect(remoteTip(remote, branchOf(job.id))).toBe(progressOf(api, job.id)?.sha);
    expect(tryGit(["rev-parse", `refs/heads/${branchOf(job.id)}`], repo)).toBe(progressOf(api, job.id)?.sha);
  });
});

const ATTRIBUTION = "Co-Authored-By: Claude <noreply@anthropic.com>";

/** A claimed job with one commit in its work copy, for calling `pushProgress` directly. */
async function working(message = "first", remotes: Remotes = {}) {
  const { ctx, repo, remote, origin } = factory(remotes);
  const api = memoryCoord();
  const { job } = requestWork(ctx, { text: "x" });
  const { pushProgress: push } = await claimed(ctx, api, job.id);
  const branch = branchOf(job.id);
  const cwd = join(tempDir("zero-copy-"), "copy");
  gitIn(repo, "worktree", "add", "-q", "-b", branch, cwd, "main");
  const copy = workCopyAt(cwd, "main", branch);
  const commit = (file: string, text: string) => {
    writeTree(cwd, { [file]: "x\n" });
    gitIn(cwd, "add", "-A");
    gitIn(cwd, "commit", "-q", "-m", text);
    return gitIn(cwd, "rev-parse", "HEAD");
  };
  const head = commit("first.txt", message);
  return {
    ctx, repo, remote, origin, api, branch, copy, commit, head,
    push: (over: Partial<typeof copy> = {}) => push(ctx.store.getJob(job.id)!, { ...copy, ...over }),
    remoteTip: () => remoteTip(remote, branch),
    localTip: () => gitIn(repo, "rev-parse", `refs/heads/${branch}`),
    pushed: () => ctx.store.getKv(pushedKey(job.id)),
    progress: () => progressOf(api, job.id),
    mark: () => ctx.store.setKv(prRefreshKey(job.id), JSON.stringify({ head })),
    /** Another clone adds a commit to the remote branch. */
    foreign: () => {
      const other = tempDir("zero-other-");
      run("git", ["clone", "-q", "-b", branch, remote, other], tempDir());
      writeTree(other, { "otro.txt": "x" });
      gitIn(other, "add", "-A");
      gitIn(other, "commit", "-q", "-m", "otro");
      gitIn(other, "push", "-q", "origin", branch);
      return gitIn(other, "rev-parse", "HEAD");
    },
  };
}

/** The same with its head already on the remote and the mark of a pull request's refresh from it, without a record. */
async function refreshing(message?: string, remotes: Remotes = {}) {
  const w = await working(message, remotes);
  gitIn(w.repo, "push", "-q", remotes.name ?? "origin", w.branch);
  w.mark();
  return w;
}

describe("pushing the progress of a pull request's refresh", () => {
  it("pushes over the mark's head, and again over what it pushed", async () => {
    const w = await refreshing();
    const second = w.commit("second.txt", "second");
    expect(await w.push()).toBe("pushed");
    expect(w.remoteTip()).toBe(second);
    const third = w.commit("third.txt", "third");
    expect(await w.push()).toBe("pushed");
    expect(w.remoteTip()).toBe(third);
    expect(w.pushed()).toBe(third);
    expect(w.progress()?.sha).toBe(third);
  });

  it("is lost over someone else's commit, moving nothing", async () => {
    const w = await refreshing();
    w.commit("second.txt", "second");
    expect(await w.push()).toBe("pushed");
    const before = { local: w.localTip(), pushed: w.pushed(), progress: w.progress() };
    const moved = w.foreign();
    // A box copy: its commits reach the local branch only when it is published.
    gitIn(w.copy.cwd, "checkout", "-q", "--detach");
    const third = w.commit("third.txt", `third\n\n${ATTRIBUTION}`);
    expect(await w.push({ publish: () => void gitIn(w.repo, "update-ref", `refs/heads/${w.branch}`, third) })).toBe("lost");
    expect(w.remoteTip()).toBe(moved);
    expect({ local: w.localTip(), pushed: w.pushed(), progress: w.progress() }).toEqual(before);
  });

  it("is skipped with a warning when the remote cannot be read", async () => {
    const w = await refreshing();
    w.commit("second.txt", "second");
    expect(await w.push()).toBe("pushed");
    const before = { pushed: w.pushed(), progress: w.progress(), remote: w.remoteTip() };
    const third = w.commit("third.txt", `third\n\n${ATTRIBUTION}`);
    gitIn(w.repo, "remote", "set-url", "origin", join(tempDir(), "missing.git"));
    const warn = vi.spyOn(log, "warn");
    expect(await w.push()).toBe("skipped");
    expect(warn).toHaveBeenCalledOnce();
    expect(w.localTip()).toBe(third);
    expect({ pushed: w.pushed(), progress: w.progress(), remote: w.remoteTip() }).toEqual(before);
  });

  it("keeps the SHA of a published head with AI attribution and cleans what is new", async () => {
    const w = await refreshing(`first\n\n${ATTRIBUTION}`);
    gitIn(w.repo, "update-ref", "-d", `refs/remotes/origin/${w.branch}`);
    w.commit("second.txt", `second\n\n${ATTRIBUTION}`);
    expect(await w.push()).toBe("pushed");
    const tip = w.remoteTip()!;
    expect(run("git", ["rev-parse", `${tip}^`], w.remote)).toBe(w.head);
    expect(run("git", ["log", "-1", "--format=%B", tip], w.remote)).toBe("second");
  });
});

describe("pushing the progress of a job without a refresh mark", () => {
  it("creates the branch on its first push", async () => {
    const w = await working();
    expect(await w.push()).toBe("pushed");
    expect(w.remoteTip()).toBe(w.head);
    expect(w.pushed()).toBe(w.head);
  });

  it("is lost when the branch already exists on the remote and it has no record", async () => {
    const w = await working();
    gitIn(w.repo, "push", "-q", "origin", w.branch);
    w.commit("second.txt", "second");
    expect(await w.push()).toBe("lost");
    expect(w.remoteTip()).toBe(w.head);
    expect(w.pushed()).toBeUndefined();
  });
});

describe("pushing the progress to the line's configured remote", () => {
  const upstream = { name: "upstream" };
  const both = { name: "upstream", foreignOrigin: true };

  it("pushes from the daemon to a line's remote with no origin", async () => {
    const { ctx, repo, remote } = factory(upstream);
    expect(gitIn(repo, "remote")).toBe("upstream");
    const api = memoryCoord();
    const { job } = requestWork(ctx, { text: "x" });
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => fakeAgents({ build: (req) => void writeTree(req.cwd, { "src/a.ts": "ok" }) }).runner, coord: () => api });
    expect(ctx.store.getJob(job.id)!.status).toBe("delivered");
    const tip = remoteTip(remote, branchOf(job.id));
    expect(tip).toBeDefined();
    expect(progressOf(api, job.id)?.sha).toBe(tip);
    expect(ctx.store.getKv(pushedKey(job.id))).toBe(tip);
  });

  it("leaves an origin that is another repository as it was", async () => {
    const w = await working("first", both);
    const before = refsOf(w.origin!);
    expect(await w.push()).toBe("pushed");
    expect(w.remoteTip()).toBe(w.head);
    expect(refsOf(w.origin!)).toBe(before);
  });

  it("updates a pull request from the tip on the line's remote, whatever origin has", async () => {
    const w = await refreshing("first", both);
    // Origin has a branch of the same name at a commit that is not the job's.
    const other = gitIn(w.repo, "rev-parse", "main");
    gitIn(w.repo, "push", "-q", "origin", `main:refs/heads/${w.branch}`);
    const second = w.commit("second.txt", "second");
    expect(await w.push()).toBe("pushed");
    expect(w.remoteTip()).toBe(second);
    expect(remoteTip(w.origin!, w.branch)).toBe(other);
  });

  it("is lost over someone else's commit on the line's remote, even with the known head on origin", async () => {
    const w = await refreshing("first", both);
    gitIn(w.repo, "push", "-q", "origin", w.branch);
    const moved = w.foreign();
    const before = w.pushed();
    w.commit("second.txt", "second");
    expect(await w.push()).toBe("lost");
    expect(w.remoteTip()).toBe(moved);
    expect(remoteTip(w.origin!, w.branch)).toBe(w.head);
    expect(w.pushed()).toBe(before);
  });

  it("is skipped naming the configured remote when the repository lacks it", async () => {
    const w = await working("first", both);
    gitIn(w.repo, "remote", "remove", "upstream");
    const warn = vi.spyOn(log, "warn");
    expect(await w.push()).toBe("skipped");
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]![1]).toMatchObject({ remote: "upstream" });
    expect(remoteTip(w.origin!, w.branch)).toBeUndefined();
  });

  it("is skipped naming the configured remote when a pull request's branch cannot be read there", async () => {
    const w = await refreshing("first", both);
    w.commit("second.txt", "second");
    gitIn(w.repo, "remote", "set-url", "upstream", join(tempDir(), "missing.git"));
    const warn = vi.spyOn(log, "warn");
    expect(await w.push()).toBe("skipped");
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]![1]).toMatchObject({ remote: "upstream" });
  });

  it("names the configured remote when the push fails or is refused", async () => {
    const w = await working("first", both);
    const url = gitIn(w.repo, "remote", "get-url", "upstream");
    gitIn(w.repo, "remote", "set-url", "upstream", join(tempDir(), "missing.git"));
    const warn = vi.spyOn(log, "warn");
    expect(await w.push()).toBe("skipped");
    expect(warn.mock.lastCall![1]).toMatchObject({ remote: "upstream" });
    gitIn(w.repo, "remote", "set-url", "upstream", url);
    gitIn(w.repo, "push", "-q", "upstream", w.branch);
    w.commit("second.txt", "second");
    expect(await w.push()).toBe("lost");
    expect(warn.mock.lastCall![1]).toMatchObject({ remote: "upstream" });
  });
});

describe("pushing and releasing at a shutdown on purpose", () => {
  it("pushes what is committed and releases the claim before the lock goes", async () => {
    const { ctx, remote } = factory();
    const api = memoryCoord();
    const { job } = requestWork(ctx, { text: "x" });
    let lockAtRelease: boolean | undefined;
    const update = api.update.bind(api);
    api.update = async (name, data, from) => {
      if (name === claimRef(job.id)) lockAtRelease = daemonLockHeld(ctx.home);
      return update(name, data, from);
    };
    let committed = "";
    const agents = fakeAgents({
      build: async (req) => {
        writeTree(req.cwd, { "src/a.ts": "ok" });
        gitIn(req.cwd, "add", "-A");
        gitIn(req.cwd, "commit", "-q", "-m", "a medias");
        committed = gitIn(req.cwd, "rev-parse", "HEAD");
        ctx.store.setKv(SHUTDOWN_KEY, new Date().toISOString());
        await new Promise((resolve) => (req.signal?.aborted ? resolve(undefined) : req.signal?.addEventListener("abort", resolve)));
      },
    });
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => agents.runner, coord: () => api });
    expect(ctx.store.getJob(job.id)!.status).toBe("queued");
    expect(remoteTip(remote, branchOf(job.id))).toBe(committed);
    expect(progressOf(api, job.id)?.sha).toBe(committed);
    expect(await readClaimOf(api, job.id)).toMatchObject({ released: true, status: "queued" });
    expect(lockAtRelease).toBe(true);
    expect(daemonLockHeld(ctx.home)).toBe(false);
  });
});
