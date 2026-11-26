import { afterEach, describe, expect, it } from "vitest";
import { FactorySchema, parseFactory } from "../src/config.js";
import { formatMerge } from "../src/format.js";
import { mergeRequested, pollMerges, type Check, type MergeApi, type PullRequestState } from "../src/line/automerge.js";
import { finalizeJob } from "../src/line/finish.js";
import { cleanup, gitRepo, testFactory } from "./helpers.js";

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

async function deliveredJob(deploy: boolean) {
  const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo: gitRepo(), integrate: "pull-request", autoMerge: true, ...(deploy && { deploy: { workflows: ["deploy.yml"] } }) }] });
  const job = ctx.store.createJob({ line: "demo", kind: "request", request: "x", budgetUsd: 3, source: { kind: "github-issue", repository: "kaelen/demo", number: 7, url: "u" } });
  const url = "https://github.com/kaelen/demo/pull/10";
  const done = await finalizeJob(ctx, job, "delivered", { delivery: { mode: "pull-request", branch: `zero/${job.id}`, url, autoMerge: true } });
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
});
