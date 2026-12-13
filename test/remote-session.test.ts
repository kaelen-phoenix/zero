import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import { parseFactory } from "../src/config.js";
import { claudeRemoteArgs, claudeRemoteClient } from "../src/engines/claude-remote.js";
import type { RemoteClient, RemoteHandle, RemoteStartResult } from "../src/remote-session/client.js";
import { remoteClient, unsupportedMessage } from "../src/remote-session/registry.js";
import { backoffMinutes, MAX_ATTEMPTS, readRemoteState, REMOTE_STATE_KEY, remoteSessionPass, resetRemoteSession, stopRemoteSession } from "../src/remote-session/supervisor.js";
import { cleanup, testStore } from "./helpers.js";

afterEach(cleanup);

const TOKEN = "sk-ant-oat01-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** A client that lives in memory: `alive` and `registered` are what the test says, `results` what each start returns. */
function simulated(over: Partial<RemoteClient> & { results?: RemoteStartResult[]; existing?: RemoteHandle } = {}) {
  const calls = { start: [] as unknown[], stop: 0 };
  const sim = { alive: true, registered: true, results: over.results ?? [], existing: over.existing };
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
    connected: async () => sim.registered,
    detect: async () => sim.existing,
    stop: async () => void calls.stop++,
    describeConnect: (o) => `sesión «${o.name}»`,
    ...over,
  };
  return { client, calls, sim };
}

function world(remoteSession: Record<string, unknown> = { client: "claude-code", checkMinutes: 5 }) {
  const store = testStore();
  let t = Date.parse("2026-01-01T00:00:00Z");
  const config = parseFactory(`remoteSession:\n${Object.entries(remoteSession).map(([k, v]) => `  ${k}: ${JSON.stringify(v)}`).join("\n")}\n`);
  const pass = (client: RemoteClient) => remoteSessionPass({ store, config, defaultCwd: "/srv/x", machine: "mac", now: () => new Date(t), client });
  const wait = (min: number) => void (t += min * 60_000);
  return { store, config, pass, wait };
}

describe("remoteSession config", () => {
  it("is off when absent", () => {
    expect(parseFactory("").remoteSession).toBeUndefined();
  });

  it("defaults checkMinutes to 5 and rejects 0 and unknown keys", () => {
    expect(parseFactory("remoteSession:\n  client: claude-code\n").remoteSession?.checkMinutes).toBe(5);
    expect(() => parseFactory("remoteSession:\n  client: claude-code\n  checkMinutes: 0\n")).toThrow(/checkMinutes/);
    expect(() => parseFactory("remoteSession:\n  client: claude-code\n  nope: 1\n")).toThrow();
  });

  it("refuses modes that skip approvals", () => {
    for (const mode of ["bypassPermissions", "dangerously-skip-permissions", "yolo"]) {
      expect(() => parseFactory(`remoteSession:\n  client: claude-code\n  permissionMode: ${mode}\n`)).toThrow(/aprueba todo/);
    }
    expect(parseFactory("remoteSession:\n  client: claude-code\n  permissionMode: plan\n").remoteSession?.permissionMode).toBe("plan");
  });
});

describe("remoteSessionPass", () => {
  it("does nothing when off", async () => {
    const { client, calls } = simulated();
    const w = world();
    const off = parseFactory("remoteSession:\n  client: claude-code\n  enabled: false\n");
    expect(await remoteSessionPass({ store: w.store, config: off, defaultCwd: "/x", machine: "m", client })).toBeUndefined();
    expect(calls.start).toEqual([]);
  });

  it("starts once with the cwd and name and records running", async () => {
    const { client, calls } = simulated();
    const w = world({ client: "claude-code", cwd: "/work/app", name: "casa" });
    const s = await w.pass(client);
    expect(calls.start).toEqual([{ cwd: "/work/app", name: "casa" }]);
    expect(s).toMatchObject({ status: "running", startedAt: "2026-01-01T00:00:00.000Z", restarts: 0, machine: "mac" });
    await w.pass(client);
    expect(calls.start).toHaveLength(1);
  });

  it("starts with no permission flag by default", async () => {
    expect(claudeRemoteArgs({ cwd: "/x", name: "n" }).join(" ")).not.toMatch(/permission|dangerous|bypass/);
    expect(claudeRemoteArgs({ cwd: "/x", name: "n", permissionMode: "plan" })).toContain("plan");
  });

  it("checks only when due and keeps running when alive and connected", async () => {
    const { client, sim } = simulated();
    const w = world();
    await w.pass(client);
    sim.alive = false;
    w.wait(4);
    expect((await w.pass(client))?.status).toBe("running");
    sim.alive = true;
    w.wait(1);
    const s = await w.pass(client);
    expect(s).toMatchObject({ status: "running", lastCheckAt: "2026-01-01T00:05:00.000Z" });
  });

  it("restarts a dead process and counts it", async () => {
    const { client, calls, sim } = simulated();
    const w = world();
    await w.pass(client);
    sim.alive = false;
    w.wait(5);
    sim.alive = false;
    const s = await w.pass(client);
    expect(calls.start).toHaveLength(2);
    expect(s).toMatchObject({ status: "running", restarts: 1 });
  });

  it("treats an alive but unregistered session as down", async () => {
    const { client, calls, sim } = simulated();
    const w = world();
    await w.pass(client);
    sim.registered = false;
    w.wait(5);
    await w.pass(client);
    expect(calls.start).toHaveLength(2);
  });

  it("waits longer after each failed start and gets stuck at the cap", async () => {
    const fail: RemoteStartResult = { ok: false, reason: "no arrancó" };
    const { client, calls } = simulated({ results: Array.from({ length: 10 }, () => fail) });
    const w = world();
    const waits: number[] = [];
    let s = await w.pass(client);
    while (s?.status === "down") {
      waits.push(Date.parse(s.nextAttemptAt ?? "") - Date.parse(s.lastCheckAt ?? ""));
      w.wait((waits.at(-1) ?? 0) / 60_000);
      s = await w.pass(client);
    }
    expect(waits[1] ?? 0).toBeGreaterThan(waits[0] ?? 0);
    expect(waits[2] ?? 0).toBeGreaterThan(waits[1] ?? 0);
    expect(calls.start).toHaveLength(MAX_ATTEMPTS);
    expect(s).toMatchObject({ status: "stuck", failures: MAX_ATTEMPTS });
    expect(s?.action).toMatch(/zero remoto on/);
    w.wait(1000);
    await w.pass(client);
    expect(calls.start).toHaveLength(MAX_ATTEMPTS);
  });

  it("caps the wait", () => {
    expect(backoffMinutes(5, 1)).toBe(10);
    expect(backoffMinutes(5, 10)).toBe(60);
  });

  it("is stuck with a login hint when the client is signed out, and recovers on reset", async () => {
    const { client, calls } = simulated({ results: [{ ok: false, reason: "sin sesión", auth: true }] });
    const w = world();
    const s = await w.pass(client);
    expect(s).toMatchObject({ status: "stuck" });
    expect(s?.action).toContain("volvé a iniciar sesión en Claude Code");
    resetRemoteSession(w.store);
    expect((await w.pass(client))?.status).toBe("running");
    expect(calls.start).toHaveLength(2);
  });

  it("`remoto on` while running does not start another session, zero's own or adopted", async () => {
    for (const existing of [undefined, { pid: 7 }]) {
      const { client, calls } = simulated({ existing });
      const w = world();
      await w.pass(client);
      const first = calls.start.length;
      resetRemoteSession(w.store);
      w.wait(5);
      expect((await w.pass(client))?.status).toBe("running");
      expect(calls.start).toHaveLength(first);
    }
  });

  it("adopts a session opened by hand without starting another", async () => {
    const { client, calls, sim } = simulated({ existing: { pid: 7 } });
    const w = world();
    expect(await w.pass(client)).toMatchObject({ status: "running", adopted: true, handle: { pid: 7 } });
    expect(calls.start).toEqual([]);
    w.wait(5);
    expect((await w.pass(client))?.adopted).toBe(true);
    // It disappears: zero starts its own.
    sim.alive = false;
    sim.existing = undefined;
    w.wait(5);
    const s = await w.pass(client);
    expect(calls.start).toHaveLength(1);
    expect(s?.adopted).toBeUndefined();
  });

  it("stop kills what zero started but only stops watching an adopted one", async () => {
    const own = simulated();
    const w = world();
    await w.pass(own.client);
    expect((await stopRemoteSession({ store: w.store, client: own.client }))?.status).toBe("stopped");
    expect(own.calls.stop).toBe(1);
    const manual = simulated({ existing: { pid: 7 } });
    const w2 = world();
    await w2.pass(manual.client);
    await stopRemoteSession({ store: w2.store, client: manual.client });
    expect(manual.calls.stop).toBe(0);
  });

  it("says a client without an adapter is unsupported and starts nothing", async () => {
    const w = world({ client: "codex" });
    const s = await remoteSessionPass({ store: w.store, config: w.config, defaultCwd: "/x", machine: "m" });
    expect(s).toMatchObject({ status: "unsupported" });
    expect(s?.reason).toMatch(/No hay adaptador de sesión remota para «codex»/);
    expect(remoteClient("codex")).toBeUndefined();
    expect(unsupportedMessage("opencode")).toContain("equivalente verificado");
  });

  it("keeps secrets out of the state", async () => {
    const { client } = simulated({ results: [{ ok: false, reason: `falló con ${TOKEN}` }] });
    const w = world();
    await w.pass(client);
    expect(w.store.getKv(REMOTE_STATE_KEY)).not.toContain(TOKEN);
    expect(readRemoteState(w.store)?.reason).toContain("[oculto]");
  });
});

describe("claude adapter", () => {
  const fakeChild = (out: string, exitCode?: number) => {
    
    const child = Object.assign(new EventEmitter(), { pid: 321, stdout: new EventEmitter(), stderr: new EventEmitter(), unref() {} });
    Object.assign(child.stdout, { resume() {} });
    Object.assign(child.stderr, { resume() {} });
    queueMicrotask(() => {
      child.stdout.emit("data", out);
      if (exitCode !== undefined) child.emit("exit", exitCode);
    });
    return child as never;
  };

  it("starts and never puts the output in the result", async () => {
    const c = claudeRemoteClient({ spawn: () => fakeChild(`token ${TOKEN} https://claude.ai/code/abc`), graceMs: 5 });
    const r = await c.start({ cwd: "/x", name: "n" });
    expect(r).toMatchObject({ ok: true, handle: { pid: 321 }, connect: "https://claude.ai/code/abc" });
  });

  it("reports a signed-out client as an auth failure without its output", async () => {
    const c = claudeRemoteClient({ spawn: () => fakeChild(`Not logged in ${TOKEN}`, 1), graceMs: 50 });
    const r = await c.start({ cwd: "/x", name: "n" });
    expect(r).toMatchObject({ ok: false, auth: true });
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });

  it("detects a running remote-control and ignores other processes", async () => {
    const c = claudeRemoteClient({ processes: async () => [{ pid: 5, command: "vim claude.md" }, { pid: 9, command: "/usr/bin/claude remote-control --name x" }] });
    expect(await c.detect({ cwd: "/x", name: "n" })).toEqual({ pid: 9 });
  });
});
