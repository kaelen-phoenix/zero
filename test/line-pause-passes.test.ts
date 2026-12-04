import { afterEach, describe, expect, it } from "vitest";
import { requestInvestigation, requestUnjam, requestWork } from "../src/app.js";
import { pollIssues, type Issue, type IssueApi } from "../src/intake/github.js";
import { pollJira } from "../src/intake/jira.js";
import { intakeProblemKey, jiraProblemKey, linearProblemKey } from "../src/intake/keys.js";
import { pollLinear } from "../src/intake/linear.js";
import { pollSecurityAlerts, type AlertApi } from "../src/intake/security-alerts.js";
import { pauseLine, resumeLine } from "../src/line-pause.js";
import { mergeKey, pollMerges, type MergeApi, type PullRequestState } from "../src/line/automerge.js";
import { finalizeJob } from "../src/line/finish.js";
import { researchPass } from "../src/line/research.js";
import { scoutPass } from "../src/line/scout.js";
import { unjamPass, urgentUnjamPass } from "../src/line/unjam.js";
import { cleanup, fakeAgents, gitIn, gitRepo, testFactory } from "./helpers.js";

afterEach(cleanup);

const at = (h: number, m = 0, day = 29) => new Date(2026, 9, day, h, m);

/** Two lines whose remotes are GitHub repositories; `extra` goes on both. */
function twoLines(extra: Record<string, unknown> = {}, now = at(3)) {
  const line = (name: string) => {
    const repo = gitRepo();
    gitIn(repo, "remote", "add", "origin", `https://github.com/kaelen/${name}.git`);
    return { name, repo, integrate: "pull-request", verify: [], ...extra };
  };
  return testFactory({ level: "L2", isolation: "worktree", lines: [line("newoman"), line("otra")] }, () => now);
}

/** GitHub issues in memory: one labeled issue per repository; records every comment. */
function fakeIssues() {
  const comments: { repository: string; number: number }[] = [];
  const api = (repository: string): IssueApi => {
    const issue: Issue = { number: 7, title: "Salud", body: "Agregá un endpoint de salud.", author: "owner", url: `https://github.com/${repository}/issues/7`, isPullRequest: false, labels: ["zero"] } as Issue;
    return {
      labeled: async () => [issue],
      unlabeled: async () => [],
      issue: async () => ({ state: "open", labels: ["zero"] }),
      lastLabeled: async () => ({ actor: "owner", at: "2026-10-29T00:00:00Z" }),
      permission: async () => "admin",
      comment: async (number) => void comments.push({ repository, number }),
      comments: async () => [],
      ensureLabel: async () => false,
      createIssue: async () => ({ number: 0, url: "" }),
      addLabels: async () => {},
      close: async () => {},
    };
  };
  return { api, comments };
}

const jobsOf = (ctx: ReturnType<typeof twoLines>, line: string) => ctx.store.listJobs({ limit: -1 }).filter((j) => j.line === line);

describe("intake skips a paused line", () => {
  it("takes no GitHub issue and says nothing on it, and takes it once resumed", async () => {
    const ctx = twoLines({ issues: { label: "zero" } });
    pauseLine(ctx, "newoman");
    const gh = fakeIssues();
    await pollIssues(ctx, gh.api);
    expect(jobsOf(ctx, "newoman")).toHaveLength(0);
    expect(jobsOf(ctx, "otra")).toHaveLength(1);
    expect(gh.comments.filter((c) => c.repository === "kaelen/newoman")).toEqual([]);
    expect(ctx.store.getKv(intakeProblemKey("newoman"))).toBeUndefined();

    resumeLine(ctx, "newoman");
    await pollIssues(ctx, gh.api);
    expect(jobsOf(ctx, "newoman")).toHaveLength(1);
    expect(gh.comments.filter((c) => c.repository === "kaelen/newoman")).toHaveLength(1);
  });

  it("creates no job for a Dependabot alert", async () => {
    const ctx = twoLines();
    pauseLine(ctx, "newoman");
    const read: string[] = [];
    const api = (repository: string): AlertApi => ({
      openAlerts: async () => {
        read.push(repository);
        return [{ number: 3, ecosystem: "npm", package: "lodash", manifest: "package-lock.json", severity: "high", ghsa: "GHSA-3", summary: "Prototype pollution", url: `https://github.com/${repository}/security/dependabot/3`, fixed: "4.17.21" }];
      },
    });
    await pollSecurityAlerts(ctx, api);
    expect(read).toEqual(["kaelen/otra"]);
    expect(jobsOf(ctx, "newoman")).toHaveLength(0);
    expect(jobsOf(ctx, "otra")).toHaveLength(1);
  });

  it("does not read Linear or Jira for it", async () => {
    const linear = twoLines({ linear: { team: "ENG" } });
    pauseLine(linear, "newoman");
    const asked: string[] = [];
    await pollLinear(linear, (line) => void asked.push(line.name));
    expect(asked).toEqual(["otra"]);
    expect(linear.store.getKv(linearProblemKey("newoman"))).toBeUndefined();

    const jira = twoLines({ jira: { site: "https://acme.atlassian.net", project: "ABC" } });
    pauseLine(jira, "newoman");
    await pollJira(jira, () => undefined);
    expect(jira.store.getKv(jiraProblemKey("newoman"))).toBeUndefined();
    expect(jira.store.getKv(jiraProblemKey("otra"))).toBeDefined();
  });
});

describe("the night shift skips a paused line", () => {
  it("scout runs only for the active line", async () => {
    const ctx = twoLines();
    pauseLine(ctx, "newoman");
    const agents = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
    await scoutPass(ctx, agents.runner, at(3));
    expect(agents.calls.map((c) => c.line)).toEqual(["otra"]);
  });

  it("a paused line's queued request does not keep the night shift from the active line", async () => {
    const ctx = twoLines();
    pauseLine(ctx, "newoman");
    requestWork(ctx, { text: "espera", line: "newoman" });
    const scout = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
    await scoutPass(ctx, scout.runner, at(3));
    expect(scout.calls.map((c) => c.line)).toEqual(["otra"]);

    // Owner work of an active line still goes first.
    requestWork(ctx, { text: "primero", line: "otra" });
    const later = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
    await scoutPass(ctx, later.runner, at(3, 0, 30));
    expect(later.calls).toEqual([]);
  });

  it("research runs only for the active line", async () => {
    const ctx = twoLines({ stations: { research: { skills: ["investigar"] } } });
    pauseLine(ctx, "newoman");
    const agents = fakeAgents({ research: () => ({ output: { notes: [] } }) });
    await researchPass(ctx, agents.runner, at(3));
    expect(agents.calls.map((c) => c.line)).toEqual(["otra"]);
  });

  it("unjam does not diagnose it, at night or when urgent", async () => {
    const ctx = twoLines({}, at(3));
    for (const line of ["newoman", "otra"]) {
      const job = ctx.store.createJob({ line, kind: "request", request: "arreglar", budgetUsd: 1 });
      ctx.store.updateJob(job.id, { status: "failed", reason: "verify falló", attempt: 3, finishedAt: at(2, 0, 28).toISOString() });
    }
    pauseLine(ctx, "newoman");
    const agents = fakeAgents({ unjam: () => ({ output: { causes: [] } }) });
    await unjamPass(ctx, agents.runner, at(3));
    expect(agents.calls.map((c) => c.line)).toEqual(["otra"]);

    const urgent = twoLines({}, at(3));
    urgent.config.unjam = urgent.config.unjam === "off" ? "off" : { ...urgent.config.unjam, urgentAfterHours: 1 };
    for (const line of ["newoman", "otra"]) {
      const job = urgent.store.createJob({ line, kind: "request", request: "x", budgetUsd: 1 });
      urgent.store.updateJob(job.id, { status: "delivered", delivery: { mode: "pull-request", branch: `zero/${job.id}`, url: `https://github.com/kaelen/${line}/pull/1`, autoMerge: true } });
      urgent.store.setKv(mergeKey(job.id), JSON.stringify({ status: "blocked", why: "fallaron los checks", blockedSince: at(0).toISOString() }));
    }
    pauseLine(urgent, "newoman");
    requestWork(urgent, { text: "espera", line: "newoman" });
    const urgentAgents = fakeAgents({ unjam: () => ({ output: { causes: [] } }) });
    await urgentUnjamPass(urgent, urgentAgents.runner, at(3), { running: 0 });
    expect(urgentAgents.calls.map((c) => c.line)).toEqual(["otra"]);
  });

  it("refuses unjam and research asked for on demand for a paused line", () => {
    const ctx = twoLines();
    pauseLine(ctx, "newoman");
    expect(requestUnjam(ctx, "newoman", at(13))).toEqual({ ok: false, reason: expect.stringContaining("en pausa") });
    expect(requestInvestigation(ctx, "un tema", "newoman", at(13))).toEqual({ ok: false, reason: expect.stringContaining("en pausa") });
    expect(requestUnjam(ctx, "otra", at(13)).ok).toBe(true);
    expect(requestInvestigation(ctx, "un tema", "otra", at(13)).ok).toBe(true);
  });
});

describe("automatic merging skips a paused line", () => {
  it("neither merges nor refreshes its ready pull request until it resumes", async () => {
    const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "newoman", repo: gitRepo(), integrate: "pull-request", autoMerge: true }] });
    const job = ctx.store.createJob({ line: "newoman", kind: "request", request: "x", budgetUsd: 3 });
    await finalizeJob(ctx, job, "delivered", { delivery: { mode: "pull-request", branch: `zero/${job.id}`, url: "https://github.com/kaelen/newoman/pull/10", autoMerge: true } });
    let state: PullRequestState = { open: true, merged: false, mergeable: true, headSha: "abc" };
    const did: string[] = [];
    const api: MergeApi = {
      pullRequest: async () => state,
      checks: async () => [{ name: "check", done: true, ok: true }],
      merge: async (n) => {
        did.push(`merge #${n}`);
        state = { ...state, open: false, merged: true };
        return "merged-sha";
      },
      deleteBranch: async () => {},
      comment: async () => {},
      behind: async () => true,
      updateBranch: async (n) => void did.push(`update #${n}`),
    };
    pauseLine(ctx, "newoman");
    await pollMerges(ctx, () => api);
    expect(did).toEqual([]);

    resumeLine(ctx, "newoman");
    await pollMerges(ctx, () => api);
    expect(did.length).toBeGreaterThan(0);
  });
});
