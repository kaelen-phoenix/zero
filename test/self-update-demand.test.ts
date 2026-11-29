import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { selfUpdateRequest, SHUTDOWN_KEY } from "../src/app.js";
import { runDaemon } from "../src/daemon.js";
import type { GitRunner } from "../src/package-install.js";
import {
  readSelfUpdate,
  readSelfUpdateDemand,
  realSelfUpdateDeps,
  recordSelfUpdate,
  RELEASE_PREFIX,
  requestSelfUpdate,
  SELF_UPDATE_DEMAND_KEY,
  selfUpdateCheck,
  type SelfUpdateDeps,
  type SelfUpdateState,
} from "../src/self-update.js";
import { cleanup, gitIn, gitRepo, tempDir, testFactory } from "./helpers.js";

afterEach(cleanup);

const AT = new Date("2026-11-11T10:00:00Z");

/** A development clone pushing to a bare remote, and zero's install folder cloned from that remote. */
function world() {
  const dev = gitRepo({ "package.json": JSON.stringify({ version: "1.0.0" }) });
  const bare = tempDir("zero-bare-");
  spawnSync("git", ["clone", "-q", "--bare", dev, bare]);
  gitIn(dev, "remote", "add", "origin", bare);
  const install = join(tempDir(), "zero");
  spawnSync("git", ["clone", "-q", bare, install]);
  spawnSync("git", ["config", "core.autocrlf", "false"], { cwd: install });
  let n = 0;
  const commit = () => {
    writeFileSync(join(dev, "change.txt"), String(++n));
    gitIn(dev, "add", "-A");
    gitIn(dev, "commit", "-q", "-m", `change ${n}`);
    return gitIn(dev, "rev-parse", "HEAD").trim();
  };
  const release = (name: string, sha: string) => {
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "tag", "-a", "-m", name, `${RELEASE_PREFIX}${name}`, sha], { cwd: dev });
    expect(r.status).toBe(0);
  };
  const push = () => gitIn(dev, "push", "-q", "origin", "main", "--tags");
  const calls: { tool: string; args: string[] }[] = [];
  const real = realSelfUpdateDeps().git;
  const git: GitRunner = (args, opts) => {
    calls.push({ tool: "git", args });
    return real(args, opts);
  };
  const deps: SelfUpdateDeps = {
    install,
    git,
    npm: async (args) => (calls.push({ tool: "npm", args }), ""),
    node: async (args) => (calls.push({ tool: "node", args }), "zero 1.0.1"),
    now: () => AT,
  };
  const built = () => calls.filter((c) => c.tool !== "git");
  return { install, commit, release, push, calls, deps, built };
}

describe("the self-update request", () => {
  it("records the request time and reads it back", () => {
    const ctx = testFactory({ lines: [] });
    const text = selfUpdateRequest(ctx, AT);
    expect(text).toContain("Actualización pedida");
    expect(JSON.parse(ctx.store.getKv(SELF_UPDATE_DEMAND_KEY)!)).toEqual({ requestedAt: AT.toISOString() });
    expect(readSelfUpdateDemand(ctx.store)).toEqual({ requestedAt: AT.toISOString() });
  });

  it("with self-update off prepares the target, marks it as asked for and answers", async () => {
    const w = world();
    const tip = w.commit();
    w.push();
    const ctx = testFactory({ selfUpdate: { enabled: false }, lines: [] });
    requestSelfUpdate(ctx.store, AT);
    await selfUpdateCheck(ctx, w.deps);
    const { state } = readSelfUpdate(ctx.store);
    expect(state).toMatchObject({ status: "ready", to: tip, onDemand: true });
    expect(w.built().length).toBeGreaterThan(0);
    const demand = readSelfUpdateDemand(ctx.store)!;
    expect(demand.answeredAt).toBe(AT.toISOString());
    expect(demand.outcome).toContain("preparada");
  }, 60_000);

  it("on the stable channel and off prepares the release, not the tip", async () => {
    const w = world();
    const b = w.commit();
    w.release("b", b);
    w.commit();
    w.push();
    const ctx = testFactory({ selfUpdate: { channel: "estable" }, lines: [] });
    requestSelfUpdate(ctx.store, AT);
    await selfUpdateCheck(ctx, w.deps);
    expect(readSelfUpdate(ctx.store).state).toMatchObject({ status: "ready", to: b, onDemand: true });
    expect(readSelfUpdateDemand(ctx.store)!.outcome).toContain("estable/b");
  }, 60_000);

  it("answers that it is already up to date, preparing nothing", async () => {
    const w = world();
    const ctx = testFactory({ selfUpdate: { channel: "ultimo" }, lines: [] });
    // Checked a moment ago: the request runs it anyway.
    recordSelfUpdate(ctx.store, { state: { status: "idle", checkedAt: AT.toISOString() } });
    requestSelfUpdate(ctx.store, AT);
    await selfUpdateCheck(ctx, w.deps);
    expect(readSelfUpdate(ctx.store).state.status).toBe("idle");
    expect(w.built()).toEqual([]);
    const demand = readSelfUpdateDemand(ctx.store)!;
    expect(demand.answeredAt).toBeDefined();
    expect(demand.outcome).toContain("ya está en la última versión del canal último");
  }, 60_000);

  it("does not try again a commit that already failed", async () => {
    const w = world();
    const tip = w.commit();
    w.push();
    const ctx = testFactory({ lines: [] });
    recordSelfUpdate(ctx.store, { state: { status: "idle", failed: [tip] } });
    requestSelfUpdate(ctx.store, AT);
    await selfUpdateCheck(ctx, w.deps);
    expect(readSelfUpdate(ctx.store).state.status).toBe("idle");
    expect(w.built()).toEqual([]);
    expect(readSelfUpdateDemand(ctx.store)!.outcome).toContain("ya falló");
  }, 60_000);

  it("is not run again once answered", async () => {
    const w = world();
    const ctx = testFactory({ lines: [] });
    requestSelfUpdate(ctx.store, AT);
    await selfUpdateCheck(ctx, w.deps);
    const before = w.calls.length;
    w.commit();
    w.push();
    await selfUpdateCheck(ctx, w.deps);
    expect(w.calls.length).toBe(before);
  }, 60_000);

  it("the daemon checks at once with self-update off and switches to what it prepared", async () => {
    const w = world();
    const tip = w.commit();
    w.push();
    const ctx = testFactory({ lines: [] });
    requestSelfUpdate(ctx.store, AT);
    const launched: SelfUpdateState[] = [];
    await runDaemon(ctx, { once: true, pollMs: 10, selfUpdate: w.deps, launchSwitch: async (_ctx, state) => void launched.push(state) });
    // The once daemon may end before the check: then the next pass switches.
    if (!launched.length) await runDaemon(ctx, { once: true, pollMs: 10, selfUpdate: w.deps, launchSwitch: async (_ctx, state) => void launched.push(state) });
    expect(launched).toHaveLength(1);
    expect(launched[0]).toMatchObject({ to: tip, onDemand: true });
    expect(readSelfUpdate(ctx.store).state.status).toBe("switching");
    expect(ctx.store.getKv(SHUTDOWN_KEY)).toBeDefined();
    expect(readSelfUpdateDemand(ctx.store)!.answeredAt).toBeDefined();
  }, 60_000);
});

describe("the daemon with a version prepared on request", () => {
  const ready: SelfUpdateState = { status: "ready", from: "a".repeat(40), to: "b".repeat(40), dir: "/prepared" };

  it("switches it in with self-update off", async () => {
    const ctx = testFactory({ lines: [] });
    recordSelfUpdate(ctx.store, { state: { ...ready, onDemand: true } });
    let calls = 0;
    await runDaemon(ctx, { once: true, pollMs: 10, launchSwitch: async () => void calls++ });
    expect(calls).toBe(1);
    expect(ctx.store.getKv(SHUTDOWN_KEY)).toBeDefined();
  });

  it("still never switches one not asked for while self-update is off", async () => {
    const ctx = testFactory({ lines: [] });
    recordSelfUpdate(ctx.store, { state: ready });
    let calls = 0;
    await runDaemon(ctx, { once: true, pollMs: 10, launchSwitch: async () => void calls++ });
    expect(calls).toBe(0);
  });

  it("drops the mark when the switch cannot start", async () => {
    const ctx = testFactory({ lines: [] });
    recordSelfUpdate(ctx.store, { state: { ...ready, onDemand: true } });
    await runDaemon(ctx, { once: true, pollMs: 10, launchSwitch: async () => Promise.reject(new Error("sin git")) });
    const { state } = readSelfUpdate(ctx.store);
    expect(state.status).toBe("idle");
    expect(state.onDemand).toBeUndefined();
  });
});
