import { afterEach, describe, expect, it } from "vitest";
import { mergeKey, pollMerges, readMergeState, type MergeApi } from "../src/line/automerge.js";
import { finalizeJob } from "../src/line/finish.js";
import { readKvJson } from "../src/state/kv.js";
import { cleanup, gitRepo, testFactory } from "./helpers.js";

afterEach(cleanup);

describe("readKvJson", () => {
  it("reads missing, valid and corrupt values without throwing", () => {
    const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [] });
    expect(readKvJson(ctx.store, "nope")).toBeUndefined();
    ctx.store.setKv("ok", JSON.stringify({ a: 1 }));
    expect(readKvJson(ctx.store, "ok")).toEqual({ a: 1 });
    ctx.store.setKv("bad", "{not json");
    expect(readKvJson(ctx.store, "bad")).toBeUndefined();
    ctx.store.setKv("empty", "");
    expect(readKvJson(ctx.store, "empty")).toBeUndefined();
  });
});

describe("pollMerges with a corrupt merge state", () => {
  it("keeps processing the other pull requests", async () => {
    const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo: gitRepo(), integrate: "pull-request", autoMerge: true }] });
    const merged: number[] = [];
    const jobs = [];
    for (const n of [10, 11]) {
      const job = ctx.store.createJob({ line: "demo", kind: "request", request: "x", budgetUsd: 3 });
      await finalizeJob(ctx, job, "delivered", { delivery: { mode: "pull-request", branch: `zero/${job.id}`, url: `https://github.com/kaelen/demo/pull/${n}`, autoMerge: true } });
      jobs.push(job);
    }
    ctx.store.setKv(mergeKey(jobs[0]!.id), "{corrupt");
    expect(readMergeState(ctx.store, jobs[0]!.id)).toBeUndefined();
    const api: MergeApi = {
      pullRequest: async () => ({ open: true, merged: false, mergeable: true, headSha: "abc" }),
      checks: async () => [{ name: "check", done: true, ok: true }],
      merge: async (n) => {
        merged.push(n);
        return "sha";
      },
      deleteBranch: async () => {},
      comment: async () => {},
    };
    await expect(pollMerges(ctx, () => api)).resolves.not.toThrow();
    expect(merged).toContain(11);
  });
});
