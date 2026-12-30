import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestWork } from "../src/app.js";
import { onlyUpdate } from "../src/line/adopt.js";
import type { PullRequestState } from "../src/line/automerge.js";
import { networkRetryKey, runJob, type RunnerDeps } from "../src/line/runner.js";
import { cleanup, fakeAgents, gitIn, gitRepo, run, tempDir, testFactory, writeTree } from "./helpers.js";

afterEach(() => {
  vi.unstubAllEnvs();
  return cleanup();
});

/** A pull-request line whose bare remote looks like GitHub, with pull request 613 on the branch `feature` and `main` moved. */
function factory() {
  const bare = join(tempDir("zero-remote-"), "github.com", "kaelen", "demo.git").replace(/\\/g, "/");
  mkdirSync(bare, { recursive: true });
  run("git", ["init", "-q", "--bare", "-b", "main"], bare);
  const repo = gitRepo({ "README.md": "# demo\n" });
  gitIn(repo, "remote", "add", "origin", bare);
  gitIn(repo, "push", "-q", "origin", "main");
  const other = tempDir("zero-other-");
  run("git", ["clone", "-q", bare, "."], other);
  gitIn(other, "checkout", "-q", "-b", "feature");
  writeTree(other, { "feature.txt": "feature\n" });
  gitIn(other, "add", "-A");
  gitIn(other, "commit", "-q", "-m", "feature");
  gitIn(other, "push", "-q", "origin", "feature", "feature:refs/pull/613/head");
  const head = run("git", ["rev-parse", "HEAD"], other);
  gitIn(other, "checkout", "-q", "main");
  writeTree(other, { "other.txt": "main\n" });
  gitIn(other, "add", "-A");
  gitIn(other, "commit", "-q", "-m", "main moves");
  gitIn(other, "push", "-q", "origin", "main");
  vi.stubEnv("GH_TOKEN", "test-token");
  const ctx = testFactory({ level: "L2", lines: [{ name: "demo", repo, integrate: "pull-request", verify: [`node -e "process.exit(0)"`] }] });
  const state = { pr: { open: true, merged: false, headSha: head, base: "main", headRef: "feature", headRepository: "kaelen/demo", title: "Una función" } as PullRequestState };
  const opened: string[] = [];
  const agents = fakeAgents({ build: (req) => writeTree(req.cwd, { "src/more.ts": "export const more = 1;\n" }) });
  const deps: RunnerDeps = {
    ...ctx,
    runAgent: agents.runner,
    pullRequests: () => ({ openPullRequest: async ({ head }) => (opened.push(head), "https://github.com/kaelen/demo/pull/700") }),
    mergeApi: () => ({
      pullRequest: async (n) => {
        if (n !== 613) throw Object.assign(new Error("Not Found"), { status: 404 });
        return state.pr;
      },
    }),
  };
  const request = (text: string) => requestWork(ctx, { text }).job;
  const rev = (cwd: string, name: string) => gitIn(cwd, "for-each-ref", "--format=%(objectname)", `refs/heads/${name}`);
  return { ctx, repo, bare, head, state, agents, deps, opened, request, rev };
}

describe("onlyUpdate", () => {
  const opts = { repository: "kaelen/demo", remote: "origin", baseBranch: "main" };

  it.each([
    "Destrabar el PR #613.",
    "destrabá #613",
    "Por favor, desbloqueá el PR 613 con la base. Gracias!",
    "actualizar PR 613 con main",
    "Update pull request #613 with `main`, please",
    "unblock the PR https://github.com/kaelen/demo/pull/613",
  ])("takes %s", (text) => expect(onlyUpdate(text, opts)?.number).toBe(613));

  it.each([
    "Destrabar el PR #613 y agregá un test",
    "destrabar el PR 613 y el PR 614",
    "revisá el PR 613",
    "destrabar https://github.com/otra/demo/pull/613",
    "actualizar el PR 613 con develop",
    "no destrabar el PR 613",
  ])("leaves %s", (text) => expect(onlyUpdate(text, opts)).toBeUndefined());
});

describe("a request that only asks to unblock a pull request", () => {
  it("becomes the update of that pull request, on the same job and branch, opening nothing", async () => {
    const f = factory();
    const job = f.request("Destrabar el PR #613.");

    const done = await runJob(job.id, f.deps);

    expect(done).toMatchObject({ status: "delivered", branch: "feature", source: { kind: "pull-request", number: 613 }, delivery: { url: "https://github.com/kaelen/demo/pull/613" } });
    expect(f.rev(f.repo, "respaldo/pr613")).toBe(f.head);
    expect(f.agents.calls.map((c) => c.station)).not.toContain("spec");
    expect(f.opened).toEqual([]);
    expect(f.rev(f.bare, "feature")).not.toBe(f.head);
    expect(gitIn(f.bare, "show", "feature:other.txt")).toBe("main");
    expect(f.ctx.store.listJobs({ limit: -1 })).toHaveLength(1);
  });

  it("takes the normal path when it asks for something more", async () => {
    const f = factory();
    const done = await runJob(f.request("Destrabar el PR #613 y agregá un test").id, f.deps);
    expect(done.source).toBeUndefined();
    const spec = f.agents.calls.find((c) => c.station === "spec")!;
    expect(spec.prompt).toContain("/pr/613");
    expect(f.rev(f.repo, "respaldo/pr613")).toBe("");
  });

  it.each([
    ["actualizá el PR 613", { open: false }, /no está abierto/],
    ["destrabar #613", { headRepository: "otra/demo" }, /fork/],
    ["destrabar el PR 999", {}, /No pude leer el pull request #999/],
  ] as const)("fails %s with actualizar-pr's reason before any agent", async (text, pr, reason) => {
    const f = factory();
    Object.assign(f.state.pr, pr);
    const done = await runJob(f.request(text).id, f.deps);
    expect(done).toMatchObject({ status: "failed", reason: expect.stringMatching(reason) });
    expect(f.agents.calls).toEqual([]);
    expect(f.rev(f.repo, "feature")).toBe("");
  });

  it("goes on to spec for a lone number that is not a pull request", async () => {
    const f = factory();
    const done = await runJob(f.request("actualizar #9").id, f.deps);
    expect(done.source).toBeUndefined();
    expect(f.agents.calls.map((c) => c.station)).toContain("spec");
  });

  it("goes back to the queue after a passing cut", async () => {
    const f = factory();
    const job = f.request("destrabar el PR 613");
    const mergeApi = () => ({ pullRequest: async () => Promise.reject(Object.assign(new Error("socket"), { code: "ECONNRESET" })) });
    expect((await runJob(job.id, { ...f.deps, mergeApi })).status).toBe("queued");
    expect(f.ctx.store.getKv(networkRetryKey(job.id))).toBe("1");
    expect(f.agents.calls).toEqual([]);
  });

  it("goes back to the queue when git cannot fetch the branch because of the network", async () => {
    const f = factory();
    gitIn(f.repo, "config", "remote.origin.uploadpack", "echo 'fatal: unable to access: Could not resolve host: github.com' >&2; false");
    const job = f.request("destrabar el PR 613");
    expect((await runJob(job.id, f.deps)).status).toBe("queued");
    expect(f.ctx.store.getKv(networkRetryKey(job.id))).toBe("1");
    expect(f.agents.calls).toEqual([]);
  });
});
