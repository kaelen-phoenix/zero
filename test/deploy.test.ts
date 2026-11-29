import { afterEach, describe, expect, it } from "vitest";
import { factoryStatus } from "../src/app.js";
import { FactorySchema, parseFactory } from "../src/config.js";
import { runDaemon } from "../src/daemon.js";
import { formatMerge, formatStatus } from "../src/format.js";
import { mergeRequested, pollMerges, type Check, type MergeApi, type PullRequestState } from "../src/line/automerge.js";
import { deployPass, readDeploy, type DeployApi, type DeployCommand, type DeploymentState, type DeployState, type WorkflowRun } from "../src/line/deploy.js";
import { finalizeJob } from "../src/line/finish.js";
import { collectJams } from "../src/line/unjam.js";
import { overviewPage } from "../src/panel/html.js";
import { cleanup, fakeAgents, gitRepo, testFactory } from "./helpers.js";

afterEach(cleanup);

const green: Check[] = [{ name: "check", done: true, ok: true }];
const BASE = "el cambio ya está en la rama base";

const yaml = (integrate: string, deploy?: string) => `version: 1\nlines:\n  - name: demo\n    repo: /tmp/demo\n    integrate: ${integrate}\n${deploy ? `    deploy: ${deploy}\n` : ""}`;

describe("the deploy of a line", () => {
  it("is optional, takes workflows and defaults its time to 60 minutes", () => {
    expect(parseFactory(yaml("pull-request")).lines[0]!.deploy).toBeUndefined();
    expect(parseFactory(yaml("pull-request", "{ workflows: [deploy.yml] }")).lines[0]!.deploy).toEqual({ workflows: ["deploy.yml"], timeoutMinutes: 60 });
    expect(parseFactory(yaml("pull-request", "{ deployments: [production], command: 'curl -f https://x', timeoutMinutes: 15 }")).lines[0]!.deploy).toEqual({ deployments: ["production"], command: "curl -f https://x", timeoutMinutes: 15 });
  });

  it("needs a pull-request line", () => {
    const parsed = FactorySchema.safeParse({ version: 1, lines: [{ name: "demo", repo: "/tmp/demo", integrate: "merge", deploy: { command: "curl -f https://x" } }] });
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues.map((i) => i.path.join("."))).toContain("lines.0.deploy");
  });

  it("needs something to check, and nothing unknown", () => {
    expect(() => parseFactory(yaml("pull-request", "{}"))).toThrow(/deploy needs workflows, deployments or command/);
    expect(() => parseFactory(yaml("pull-request", "{ workflows: [] }"))).toThrow(/deploy needs workflows, deployments or command/);
    expect(() => parseFactory(yaml("pull-request", "{ command: x, token: y }"))).toThrow();
  });
});

function fakeGitHub() {
  const state: { pr: PullRequestState } = { pr: { open: true, merged: false, mergeable: true, headSha: "abc" } };
  const did: string[] = [];
  const api: MergeApi = {
    pullRequest: async () => state.pr,
    checks: async () => green,
    merge: async (n, sha) => {
      did.push(`merge #${n} @${sha}`);
      state.pr = { ...state.pr, open: false, merged: true };
      return "merged-sha";
    },
    deleteBranch: async (b) => void did.push(`delete ${b}`),
    comment: async (n, body) => void did.push(`comment #${n}: ${body}`),
  };
  return { api, did };
}

async function deliveredJob(deploy: boolean, opened = deploy) {
  const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo: gitRepo(), integrate: "pull-request", autoMerge: true, ...(deploy && { deploy: { workflows: ["deploy.yml"] } }) }] });
  const job = ctx.store.createJob({ line: "demo", kind: "request", request: "x", budgetUsd: 3, source: { kind: "github-issue", repository: "kaelen/demo", number: 7, url: "u" } });
  const url = "https://github.com/kaelen/demo/pull/10";
  const done = await finalizeJob(ctx, job, "delivered", { delivery: { mode: "pull-request", branch: `zero/${job.id}`, url, autoMerge: true, ...(opened && { deploy: true as const }) } });
  return { ctx, job: done };
}

describe("merging on a line with deploy", () => {
  it("does not tell the issue the change is in on the automatic merge", async () => {
    const { ctx } = await deliveredJob(true);
    const gh = fakeGitHub();
    await pollMerges(ctx, () => gh.api);
    expect(gh.did[0]).toBe("merge #10 @abc");
    expect(gh.did.some((d) => d.includes(BASE))).toBe(false);
  });

  it("says on request that the issue stays open until the deployment is confirmed", async () => {
    const { ctx, job } = await deliveredJob(true);
    const gh = fakeGitHub();
    const r = await mergeRequested(ctx, job, gh.api, "cli");
    expect(r).toMatchObject({ merged: true, deploy: true });
    expect(gh.did.some((d) => d.includes(BASE))).toBe(false);
    expect(formatMerge(r)).toContain("El issue queda abierto hasta que se confirme el despliegue.");
  });

  it("keeps today's comment and text without deploy", async () => {
    const { ctx, job } = await deliveredJob(false);
    const gh = fakeGitHub();
    const r = await mergeRequested(ctx, job, gh.api, "cli");
    expect(r.deploy).toBeUndefined();
    expect(gh.did).toContain(`comment #7: La fábrica fundió https://github.com/kaelen/demo/pull/10: ${BASE}.`);
    expect(formatMerge(r)).not.toContain("despliegue");

    const auto = await deliveredJob(false);
    const gh2 = fakeGitHub();
    await pollMerges(auto.ctx, () => gh2.api);
    expect(gh2.did).toContain(`comment #7: La fábrica fundió https://github.com/kaelen/demo/pull/10: ${BASE}.`);
  });

  it("keeps today's comment for a pull request opened before the line declared deploy", async () => {
    const { ctx, job } = await deliveredJob(true, false);
    const gh = fakeGitHub();
    const r = await mergeRequested(ctx, job, gh.api, "cli");
    expect(r.deploy).toBeUndefined();
    expect(gh.did).toContain(`comment #7: La fábrica fundió https://github.com/kaelen/demo/pull/10: ${BASE}.`);
  });
});

const START = Date.parse("2026-11-29T10:00:00Z");

async function waitingJob(deploy: Record<string, unknown>, opts: { commit?: string; issue?: boolean; deploy?: boolean } = {}) {
  const c = { at: START };
  const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo: gitRepo(), integrate: "pull-request", deploy }] }, () => new Date(c.at));
  const job = await delivered(ctx, 7, 10, opts);
  return { ctx, job, c };
}

async function delivered(ctx: ReturnType<typeof testFactory>, issue: number, pr: number, opts: { commit?: string; issue?: boolean; deploy?: boolean } = {}) {
  const source = opts.issue === false ? {} : { source: { kind: "github-issue" as const, repository: "kaelen/demo", number: issue, url: "u" } };
  const job = ctx.store.createJob({ line: "demo", kind: "request", request: `x${issue}`, budgetUsd: 3, ...source });
  const url = `https://github.com/kaelen/demo/pull/${pr}`;
  return finalizeJob(ctx, job, "delivered", { delivery: { mode: "pull-request", branch: `zero/${job.id}`, url, ...(opts.commit && { commit: opts.commit }), ...(opts.deploy !== false && { deploy: true as const }) } });
}

function fakeDeploys() {
  const state: { pr: PullRequestState; runs: WorkflowRun[]; envs: Record<string, DeploymentState | undefined>; throwsOn?: string } = {
    pr: { open: false, merged: true, mergeable: null, headSha: "head", mergeCommitSha: "abc" },
    runs: [],
    envs: {},
  };
  const comments: string[] = [];
  const closed: number[] = [];
  const calls: string[] = [];
  const api: DeployApi = {
    pullRequest: async (n) => (calls.push(`pr #${n}`), state.pr),
    workflowRuns: async (sha) => {
      calls.push(`runs ${sha}`);
      if (sha === state.throwsOn) throw new Error("boom");
      return state.runs;
    },
    deployment: async (env, sha) => (calls.push(`deployment ${env} ${sha}`), state.envs[env]),
    comment: async (n, body) => void comments.push(`#${n}: ${body}`),
    closeIssue: async (n) => void closed.push(n),
  };
  return { api, state, comments, closed, calls };
}

const run = (id: number, conclusion: string | undefined, status = "completed"): WorkflowRun => ({ id, name: "Deploy", path: ".github/workflows/deploy.yml", status, ...(conclusion && { conclusion }), url: `https://github.com/kaelen/demo/actions/runs/${id}` });

/** A check command that always exits `code`, printing something no comment may show. */
function command(code: number) {
  const calls: string[] = [];
  const fn: DeployCommand = async (cmd) => {
    calls.push(cmd);
    const result = { code, timedOut: false, output: "SECRET-OUTPUT" };
    return result;
  };
  return { fn, calls };
}

const missingComments = (comments: string[]) => comments.filter((m) => m.includes("Falta:"));

describe("the deploy pass", () => {
  it("starts with the factory's merge commit, a 60-minute deadline and one comment naming what is awaited", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] }, { commit: "merged-sha" });
    const gh = fakeDeploys();
    await deployPass(ctx, () => gh.api);
    const record = readDeploy(ctx, job.id)!;
    expect(record).toMatchObject({ status: "waiting", commit: "merged-sha", startedAt: new Date(START).toISOString(), deadline: new Date(START + 60 * 60_000).toISOString() });
    expect(record.missing).toEqual(["el workflow deploy.yml no corrió sobre el commit"]);
    expect(gh.calls).not.toContain("pr #10");
    expect(gh.comments).toHaveLength(1);
    expect(gh.comments[0]).toMatch(/^#7: El cambio de https:\/\/github.com\/kaelen\/demo\/pull\/10 está en la rama base/);
    expect(gh.comments[0]).toContain("deploy.yml");
  });

  it("learns the commit from a pull request someone else merged", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] });
    const gh = fakeDeploys();
    await deployPass(ctx, () => gh.api);
    expect(readDeploy(ctx, job.id)!.commit).toBe("abc");
    expect(ctx.store.getJob(job.id)!.delivery!.commit).toBe("abc");
    expect(gh.calls).toContain("runs abc");
  });

  it("writes and says nothing while the pull request is open", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] });
    const gh = fakeDeploys();
    gh.state.pr = { open: true, merged: false, mergeable: true, headSha: "head" };
    await deployPass(ctx, () => gh.api);
    expect(readDeploy(ctx, job.id)).toBeUndefined();
    expect(gh.comments).toEqual([]);
  });

  it("ends as closed when the pull request was closed without merging", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] });
    const gh = fakeDeploys();
    gh.state.pr = { open: false, merged: false, mergeable: null, headSha: "head" };
    await deployPass(ctx, () => gh.api);
    expect(readDeploy(ctx, job.id)!.status).toBe("closed");
    expect(gh.comments).toEqual([]);
    expect(gh.closed).toEqual([]);
    await deployPass(ctx, () => gh.api);
    expect(gh.calls.filter((c) => c === "pr #10")).toHaveLength(1);
  });

  it("announces only once", async () => {
    const { ctx } = await waitingJob({ workflows: ["deploy.yml"] }, { commit: "abc" });
    const gh = fakeDeploys();
    await deployPass(ctx, () => gh.api);
    await deployPass(ctx, () => gh.api);
    expect(gh.comments).toHaveLength(1);
  });

  it("leaves pull requests delivered before the line declared deploy alone", async () => {
    for (const commit of ["abc", undefined]) {
      const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] }, { ...(commit && { commit }), deploy: false });
      const gh = fakeDeploys();
      await deployPass(ctx, () => gh.api);
      expect(readDeploy(ctx, job.id)).toBeUndefined();
      expect(gh.calls).toEqual([]);
      expect(gh.comments).toEqual([]);
    }
  });

  it("leaves jobs without an issue alone", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] }, { commit: "abc", issue: false });
    const gh = fakeDeploys();
    await deployPass(ctx, () => gh.api);
    expect(readDeploy(ctx, job.id)).toBeUndefined();
    expect(gh.calls).toEqual([]);
  });

  it("closes the issue as completed once every check passed, saying what confirmed it", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"], deployments: ["production"], command: "curl -f https://x" }, { commit: "abc" });
    const gh = fakeDeploys();
    gh.state.runs = [run(1, "success")];
    gh.state.envs.production = { state: "success", url: "https://x" };
    const cmd = command(0);
    await deployPass(ctx, () => gh.api, cmd.fn);
    expect(gh.closed).toEqual([7]);
    const confirmed = gh.comments.filter((c) => c.includes("Se confirmó"));
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0]).toContain("deploy.yml");
    expect(confirmed[0]).toContain("production");
    expect(confirmed[0]).toContain("curl -f https://x");
    expect(readDeploy(ctx, job.id)!.status).toBe("confirmed");
    await deployPass(ctx, () => gh.api, cmd.fn);
    expect(gh.closed).toEqual([7]);
  });

  it("keeps waiting while a deployment is pending", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"], deployments: ["production"] }, { commit: "abc" });
    const gh = fakeDeploys();
    gh.state.runs = [run(1, "success")];
    gh.state.envs.production = { state: "pending" };
    await deployPass(ctx, () => gh.api);
    expect(gh.closed).toEqual([]);
    const record = readDeploy(ctx, job.id)!;
    expect(record.status).toBe("waiting");
    expect(record.missing).toEqual(["el deployment del entorno production está en pending"]);
    expect(missingComments(gh.comments)).toEqual([]);
  });

  it("runs a failing command at most once every 5 minutes", async () => {
    const { ctx, c } = await waitingJob({ command: "curl -f https://x" }, { commit: "abc" });
    const gh = fakeDeploys();
    const cmd = command(7);
    await deployPass(ctx, () => gh.api, cmd.fn);
    c.at += 4 * 60_000;
    await deployPass(ctx, () => gh.api, cmd.fn);
    expect(cmd.calls).toHaveLength(1);
    c.at += 60_000;
    await deployPass(ctx, () => gh.api, cmd.fn);
    expect(cmd.calls).toHaveLength(2);
  });

  it("tells a failed workflow once, and still closes the issue when a rerun succeeds in time", async () => {
    const { ctx, job, c } = await waitingJob({ workflows: ["deploy.yml"] }, { commit: "abc" });
    const gh = fakeDeploys();
    gh.state.runs = [run(1, "failure")];
    await deployPass(ctx, () => gh.api);
    expect(gh.closed).toEqual([]);
    expect(missingComments(gh.comments)).toHaveLength(1);
    expect(missingComments(gh.comments)[0]).toContain("deploy.yml");
    expect(missingComments(gh.comments)[0]).toContain("https://github.com/kaelen/demo/actions/runs/1");
    expect(readDeploy(ctx, job.id)!.status).toBe("failed");

    c.at += 10 * 60_000;
    await deployPass(ctx, () => gh.api);
    expect(missingComments(gh.comments)).toHaveLength(1);

    gh.state.runs = [run(1, "failure"), run(2, "success")];
    await deployPass(ctx, () => gh.api);
    expect(gh.closed).toEqual([7]);
    expect(readDeploy(ctx, job.id)!.status).toBe("confirmed");
  });

  it("matches a workflow by its name too", async () => {
    const { ctx } = await waitingJob({ workflows: ["Deploy"] }, { commit: "abc" });
    const gh = fakeDeploys();
    gh.state.runs = [run(1, "success")];
    await deployPass(ctx, () => gh.api);
    expect(gh.closed).toEqual([7]);
  });

  it("expires at the deadline, naming the command and its exit code but never its output", async () => {
    const { ctx, job, c } = await waitingJob({ command: "curl -f https://x", timeoutMinutes: 15 }, { commit: "abc" });
    const gh = fakeDeploys();
    const cmd = command(22);
    await deployPass(ctx, () => gh.api, cmd.fn);
    expect(readDeploy(ctx, job.id)!.status).toBe("waiting");
    c.at += 15 * 60_000;
    await deployPass(ctx, () => gh.api, cmd.fn);
    expect(readDeploy(ctx, job.id)!.status).toBe("expired");
    expect(gh.closed).toEqual([]);
    expect(missingComments(gh.comments)).toHaveLength(1);
    expect(missingComments(gh.comments)[0]).toContain("curl -f https://x");
    expect(missingComments(gh.comments)[0]).toContain("código 22");
    expect(gh.comments.some((m) => m.includes("SECRET-OUTPUT"))).toBe(false);
    c.at += 15 * 60_000;
    await deployPass(ctx, () => gh.api, cmd.fn);
    expect(missingComments(gh.comments)).toHaveLength(1);
    expect(cmd.calls).toHaveLength(2);
  });

  it("keeps going when one job fails, and never throws", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] }, { commit: "bad" });
    const other = await delivered(ctx, 8, 11, { commit: "good" });
    const gh = fakeDeploys();
    gh.state.throwsOn = "bad";
    gh.state.runs = [run(1, "success")];
    await expect(deployPass(ctx, () => gh.api)).resolves.toBeUndefined();
    expect(gh.closed).toEqual([8]);
    expect(readDeploy(ctx, other.id)!.status).toBe("confirmed");
    expect(readDeploy(ctx, job.id)!.status).toBe("waiting");
  });
});

describe("the daemon's deploy pass", () => {
  it("never reaches for GitHub without a line that declares deploy", async () => {
    const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo: gitRepo(), integrate: "pull-request" }] });
    await delivered(ctx, 7, 10, { commit: "abc" });
    let reached = 0;
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => fakeAgents({}).runner, deploys: () => (reached++, fakeDeploys().api) });
    expect(reached).toBe(0);
  });

  it("runs the pass and writes the record when a line declares deploy", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] }, { commit: "abc" });
    const gh = fakeDeploys();
    await runDaemon(ctx, { once: true, pollMs: 10, agentRunner: () => fakeAgents({}).runner, deploys: () => gh.api, deployCommand: command(0).fn });
    expect(readDeploy(ctx, job.id)!.status).toBe("waiting");
    expect(gh.calls).toContain("runs abc");
  });
});

describe("what the owner sees of a deployment", () => {
  const record = (ctx: ReturnType<typeof testFactory>, job: string, state: DeployState) => ctx.store.setKv(`deploy:${job}`, JSON.stringify(state));

  it("shows a failed deployment in the status and the panel", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] }, { commit: "abc" });
    record(ctx, job.id, { status: "failed", commit: "abc", deadline: new Date(START + 3_600_000).toISOString(), missing: ["el workflow deploy.yml terminó con failure"] });
    const status = factoryStatus(ctx);
    expect(status.deploys).toEqual([{ job: job.id, url: "https://github.com/kaelen/demo/pull/10", status: "failed", missing: ["el workflow deploy.yml terminó con failure"] }]);
    const line = formatStatus(status, new Date(START)).split("\n").find((l) => l.includes("Despliegue:"))!;
    expect(line).toContain("https://github.com/kaelen/demo/pull/10");
    expect(line).toContain(job.id);
    expect(line).toContain("deploy.yml");
    expect(overviewPage(status, ["demo"], "n")).toContain("https://github.com/kaelen/demo/pull/10");
  });

  it("shows nothing once confirmed", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] }, { commit: "abc" });
    record(ctx, job.id, { status: "confirmed", commit: "abc", missing: [] });
    expect(factoryStatus(ctx).deploys).toEqual([]);
  });

  it("is a jam once failed or expired, never while waiting", async () => {
    const { ctx, job } = await waitingJob({ workflows: ["deploy.yml"] }, { commit: "abc" });
    const line = ctx.config.lines[0]!;
    record(ctx, job.id, { status: "waiting", commit: "abc", deadline: new Date(START + 3_600_000).toISOString(), missing: ["el workflow deploy.yml no corrió sobre el commit"] });
    expect(collectJams(ctx, line, new Date(START)).filter((j) => j.kind === "deploy")).toEqual([]);

    record(ctx, job.id, { status: "expired", commit: "abc", deadline: new Date(START + 3_600_000).toISOString(), missing: ["el comando `curl -f https://x` salió con código 22"] });
    const [jam] = collectJams(ctx, line, new Date(START + 2 * 3_600_000)).filter((j) => j.kind === "deploy");
    expect(jam).toMatchObject({ kind: "deploy", id: `deploy:${job.id}`, job: job.id, url: "https://github.com/kaelen/demo/pull/10" });
    expect(jam!.text).toContain("curl -f https://x");
    expect(jam!.text).toContain("código 22");

    record(ctx, job.id, { status: "failed", commit: "abc", deadline: new Date(START + 3_600_000).toISOString(), missing: ["el workflow deploy.yml terminó con failure"] });
    expect(collectJams(ctx, line, new Date(START)).find((j) => j.kind === "deploy")!.text).toContain("deploy.yml");
  });
});
