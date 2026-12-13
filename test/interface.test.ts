import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { factoryStatus, requestWork, stop } from "../src/app.js";
import { formatStatus } from "../src/format.js";
import { installClaude, manualInstructions, serverCommand } from "../src/install.js";
import { linePaused } from "../src/line-pause.js";
import { createZeroMcpServer } from "../src/mcp/server.js";
import { cleanup, gitRepo, tempDir, testFactory } from "./helpers.js";

afterEach(cleanup);

async function connect(ctx: ReturnType<typeof testFactory>) {
  const server = createZeroMcpServer(ctx.home, { autoStart: false });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(clientSide);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
    return { text: r.content[0]!.text, isError: r.isError ?? false };
  };
  return { client, call };
}

describe("chat interface (MCP)", () => {
  it("offers the factory's tools", async () => {
    const { client } = await connect(testFactory({ lines: [{ name: "demo", repo: gitRepo() }] }));
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(["zero_answer", "zero_briefing", "zero_discard", "zero_egress", "zero_egress_block", "zero_investigate", "zero_line_archive", "zero_line_pause", "zero_line_resume", "zero_lines", "zero_merge", "zero_monthly_report", "zero_package_run", "zero_package_upload", "zero_proposal_decide", "zero_proposals", "zero_repo_create", "zero_request", "zero_research", "zero_research_request", "zero_resume", "zero_session", "zero_status", "zero_stop", "zero_trace", "zero_unjam", "zero_update"]);
  });

  it("lists and decides scout proposals", async () => {
    const ctx = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    const { call } = await connect(ctx);
    const p = ctx.store.createProposal({ line: "demo", title: "Cubrir egress", why: "falla", change: "tests", estimatedUsd: 0.5, paths: [] });
    expect((await call("zero_proposals", {})).text).toContain(`${p.id} · demo · Cubrir egress`);
    expect((await call("zero_proposal_decide", { id: p.id, decision: "reject", note: "no hace falta" })).text).toContain("rechazada");
    expect(ctx.store.getProposal(p.id)).toMatchObject({ status: "rejected", note: "no hace falta" });
    expect(await call("zero_proposal_decide", { id: p.id, decision: "approve" })).toMatchObject({ isError: true, text: expect.stringContaining("ya fue rechazada") });
    expect(ctx.store.listJobs()).toHaveLength(0);
  });

  it("queues a request and answers at once", async () => {
    const ctx = testFactory({ level: "L2", lines: [{ name: "demo", repo: gitRepo() }] });
    const { call } = await connect(ctx);
    const r = await call("zero_request", { text: "agregá un login con Google" });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/Pedido anotado: trabajo [0-9a-f]{8} en la línea "demo"/);
    expect(ctx.store.listJobs({ status: ["queued"] })).toHaveLength(1);
    expect((await call("zero_status")).text).toContain("En cola:");
  });

  it("explains errors instead of failing", async () => {
    const ctx = testFactory({ lines: [{ name: "a", repo: gitRepo() }, { name: "b", repo: gitRepo() }] });
    const { call } = await connect(ctx);
    const ambiguous = await call("zero_request", { text: "algo" });
    expect(ambiguous).toMatchObject({ isError: true, text: expect.stringContaining("Hay varias líneas") });
    const job = requestWork(ctx, { text: "x", line: "a" }).job;
    expect(await call("zero_answer", { job: job.id, decision: "approve" })).toMatchObject({ isError: true, text: expect.stringContaining("no está esperando") });
  });

  it("stops a job and the whole factory", async () => {
    const ctx = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    const { call } = await connect(ctx);
    const job = requestWork(ctx, { text: "x" }).job;
    expect((await call("zero_stop", { job: job.id })).text).toContain("Estado: detenido");
    expect((await call("zero_stop")).text).toContain("Fábrica detenida");
    expect(factoryStatus(ctx).andon).toBe(true);
  });

  it("pauses and resumes a line", async () => {
    const ctx = testFactory({ lines: [{ name: "newoman", repo: gitRepo() }] });
    const { call } = await connect(ctx);
    expect((await call("zero_line_pause", { line: "newoman" })).text).toContain("Línea newoman en pausa");
    expect(linePaused(ctx.store, "newoman")).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect((await call("zero_line_pause", { line: "newoman" })).text).toContain("ya estaba en pausa");
    expect(await call("zero_line_pause", { line: "no-existe" })).toMatchObject({ isError: true, text: expect.stringContaining("newoman") });
    expect((await call("zero_line_resume", { line: "newoman" })).text).toContain("Línea newoman reanudada");
    expect(linePaused(ctx.store, "newoman")).toBeUndefined();
  });

  it("reports the same numbers as the CLI", async () => {
    const ctx = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    const { call } = await connect(ctx);
    requestWork(ctx, { text: "x" });
    expect((await call("zero_status")).text).toBe(formatStatus(factoryStatus(ctx)));
  });
});

describe("factory operations", () => {
  it("asks the daemon to stop a running job instead of killing it here", async () => {
    const ctx = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    const job = requestWork(ctx, { text: "x" }).job;
    ctx.store.updateJob(job.id, { status: "running" });
    const r = await stop(ctx, job.id);
    expect(r.job).toMatchObject({ status: "running", stopRequested: true });
  });

  it("rejects empty requests", () => {
    const ctx = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    expect(() => requestWork(ctx, { text: "  " })).toThrow(/vacío/);
  });
});

describe("zero install", () => {
  const cmd = { command: "node", args: ["/zero/dist/cli.js", "mcp"], env: {} };

  it("registers zero in Claude Code once", () => {
    const calls: string[][] = [];
    const exec = (_bin: string, args: string[]) => (calls.push(args), { status: args[1] === "get" ? 1 : 0, output: "" });
    expect(installClaude(cmd, exec).status).toBe("installed");
    expect(calls[1]).toEqual(["mcp", "add", "--scope", "user", "zero", "--", "node", "/zero/dist/cli.js", "mcp"]);
    expect(installClaude(cmd, () => ({ status: 0, output: "" })).status).toBe("already");
  });

  it("prints configuration for clients it cannot verify", () => {
    const [codex, opencode, antigravity, cursor] = manualInstructions({ ...cmd, env: { ZERO_HOME: "/f" } });
    expect(codex!.detail).toContain("integrations/codex");
    expect(opencode!.detail).toContain("integrations/opencode");
    expect(antigravity).toMatchObject({ client: "Antigravity", status: "manual" });
    expect(antigravity!.detail).toContain("integrations/antigravity");
    expect(cursor).toMatchObject({ client: "Cursor", status: "manual" });
    expect(cursor!.detail).toContain("integrations/cursor");
    expect(codex!.detail).toContain('[mcp_servers.zero]\ncommand = "node"\nargs = ["/zero/dist/cli.js", "mcp"]\nenv = { ZERO_HOME = "/f" }');
    expect(JSON.parse(opencode!.detail.slice(opencode!.detail.indexOf("{")))).toEqual({
      mcp: { zero: { type: "local", command: ["node", "/zero/dist/cli.js", "mcp"], enabled: true, environment: { ZERO_HOME: "/f" } } },
    });
  });

  it("pins ZERO_HOME only when it is not the default", () => {
    const ctx = testFactory({});
    expect(serverCommand(ctx.home, "/cli.js").env).toEqual({ ZERO_HOME: ctx.home.root });
  });
});

describe("zero secret (CLI)", () => {
  const cli = (args: string[], home: string) =>
    spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], { encoding: "utf8", env: { ...process.env, ZERO_HOME: home }, input: "" });

  it("refuses a value passed as an argument", () => {
    const r = cli(["secret", "set", "OPENAI_API_KEY", "sk-should-not-be-here"], tempDir());
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/No pases el valor como argumento/);
  });

  it("lists names only", () => {
    const home = tempDir();
    writeFileSync(join(home, "secrets.json"), JSON.stringify(["CLAUDE_CODE_OAUTH_TOKEN"]));
    const r = cli(["secret", "list"], home);
    expect(r.stdout.trim()).toBe("CLAUDE_CODE_OAUTH_TOKEN");
  });
});

describe("a removed command (CLI)", () => {
  const cli = (args: string[], home: string) =>
    spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], { encoding: "utf8", env: { ...process.env, ZERO_HOME: home }, input: "" });

  it("treats zero social like any unknown command, without touching the state", () => {
    const ctx = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    const unknown = cli(["inexistente"], ctx.home.root);
    const r = cli(["social", "status"], ctx.home.root);
    expect(r.status).toBe(unknown.status);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe(unknown.stdout);
    expect(ctx.store.getKv("social:paused")).toBeUndefined();
    expect(ctx.store.listJobs()).toEqual([]);
  });

  it("is not in the help, and neither is the station", () => {
    const { stdout } = cli(["help"], tempDir());
    expect(stdout).toContain("zero status");
    expect(stdout).not.toContain("zero social");
    expect(stdout).not.toContain("community");
  });
});

describe("zero proposals (CLI)", () => {
  const cli = (args: string[], home: string) =>
    spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], { encoding: "utf8", env: { ...process.env, ZERO_HOME: home }, input: "" });

  it("lists pending proposals and rejects one with a note", () => {
    const ctx = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    const p = ctx.store.createProposal({ line: "demo", title: "Cubrir egress", why: "falla", change: "tests", estimatedUsd: 0.5, paths: [] });
    const list = cli(["proposals"], ctx.home.root);
    expect(list.stdout).toContain(`${p.id} · demo · Cubrir egress (costo estimado $0.50)`);
    const r = cli(["proposals", "reject", p.id, "--note", "motivo"], ctx.home.root);
    expect(r.status).toBe(0);
    expect(ctx.store.getProposal(p.id)).toMatchObject({ status: "rejected", note: "motivo" });
  });
});

describe("zero install points to the adapters", () => {
  it("reports the integrations folder of every client", async () => {
    const { install } = await import("../src/install.js");
    const ctx = testFactory({});
    const entry = join(tempDir("zero-entry-"), "cli.js");
    writeFileSync(entry, "");
    const reports = install(ctx.home, { entry, isAvailable: () => true, exec: () => ({ status: 0, output: "" }) });
    expect(reports.map((r) => r.client)).toEqual(["Claude Code", "Codex", "OpenCode", "Antigravity", "Cursor"]);
    expect(reports[0]!.status).toBe("already");
    for (const [i, dir] of [[1, "codex"], [2, "opencode"], [3, "antigravity"], [4, "cursor"]] as const) expect(reports[i]!.detail).toContain(`integrations/${dir}`);
  });
});
