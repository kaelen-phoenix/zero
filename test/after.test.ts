import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { factoryStatus, jobText, requestsView, requestWithDependencies, requestWork, type FactoryContext } from "../src/app.js";
import { formatRequest, formatStatus } from "../src/format.js";
import { cycleError, parseDependencies } from "../src/line/after.js";
import type { MergeApi, PullRequestState } from "../src/line/automerge.js";
import { createZeroMcpServer } from "../src/mcp/server.js";
import { jobPage, overviewPage, requestsPage } from "../src/panel/html.js";
import { cleanup, gitIn, gitRepo, testFactory } from "./helpers.js";

afterEach(() => {
  vi.unstubAllEnvs();
  return cleanup();
});

function factory() {
  const repo = gitRepo();
  gitIn(repo, "remote", "add", "origin", "https://github.com/kaelen/demo.git");
  return testFactory({ lines: [{ name: "demo", repo }] });
}

/** GitHub with pull requests #12 and #13 of `main`, #14 of another base and nothing else. */
function github(): () => Pick<MergeApi, "pullRequest"> | undefined {
  const pr = (base: string): PullRequestState => ({ open: true, merged: false, mergeable: true, headSha: "a".repeat(40), base });
  const prs: Record<number, PullRequestState> = { 12: pr("main"), 13: pr("main"), 14: pr("release") };
  return () =>
    ({
      pullRequest: async (n: number) => {
        if (!prs[n]) throw Object.assign(new Error("Not Found"), { status: 404 });
        return prs[n];
      },
    }) as unknown as Pick<MergeApi, "pullRequest">;
}

const ask = (ctx: FactoryContext, after: string[], api = github()) => requestWithDependencies(ctx, { text: "segundo paso" }, after, api);
const first = (ctx: FactoryContext) => requestWork(ctx, { text: "primer paso" }).job;
const jobs = (ctx: FactoryContext) => ctx.store.listJobs({ limit: -1 });

describe("declaring dependencies", () => {
  it("keeps a job and a pull request, once each, and says what it waits for", async () => {
    const ctx = factory();
    const a = first(ctx);
    const r = await ask(ctx, [`${a.id},#12`, "https://github.com/Kaelen/Demo/pull/12", a.id]);
    if (!("job" in r)) throw new Error("expected a local job");
    expect(ctx.store.getJob(r.job.id)).toMatchObject({
      status: "queued",
      after: [
        { kind: "job", id: a.id },
        { kind: "pr", repository: "kaelen/demo", number: 12, url: "https://github.com/kaelen/demo/pull/12" },
      ],
    });
    expect(formatRequest(r)).toContain(`espera a ${a.id} y #12`);
  });

  it("creates a job as before without dependencies", async () => {
    const ctx = factory();
    const r = await ask(ctx, []);
    if (!("job" in r)) throw new Error("expected a local job");
    expect(r.job.after).toBeUndefined();
    expect(formatRequest(r)).not.toContain("espera a");
  });

  it("is taken by zero_request", async () => {
    const ctx = factory();
    const a = first(ctx);
    const server = createZeroMcpServer(ctx.home, { autoStart: false });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(clientSide);
    const r = await client.callTool({ name: "zero_request", arguments: { text: "segundo paso", after: [a.id] } });
    expect(JSON.stringify(r.content)).toContain(`espera a ${a.id}`);
    expect(jobs(ctx).at(-1)!.after).toEqual([{ kind: "job", id: a.id }]);
    await client.close();
  });
});

describe("refusing invalid dependencies", () => {
  it.each([
    ["ffffffff", /No existe el trabajo ffffffff/],
    ["#999", /#999/],
    ["#14", /release.*no a main/],
    ["mañana", /No entiendo la dependencia "mañana"/],
    ["https://github.com/otro/repo/pull/3", /otro repositorio|no es de kaelen\/demo/],
    [" , ", /vacía/],
  ])("refuses %s and creates nothing", async (value, message) => {
    const ctx = factory();
    await expect(ask(ctx, [value])).rejects.toThrow(message);
    expect(jobs(ctx)).toEqual([]);
  });

  it("refuses a pull request it cannot check", async () => {
    const ctx = factory();
    await expect(ask(ctx, ["#12"], () => undefined)).rejects.toThrow(/No puedo comprobar el pull request #12/);
    const local = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    await expect(ask(local, ["#12"])).rejects.toThrow(/No puedo comprobar el pull request #12/);
    expect([...jobs(ctx), ...jobs(local)]).toEqual([]);
  });

  it("names an indirect cycle and accepts a diamond", () => {
    const graph = (edges: Record<string, string[]>) => (id: string) => edges[id] ?? [];
    expect(cycleError("A", graph({ A: ["B"], B: ["C"], C: ["A"] }))).toContain("A → B → C → A");
    expect(cycleError("A", graph({ A: ["A"] }))).toContain("A → A");
    expect(cycleError("D", graph({ D: ["B", "C"], B: ["A"], C: ["A"] }))).toBeUndefined();
  });

  it("parses the forms it takes", () => {
    expect(parseDependencies(["0a1b2c3d, #7"])).toEqual([{ job: "0a1b2c3d" }, { number: 7 }]);
  });
});

describe("showing the wait", () => {
  it("says it in the status, the detail and the panel, naming only what is pending", async () => {
    const ctx = factory();
    const a = first(ctx);
    const r = await ask(ctx, [a.id, "#12"]);
    if (!("job" in r)) throw new Error("expected a local job");
    const id = r.job.id;
    const views = () => [
      formatStatus(factoryStatus(ctx)),
      jobText(ctx, id),
      overviewPage(factoryStatus(ctx), ["demo"], "n"),
      jobPage(ctx.store.getJob(id)!, "", "n"),
      requestsPage(requestsView(ctx), "n"),
    ];
    for (const text of views()) expect(text).toContain(`espera a ${a.id} y #12`);
    const [dep, pr] = ctx.store.getJob(id)!.after!;
    ctx.store.updateJob(id, { after: [{ ...dep!, done: "merged" }, pr!] });
    for (const text of views()) {
      expect(text).toContain("espera a #12");
      expect(text).not.toContain(`espera a ${a.id}`);
    }
  });
});
