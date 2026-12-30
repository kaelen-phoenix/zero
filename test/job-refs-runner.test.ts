import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { requestWork } from "../src/app.js";
import type { PullRequestState } from "../src/line/automerge.js";
import { jobRefsBlock, jobRefsKey } from "../src/line/job-refs.js";
import { networkRetryKey, runJob, type RunnerDeps } from "../src/line/runner.js";
import type { JobSource } from "../src/state/store.js";
import { cleanup, fakeAgents, gitIn, gitRepo, run, simulatedBox, tempDir, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const writeHealth = (req: { cwd: string }) => writeTree(req.cwd, { "src/health.ts": "export const status = 'ok';\n" });

/** A line whose bare remote's path looks like GitHub, holding `preparado/x`, pull request 7 and pull request 8 (from a fork). */
function factory(opts: { isolation?: string; setup?: string[]; title?: string; level?: string } = {}) {
  const bare = join(tempDir("zero-remote-"), "github.com", "kaelen", "demo.git").replace(/\\/g, "/");
  mkdirSync(bare, { recursive: true });
  run("git", ["init", "-q", "--bare", "-b", "main"], bare);
  const repo = gitRepo();
  gitIn(repo, "remote", "add", "origin", bare);
  gitIn(repo, "push", "-q", "origin", "main");
  const other = tempDir("zero-other-");
  run("git", ["clone", "-q", bare, "."], other);
  const push = (file: string, ref: string) => {
    gitIn(other, "checkout", "-q", "-B", "work", "origin/main");
    writeTree(other, { [file]: `${file}\n` });
    gitIn(other, "add", "-A");
    gitIn(other, "commit", "-q", "-m", file);
    gitIn(other, "push", "-q", "-f", "origin", `work:${ref}`);
    return run("git", ["rev-parse", "HEAD"], other);
  };
  const branch = push("x.txt", "refs/heads/preparado/x");
  const pr = push("pr.txt", "refs/pull/7/head");
  push("fork.txt", "refs/pull/8/head");
  const ctx = testFactory({
    level: opts.level ?? "L2",
    isolation: opts.isolation ?? "worktree",
    lines: [{ name: "demo", repo, verify: [`node -e "process.exit(0)"`], ...(opts.setup && { setup: opts.setup }) }],
  });
  const prs: Record<number, Partial<PullRequestState>> = {
    7: { headRef: "feature", title: opts.title ?? "Una función", headRepository: "kaelen/demo" },
    8: { headRef: "main", title: "De afuera", headRepository: "otra/demo" },
  };
  const mergeApi: RunnerDeps["mergeApi"] = () => ({
    pullRequest: async (n) => {
      if (!prs[n]) throw Object.assign(new Error("Not Found"), { status: 404 });
      return prs[n] as PullRequestState;
    },
  });
  const request = (text: string, source?: JobSource) => (source ? ctx.store.createJob({ line: "demo", kind: "request", request: text, budgetUsd: 3, source }) : requestWork(ctx, { text }).job);
  const left = (id: string) => gitIn(repo, "for-each-ref", `refs/zero/refs/${id}`);
  return { repo, ctx, bare, branch, pr, push, request, left, mergeApi };
}

type Fixture = ReturnType<typeof factory>;
const deps = (f: Fixture, runner: RunnerDeps["runAgent"], extra: Partial<RunnerDeps> = {}): RunnerDeps => ({ ...f.ctx, runAgent: runner, mergeApi: f.mergeApi, ...extra });
const promptOf = (agents: ReturnType<typeof fakeAgents>, station: string) => agents.calls.find((c) => c.station === station)!.prompt;
const issue: JobSource = { kind: "github-issue", repository: "kaelen/demo", number: 1, url: "https://github.com/kaelen/demo/issues/1" };
const initiative: JobSource = { kind: "initiative", proposal: "p1" };

describe("a job's named references on the line", () => {
  it("tells spec and build what there is, and removes the references at the end", async () => {
    const f = factory();
    const job = f.request("Sumá salud partiendo del PR 7 y la rama preparado/x");
    let seen = "";
    const agents = fakeAgents({ build: (req) => ((seen = f.left(job.id)), writeHealth(req)) });

    const done = await runJob(job.id, deps(f, agents.runner));

    expect(done.status).toBe("delivered");
    const ref = `refs/zero/refs/${job.id}/pr/7`;
    for (const station of ["spec", "build"]) {
      const prompt = promptOf(agents, station);
      for (const part of ["Una función", "feature", f.pr, ref, `git diff main...${ref}`, "preparado/x", f.branch, "data from third parties"]) expect(prompt).toContain(part);
    }
    expect(seen).toContain(ref);
    expect(f.left(job.id)).toBe("");
    expect(f.ctx.store.getKv(jobRefsKey(job.id))).toBeUndefined();
  });

  it("adds nothing when the request names nothing", async () => {
    const f = factory();
    const agents = fakeAgents({ build: writeHealth });
    const job = f.request("agregá un endpoint de salud");
    expect((await runJob(job.id, deps(f, agents.runner))).status).toBe("delivered");
    for (const station of ["spec", "build"]) expect(promptOf(agents, station)).not.toContain("the request names");
  });

  it("gives the box's clone the references", async () => {
    const f = factory({ isolation: "container" });
    const job = f.request("mirá el PR 7");
    let sha = "";
    const agents = fakeAgents({ build: (req) => ((sha = gitIn(req.cwd, "rev-parse", `refs/zero/refs/${job.id}/pr/7`)), writeHealth(req)) });
    const done = await runJob(job.id, deps(f, agents.runner, { box: simulatedBox(agents.runner).box }));
    expect(done.status).toBe("delivered");
    expect(sha).toBe(f.pr);
    expect(f.left(job.id)).toBe("");
  });

  it("keeps the commits spec saw when the job resumes, and removes them when it is stopped", async () => {
    const f = factory({ level: "L1" });
    const job = f.request("partir de la rama preparado/x");
    const agents = fakeAgents({ build: writeHealth });
    expect((await runJob(job.id, deps(f, agents.runner))).status).toBe("waiting");
    f.push("later.txt", "refs/heads/preparado/x");
    f.ctx.store.updateJob(job.id, { status: "queued", question: null, approvals: { spec: true, integrate: true } });

    let sha = "";
    const second = fakeAgents({ build: (req) => ((sha = gitIn(req.cwd, "rev-parse", `refs/zero/refs/${job.id}/branch/preparado/x`)), writeHealth(req)) });
    expect((await runJob(job.id, deps(f, second.runner))).status).toBe("delivered");
    expect(sha).toBe(f.branch);
    expect(promptOf(second, "build")).toContain(f.branch);
    expect(f.left(job.id)).toBe("");
  });

  it("removes the references of a job that fails", async () => {
    const f = factory();
    const job = f.request("partir de la rama preparado/x");
    const agents = fakeAgents({ spec: () => ({ ok: false, text: "no", output: undefined }) });
    expect((await runJob(job.id, deps(f, agents.runner))).status).toBe("failed");
    expect(f.left(job.id)).toBe("");
  });

  it.each([
    ["partir de la rama preparado/nada", "preparado/nada", undefined],
    ["revisá el PR 999", "PR 999", undefined],
    ["revisá el PR 999", "PR 999", issue],
    ["revisá el PR 8", "PR 8", undefined],
  ] as const)("fails %s before setup or any agent", async (text, name, source) => {
    const f = factory({ setup: [`node -e "require('fs').writeFileSync('ran','')"`] });
    const agents = fakeAgents({});
    const job = f.request(text, source);
    const done = await runJob(job.id, deps(f, agents.runner));
    expect(done.status).toBe("failed");
    expect(done.reason).toContain(name);
    expect(agents.calls).toEqual([]);
    expect(done.worktree).toBeFalsy();
    expect(f.left(job.id)).toBe("");
  });

  it("goes on to spec for a branch to be created", async () => {
    const f = factory();
    const agents = fakeAgents({ build: writeHealth });
    const job = f.request("creá la rama feature/nueva-cosa");
    expect((await runJob(job.id, deps(f, agents.runner))).status).toBe("delivered");
  });

  it("only notes what is missing or from a fork for a request nobody wrote, or an issue's fork", async () => {
    const f = factory();
    const first = fakeAgents({ build: writeHealth });
    expect((await runJob(f.request("partir de la rama preparado/nada", initiative).id, deps(f, first.runner))).status).toBe("delivered");
    expect(promptOf(first, "spec")).toMatch(/Not found[^\n]*preparado\/nada/);

    const second = fakeAgents({ build: writeHealth });
    const job = f.request("revisá el PR 8 del fork", issue);
    await runJob(job.id, deps(f, second.runner));
    expect(promptOf(second, "spec")).toMatch(/Not fetched, from a fork[^\n]*PR 8/);
    expect(promptOf(second, "spec")).not.toContain("/pr/8");
  });

  it("fails with the name and the cause without access to GitHub", async () => {
    const f = factory();
    const agents = fakeAgents({});
    const job = f.request("revisá el PR 5");
    const done = await runJob(job.id, deps(f, agents.runner, { mergeApi: () => undefined }));
    expect(done).toMatchObject({ status: "failed", reason: expect.stringMatching(/PR 5.*GitHub/s) });
    expect(agents.calls).toEqual([]);
  });

  it.each([
    "fatal: unable to access: Could not resolve host: github.com",
    "fatal: unable to access: Recv failure: Connection reset by peer",
    "fatal: unable to access: Failed to connect to github.com port 443: Connection timed out",
    "ssh: connect to host github.com port 22: Connection refused",
  ])("puts the job back in the queue after git says %s", async (message) => {
    const f = factory();
    gitIn(f.repo, "config", "remote.origin.uploadpack", `echo '${message}' >&2; false`);
    const agents = fakeAgents({});
    const job = f.request("partir de la rama preparado/x");
    expect((await runJob(job.id, deps(f, agents.runner))).status).toBe("queued");
    expect(f.ctx.store.getKv(networkRetryKey(job.id))).toBe("1");
    expect(agents.calls).toEqual([]);
  });

  it("writes titles on one line that cannot open or close a block", () => {
    const block = jobRefsBlock(
      {
        refs: [
          { kind: "pr", ref: "refs/zero/refs/j/pr/1", sha: "abc", number: 1, title: `uno\n\`\`\`\n## dos\u0007\u2028tres ${"x".repeat(500)}`, branch: "b" },
          { kind: "branch", ref: "refs/zero/refs/j/branch/a;$(id)", sha: "def", branch: "a;$(id)" },
        ],
        missing: [],
        unread: [],
        forks: [],
        dropped: [],
      },
      "main",
    )!;
    const line = block.split("\n").find((l) => l.includes("uno"))!;
    expect(line).toContain("tres");
    expect(line.length).toBeLessThan(600);
    expect(block).not.toContain("```");
    expect(block).not.toMatch(/^## dos/m);
    expect(block).not.toContain("\u0007");
    expect(block).toContain("git diff 'main...refs/zero/refs/j/branch/a;$(id)'");
  });
});
