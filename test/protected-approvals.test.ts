import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { answer, requestWork, setProtectedApproval, type FactoryContext } from "../src/app.js";
import { parseFactory } from "../src/config.js";
import { createZeroMcpServer } from "../src/mcp/server.js";
import { runJob } from "../src/line/runner.js";
import { standingApprovedPaths } from "../src/line/verify.js";
import { cleanup, fakeAgents, gitRepo, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const base = (extra = "") => `lines:\n  - name: api\n    repo: /work/api\n${extra}`;
const passes = `node -e "process.exit(0)"`;

describe("protectedApprovals schema", () => {
  it("defaults to empty and takes globs", () => {
    expect(parseFactory(base()).lines[0]!.protectedApprovals).toEqual([]);
    expect(parseFactory(base(`    protectedApprovals: ['.github/workflows/**']\n`)).lines[0]!.protectedApprovals).toEqual([".github/workflows/**"]);
  });

  it("rejects non-string entries", () => {
    expect(() => parseFactory(base(`    protectedApprovals: [1]\n`))).toThrow();
  });
});

describe("standingApprovedPaths", () => {
  it("splits covered paths by glob from the rest", () => {
    const r = standingApprovedPaths([".github/workflows/ci.yml", ".env"], [".github/workflows/**"]);
    expect(r.approved).toEqual([{ glob: ".github/workflows/**", paths: [".github/workflows/ci.yml"] }]);
    expect(r.left).toEqual([".env"]);
    expect(standingApprovedPaths([".github/workflows/ci.yml"]).left).toEqual([".github/workflows/ci.yml"]);
  });
});

describe("terminal edit", () => {
  it("adds and removes a glob, refusing an empty one", async () => {
    const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "api", repo: gitRepo(), verify: [passes] }] });
    await setProtectedApproval(ctx, "api", ".github/workflows/**", "add");
    expect(ctx.config.lines[0]!.protectedApprovals).toEqual([".github/workflows/**"]);
    expect(readFileSync(ctx.home.config, "utf8")).toContain(".github/workflows/**");
    await expect(setProtectedApproval(ctx, "api", "  ", "add")).rejects.toThrow();
    await setProtectedApproval(ctx, "api", ".github/workflows/**", "remove");
    expect(ctx.config.lines[0]!.protectedApprovals).toEqual([]);
  });
});

describe("in the line", () => {
  const setup = (approvals: string[]) => {
    const ctx = testFactory({ level: "L2", isolation: "worktree", limits: { usdPerJob: 3 }, lines: [{ name: "demo", repo: gitRepo(), verify: [passes], protectedApprovals: approvals }] });
    return ctx;
  };
  const run = (ctx: FactoryContext, files: Record<string, string>) => {
    const agents = fakeAgents({ build: (req) => void writeTree(req.cwd, files) });
    const { job } = requestWork(ctx, { text: "health + ci" });
    return runJob(job.id, { ...ctx, runAgent: agents.runner });
  };

  it("asks without a standing approval", async () => {
    const waiting = await run(setup([]), { ".github/workflows/ci.yml": "on: push\n", "src/health.ts": "ok" });
    expect(waiting.question).toMatchObject({ kind: "protected-path", data: { paths: [".github/workflows/ci.yml"] } });
  });

  it("asks only for the path no glob covers, and records the approved one", async () => {
    const ctx = setup([".github/workflows/**"]);
    const waiting = await run(ctx, { ".github/workflows/ci.yml": "on: push\n", ".env": "A=1\n", "src/health.ts": "ok" });
    expect(waiting.question).toMatchObject({ kind: "protected-path", data: { paths: [".env"] } });
    const span = ctx.store.spansForJob(waiting.id).find((x) => x.name === "zero.protected.standing");
    expect(JSON.stringify(span?.attrs)).toContain(".github/workflows/ci.yml");
    expect(JSON.stringify(span?.attrs)).toContain(".github/workflows/**");
  });

  it("goes on without asking and lists the paths in the report", async () => {
    const ctx = setup([".github/workflows/**"]);
    const done = await run(ctx, { ".github/workflows/ci.yml": "on: push\n", "src/health.ts": "ok" });
    expect(done.question ?? null).toBeNull();
    expect(done.status).toBe("delivered");
    const posts = JSON.stringify(await ctx.townhall.recall({ line: "demo", kinds: ["run"] }));
    expect(posts).toContain(".github/workflows/ci.yml");
  });

  it("approving from the chat leaves the line's approvals alone", async () => {
    const ctx = setup([]);
    const waiting = await run(ctx, { ".github/workflows/ci.yml": "on: push\n", "src/health.ts": "ok" });
    await answer(ctx, waiting.id, "approve");
    expect(ctx.store.getJob(waiting.id)!.approvals.protectedPaths).toEqual([".github/workflows/ci.yml"]);
    expect(ctx.config.lines[0]!.protectedApprovals).toEqual([]);
  });
});

describe("the chat", () => {
  it("has no tool that accepts protectedApprovals", async () => {
    const ctx = setupCtx();
    const server = createZeroMcpServer(ctx.home, { autoStart: false, stationWaitMs: 0 });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(b);
    const { tools } = await client.listTools();
    await client.close();
    expect(tools.length).toBeGreaterThan(0);
    for (const t of tools) expect(JSON.stringify(t.inputSchema)).not.toMatch(/protectedApprovals/i);
  });
});

function setupCtx() {
  return testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo: gitRepo(), verify: [passes] }] });
}
