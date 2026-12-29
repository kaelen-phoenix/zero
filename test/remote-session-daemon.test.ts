import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { briefing, factoryStatus, remoteSessionText, setRemoteSession, type FactoryContext } from "../src/app.js";
import { MACHINES_KEY } from "../src/coord/pass.js";
import { heartbeat, listMachines, memoryCoord, type CoordApi } from "../src/coord/protocol.js";
import { runDaemon } from "../src/daemon.js";
import { formatStatus, jamLine } from "../src/format.js";
import { machineIdentity } from "../src/machine.js";
import { createZeroMcpServer } from "../src/mcp/server.js";
import type { RemoteClient, RemoteHandle, RemoteStartResult } from "../src/remote-session/client.js";
import { remoteDaemonPark, remoteDaemonPass } from "../src/remote-session/pass.js";
import { MAX_ATTEMPTS, readRemoteState, REMOTE_STATE_KEY } from "../src/remote-session/supervisor.js";
import { cleanup, testFactory } from "./helpers.js";

afterEach(cleanup);

const TOKEN = "sk-ant-oat01-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const caps = { platform: "linux" as const, box: false, engines: [], leases: true as const };
const T0 = Date.parse("2026-03-01T10:00:00Z");

function simulated(over: { results?: RemoteStartResult[]; existing?: RemoteHandle } = {}) {
  const calls = { start: [] as unknown[], stop: [] as unknown[] };
  const sim = { alive: true, results: over.results ?? [], existing: over.existing };
  let pid = 100;
  const client: RemoteClient = {
    id: "claude-code",
    label: "Simulado",
    loginHint: "volvé a iniciar sesión en Claude Code",
    start: async (o) => {
      calls.start.push(o);
      return sim.results.shift() ?? { ok: true, handle: { pid: ++pid } };
    },
    isAlive: async () => sim.alive,
    connected: async () => sim.alive,
    detect: async () => sim.existing,
    stop: async (h) => void calls.stop.push(h),
    describeConnect: (o) => `sesión «${o.name}»`,
  };
  return { client, calls, sim };
}

const remote = (extra: Record<string, unknown> = {}) => ({ client: "claude-code", cwd: "/srv/x", name: "casa", checkMinutes: 5, ...extra });
const factory = (extra: Record<string, unknown> = {}, definition: Record<string, unknown> = {}) => testFactory({ isolation: "worktree", level: "L2", remoteSession: remote(extra), ...definition });
const at = (minutes: number) => new Date(T0 + minutes * 60_000);

describe("remote session daemon pass", () => {
  it("does nothing without the block", async () => {
    const ctx = testFactory({ isolation: "worktree", level: "L2" });
    const s = simulated();
    await remoteDaemonPass(ctx, { now: at(0), client: s.client, defaultCwd: "/x" });
    expect(s.calls.start).toEqual([]);
    expect(ctx.store.getKv(REMOTE_STATE_KEY)).toBeUndefined();
    expect(factoryStatus(ctx).remote).toBeUndefined();
    expect(formatStatus(factoryStatus(ctx))).not.toContain("Sesión remota");
  });

  it("starts once on the first pass with the configured cwd and name", async () => {
    const ctx = factory();
    const s = simulated();
    await remoteDaemonPass(ctx, { now: at(0), client: s.client, defaultCwd: "/x" });
    await remoteDaemonPass(ctx, { now: at(1), client: s.client, defaultCwd: "/x" });
    expect(s.calls.start).toEqual([{ cwd: "/srv/x", name: "casa" }]);
    expect(readRemoteState(ctx.store)).toMatchObject({ status: "running", startedAt: at(0).toISOString() });
  });

  it("runs from the daemon loop and parks the child on shutdown", async () => {
    const ctx = factory();
    const s = simulated();
    await runDaemon(ctx, { once: true, pollMs: 10, remoteClient: s.client });
    expect(s.calls.start).toHaveLength(1);
    await remoteDaemonPark(ctx, s.client);
    expect(s.calls.stop).toHaveLength(1);
    expect(readRemoteState(ctx.store)?.status).toBe("down");
    await remoteDaemonPass(ctx, { now: at(10), client: s.client, defaultCwd: "/x" });
    expect(s.calls.start).toHaveLength(2);
  });

  it("never leaves a token in the state", async () => {
    const ctx = factory();
    const s = simulated({ results: [{ ok: false, reason: `falló con ${TOKEN}` }] });
    await remoteDaemonPass(ctx, { now: at(0), client: s.client, defaultCwd: "/x" });
    expect(JSON.stringify(ctx.store.getKv(REMOTE_STATE_KEY))).not.toContain(TOKEN);
    expect(readRemoteState(ctx.store)?.reason).toContain("[oculto]");
  });

  it("another machine named in the file: starts nothing and says where it runs", async () => {
    const ctx = factory({ machine: "nube" });
    const s = simulated();
    await remoteDaemonPass(ctx, { now: at(0), client: s.client, defaultCwd: "/x" });
    expect(s.calls.start).toEqual([]);
    expect(readRemoteState(ctx.store)).toMatchObject({ status: "elsewhere", machine: "nube" });
    expect(remoteSessionText(ctx, at(0), "linux")).toContain("corre en la máquina nube");
  });

  it("a file turned off by hand stops what zero started", async () => {
    const ctx = factory();
    const s = simulated();
    await remoteDaemonPass(ctx, { now: at(0), client: s.client, defaultCwd: "/x" });
    ctx.config = { ...ctx.config, remoteSession: { ...ctx.config.remoteSession!, enabled: false } };
    await remoteDaemonPass(ctx, { now: at(1), client: s.client, defaultCwd: "/x" });
    expect(s.calls.stop).toHaveLength(1);
  });
});

describe("remote session failover", () => {
  async function pair(api: CoordApi) {
    const mk = (name: string) => factory({ machine: "pc-casa", failover: ["pc-casa", "nube"] }, { distributed: { repository: "me/zero-coord", machine: name } });
    const a = mk("pc-casa");
    const b = mk("nube");
    const beat = async (now: Date, ...ctxs: FactoryContext[]) => {
      for (const c of ctxs) await heartbeat(api, machineIdentity(c.store, c.config), caps, [], now);
      for (const c of ctxs) c.store.setKv(MACHINES_KEY, JSON.stringify(await listMachines(api, now, 10)));
    };
    return { a, b, beat };
  }

  it("only the holder starts, and the other takes over when the lease expires", async () => {
    const api = memoryCoord();
    const { a, b, beat } = await pair(api);
    const sa = simulated();
    const sb = simulated();
    await beat(at(0), a, b);
    await remoteDaemonPass(a, { now: at(0), api, client: sa.client, defaultCwd: "/x" });
    await remoteDaemonPass(b, { now: at(0), api, client: sb.client, defaultCwd: "/x" });
    expect(sa.calls.start).toHaveLength(1);
    expect(sb.calls.start).toEqual([]);
    expect(readRemoteState(b.store)).toMatchObject({ status: "elsewhere" });

    // The holder goes silent: after the lease terms the other one takes it.
    await beat(at(30), b);
    await remoteDaemonPass(b, { now: at(30), api, client: sb.client, defaultCwd: "/x" });
    expect(sb.calls.start).toHaveLength(1);

    // It comes back: the lease is the other's now; hers stops.
    await beat(at(32), a, b);
    await remoteDaemonPass(b, { now: at(32), api, client: sb.client, defaultCwd: "/x" });
    await remoteDaemonPass(a, { now: at(33), api, client: sa.client, defaultCwd: "/x" });
    // The primary outranks it and takes the lease back; the other one drops its session at its next pass.
    await remoteDaemonPass(b, { now: at(34), api, client: sb.client, defaultCwd: "/x" });
    expect(sb.calls.stop).toHaveLength(1);
    const states = [readRemoteState(a.store)?.status, readRemoteState(b.store)?.status];
    expect(states.filter((s) => s === "running")).toHaveLength(1);
  });

  it("without the coordination a machine does not start (fails closed)", async () => {
    const api = memoryCoord();
    const { a, beat } = await pair(api);
    await beat(at(0), a);
    const s = simulated();
    await remoteDaemonPass(a, { now: at(0), api: undefined, client: s.client, defaultCwd: "/x" });
    expect(s.calls.start).toEqual([]);
    const broken: CoordApi = { ...api, read: async () => Promise.reject(new Error("sin red")) };
    await remoteDaemonPass(a, { now: at(5), api: broken, client: s.client, defaultCwd: "/x" });
    expect(s.calls.start).toEqual([]);
  });
});

describe("remote session visibility and commands", () => {
  it("status and briefing show the line; stuck is a jam with reason and action", async () => {
    const ctx = factory({}, {});
    ctx.now = () => at(2);
    const s = simulated();
    await remoteDaemonPass(ctx, { now: at(0), client: s.client, defaultCwd: "/x" });
    expect(formatStatus(factoryStatus(ctx))).toMatch(/Sesión remota: activa · desde .* · última verificación .* · máquina .* · conectate: sesión «casa»/);
    expect((await briefing(ctx)).body).toContain("Sesión remota: activa");

    const bad = factory();
    bad.now = () => at(2);
    const f = simulated({ results: [{ ok: false, reason: "no hay sesión", auth: true }] });
    await remoteDaemonPass(bad, { now: at(0), client: f.client, defaultCwd: "/x" });
    const status = formatStatus(factoryStatus(bad));
    expect(status).toContain("Trabas:");
    expect(status).toMatch(/TRABADA/);
    expect(jamLine(factoryStatus(bad).jams[0]!)).not.toMatch(/desde el|revisi/);
    const body = (await briefing(bad)).body;
    expect(body).toContain("## Trabas");
    expect(body).toContain("no hay sesión");
    expect(MAX_ATTEMPTS).toBeGreaterThan(1);
  });

  it("the lid warning appears on darwin and win32, not on linux", () => {
    const ctx = factory();
    ctx.store.setKv(REMOTE_STATE_KEY, JSON.stringify({ status: "running", client: "claude-code", machine: "m", startedAt: at(0).toISOString(), restarts: 0, failures: 0 }));
    expect(remoteSessionText(ctx, at(1), "darwin")).toMatch(/tapa cerrada/);
    expect(remoteSessionText(ctx, at(1), "win32")).toMatch(/tapa cerrada/);
    expect(remoteSessionText(ctx, at(1), "linux")).not.toMatch(/tapa/);
  });

  it("zero remoto on, status and off (a session zero started is stopped)", async () => {
    const ctx = testFactory({ isolation: "worktree", level: "L2" });
    expect(remoteSessionText(ctx)).toContain("apagada");
    await setRemoteSession(ctx, true);
    expect(ctx.config.remoteSession).toMatchObject({ client: "claude-code", enabled: true });
    const s = simulated();
    await remoteDaemonPass(ctx, { now: at(0), client: s.client, defaultCwd: "/x" });
    expect(await setRemoteSession(ctx, false, { client: s.client })).toContain("apagada");
    expect(s.calls.stop).toHaveLength(1);
    expect(ctx.config.remoteSession?.enabled).toBe(false);
    expect(remoteSessionText(ctx)).toContain("apagada");
  });

  it("off with an adopted session only stops watching", async () => {
    const ctx = factory();
    const s = simulated({ existing: { pid: 7 } });
    await remoteDaemonPass(ctx, { now: at(0), client: s.client, defaultCwd: "/x" });
    expect(readRemoteState(ctx.store)?.adopted).toBe(true);
    const text = await setRemoteSession(ctx, false, { client: s.client });
    expect(text).toContain("sigue abierta");
    expect(s.calls.stop).toEqual([]);
    expect(s.calls.start).toEqual([]);
  });

  it("on after stuck resets the counters", async () => {
    const ctx = factory();
    const s = simulated({ results: [{ ok: false, reason: "x", auth: true }] });
    await remoteDaemonPass(ctx, { now: at(0), client: s.client, defaultCwd: "/x" });
    expect(readRemoteState(ctx.store)?.status).toBe("stuck");
    await setRemoteSession(ctx, true);
    expect(readRemoteState(ctx.store)).toMatchObject({ status: "down", failures: 0 });
    await remoteDaemonPass(ctx, { now: at(1), client: s.client, defaultCwd: "/x" });
    expect(readRemoteState(ctx.store)?.status).toBe("running");
  });

  it("on refuses a client without adapter", async () => {
    const ctx = testFactory({ isolation: "worktree", level: "L2", remoteSession: { client: "codex" } });
    expect(await setRemoteSession(ctx, true)).toMatch(/No hay adaptador de sesión remota para «codex»/);
  });

  it("the chat tool answers the same text as the CLI status and is read-only", async () => {
    const ctx = factory();
    const s = simulated();
    await remoteDaemonPass(ctx, { now: new Date(), client: s.client, defaultCwd: "/x" });
    const server = createZeroMcpServer(ctx.home, { autoStart: false });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(clientSide);
    expect((await client.listTools()).tools.find((t) => t.name === "zero_session")!.annotations?.readOnlyHint).toBe(true);
    const r = (await client.callTool({ name: "zero_session", arguments: {} })) as { content: { text: string }[] };
    expect(r.content[0]!.text).toBe(remoteSessionText(ctx, new Date(), process.platform));
  });
});
