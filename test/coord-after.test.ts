import { afterEach, describe, expect, it } from "vitest";
import { requestWork } from "../src/app.js";
import { coordPass, PROBE_KEY } from "../src/coord/pass.js";
import { claimJob, claimRef, memoryCoord, queueRef, readClaimOf, releaseJob } from "../src/coord/protocol.js";
import { runDaemon } from "../src/daemon.js";
import { waitingFor } from "../src/line/after.js";
import { dependencyPass } from "../src/line/after-pass.js";
import type { MergeApi, PullRequestState } from "../src/line/automerge.js";
import { LOST_TO_ANOTHER } from "../src/line/finish.js";
import type { Dependency, Job } from "../src/state/store.js";
import { cleanup, fakeAgents, gitIn, gitRepo, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const REPOSITORY = "me/zero-coord";
const passes = `node -e "process.exit(0)"`;
const URL = "https://github.com/kaelen/demo/pull/12";
const other = { id: "otra", name: "mac" };
const on = (job: Job): Dependency => ({ kind: "job", id: job.id });

function factory(machine: string, integrate = "branch") {
  const ctx = testFactory({ level: "L3", isolation: "worktree", distributed: { repository: REPOSITORY, machine }, lines: [{ name: "demo", repo: gitRepo(), verify: [passes], integrate }] });
  ctx.store.setKv(PROBE_KEY, JSON.stringify({ repository: REPOSITORY, at: new Date().toISOString(), ok: true }));
  return ctx;
}

type Factory = ReturnType<typeof factory>;

const pass = (ctx: Factory, api: ReturnType<typeof memoryCoord>) => coordPass(ctx, api, undefined, new Date());
const add = (ctx: Factory, after?: Dependency[]) => requestWork(ctx, { text: "pedido" }, after).job;

/** GitHub answering the one pull request with what `pr` holds now. */
const github = (pr: Partial<PullRequestState>) => () =>
  ({ pullRequest: async () => ({ open: true, merged: false, mergeable: true, headSha: "a".repeat(40), base: "main", ...pr }) }) as unknown as MergeApi;

/** A dependency published by A that another machine takes and ends, and A's dependent on it. */
async function endedThere(status: string, delivery?: { url?: string; commit?: string }) {
  const api = memoryCoord();
  const a = factory("pc-a");
  const dep = add(a);
  const held = add(a, [on(dep)]);
  await pass(a, api);
  await claimJob(api, dep.id, other, new Date());
  await releaseJob(api, dep.id, other, status, new Date(), delivery);
  await pass(a, api);
  return { api, a, dep, held, get: () => a.store.getJob(held.id)! };
}

describe("held jobs in a distributed factory", () => {
  it("are not published, nor imported by another machine, until what they wait for is met", async () => {
    const api = memoryCoord();
    const a = factory("pc-a");
    const b = factory("pc-b");
    const dep = add(a);
    const held = add(a, [on(dep)]);
    await pass(a, api);
    await pass(b, api);
    expect(api.refs.has(queueRef(dep.id))).toBe(true);
    expect(api.refs.has(queueRef(held.id))).toBe(false);
    expect(b.store.getJob(held.id)).toBeUndefined();

    a.store.updateJob(held.id, { after: [{ ...on(dep), done: "merged" }] });
    await pass(a, api);
    await pass(b, api);
    expect(api.refs.has(queueRef(held.id))).toBe(true);
    expect(b.store.getJob(held.id)).toMatchObject({ status: "queued" });
  });
});

describe("the closing record", () => {
  it("carries the pull request and commit of what the daemon delivered", async () => {
    const api = memoryCoord();
    const a = factory("pc-a", "merge");
    const job = add(a);
    const agents = fakeAgents({ build: (req) => void writeTree(req.cwd, { "src/x.ts": "ok" }) });
    await runDaemon(a, { once: true, pollMs: 10, agentRunner: () => agents.runner, coord: () => api });
    expect(a.store.getJob(job.id)?.status).toBe("delivered");
    expect(a.store.getJob(job.id)!.delivery?.commit).toBeTruthy();
    expect(await readClaimOf(api, job.id)).toMatchObject({ released: true, status: "delivered", commit: a.store.getJob(job.id)!.delivery!.commit });
  });

  it("drops a URL or commit that does not read, keeping the claim", async () => {
    const api = memoryCoord();
    const record = { job: "j1", machine: "otra", name: "mac", at: new Date().toISOString(), released: true, status: "delivered", url: "https://evil.example/pull/1", commit: "--all" };
    api.refs.set(claimRef("j1"), { name: claimRef("j1"), sha: "1".repeat(40), data: JSON.stringify(record) });
    const claim = await readClaimOf(api, "j1");
    expect(claim).toMatchObject({ status: "delivered" });
    expect(claim).not.toHaveProperty("url");
    expect(claim).not.toHaveProperty("commit");
  });
});

describe("dependencies that ended on another machine", () => {
  it("is met once its pull request is merged, and keeps waiting while it is open", async () => {
    const f = await endedThere("delivered", { url: URL });
    await dependencyPass(f.a, github({}));
    expect(f.get()).toMatchObject({ status: "queued" });
    expect(f.get().after![0]!.done).toBeUndefined();
    const commit = gitIn(f.a.config.lines[0]!.repo, "rev-parse", "HEAD");
    await dependencyPass(f.a, github({ open: false, merged: true, mergeCommitSha: commit }));
    expect(f.get().after![0]!.done).toBe("merged");
    await pass(f.a, f.api);
    expect(f.api.refs.has(queueRef(f.held.id))).toBe(true);
  });

  it("is met by a merge commit that is in the base", async () => {
    const api = memoryCoord();
    const a = factory("pc-a");
    const dep = add(a);
    const held = add(a, [on(dep)]);
    await claimJob(api, dep.id, other, new Date());
    await releaseJob(api, dep.id, other, "delivered", new Date(), { commit: gitIn(a.config.lines[0]!.repo, "rev-parse", "HEAD") });
    await pass(a, api);
    await dependencyPass(a);
    expect(a.store.getJob(held.id)!.after![0]!.done).toBe("merged");
  });

  it("keeps waiting, and says so, when the record has no delivery data", async () => {
    const f = await endedThere("delivered");
    await dependencyPass(f.a, github({}));
    expect(f.get().status).toBe("queued");
    expect(waitingFor(f.get())).toContain("no puedo comprobar");
  });

  it("asks when it failed there", async () => {
    const f = await endedThere("failed");
    await dependencyPass(f.a, github({}));
    expect(f.get()).toMatchObject({ status: "waiting", question: { kind: "dependency" } });
  });

  it("judges a copy another machine took over by that machine's closing record", async () => {
    const api = memoryCoord();
    const a = factory("pc-a");
    const dep = add(a);
    const held = add(a, [on(dep)]);
    a.store.finishJob(dep.id, "stopped", { reason: LOST_TO_ANOTHER });
    await claimJob(api, dep.id, other, new Date());
    await pass(a, api);
    await dependencyPass(a, github({}));
    expect(a.store.getJob(held.id)).toMatchObject({ status: "queued" });

    await releaseJob(api, dep.id, other, "delivered", new Date(), { url: URL });
    await pass(a, api);
    await dependencyPass(a, github({ open: false }));
    expect(a.store.getJob(held.id)).toMatchObject({ status: "waiting", question: { kind: "dependency" } });
  });

  it("follows the job that took the same request over", async () => {
    const api = memoryCoord();
    const a = factory("pc-a");
    const b = factory("pc-b");
    const source = { kind: "github-issue" as const, repository: "kaelen/demo", number: 7, url: "https://github.com/kaelen/demo/issues/7" };
    const first = requestWork(a, { text: "Issue #7", source }).job;
    const second = requestWork(b, { text: "Issue #7", source }).job;
    const held = add(b, [on(second)]);
    await pass(a, api);
    await pass(b, api);
    expect(b.store.getJob(second.id)?.status).toBe("stopped");
    await claimJob(api, first.id, other, new Date());
    await releaseJob(api, first.id, other, "delivered", new Date(), { url: URL });
    await pass(b, api);
    await dependencyPass(b, github({ open: false, merged: true, mergeCommitSha: gitIn(b.config.lines[0]!.repo, "rev-parse", "HEAD") }));
    expect(b.store.getJob(held.id)!.after![0]!.done).toBe("merged");
  });
});
