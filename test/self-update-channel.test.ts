import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseFactory } from "../src/config.js";
import { runDaemon } from "../src/daemon.js";
import type { GitRunner } from "../src/package-install.js";
import { readSelfUpdate, realSelfUpdateDeps, RELEASE_PREFIX, selfUpdateCheck, type SelfUpdateDeps } from "../src/self-update.js";
import { cleanup, gitIn, gitRepo, tempDir, testFactory } from "./helpers.js";

afterEach(cleanup);

describe("selfUpdate.channel in the factory file", () => {
  it("takes estable or ultimo", () => {
    expect(parseFactory("selfUpdate: { channel: estable }\n").selfUpdate.channel).toBe("estable");
    expect(parseFactory("selfUpdate: { channel: ultimo }\n").selfUpdate.channel).toBe("ultimo");
    expect(parseFactory("lines: []\n").selfUpdate.channel).toBeUndefined();
  });

  it("refuses any other channel", () => {
    expect(() => parseFactory("selfUpdate: { channel: beta }\n")).toThrow();
  });
});

describe("self-update channels", () => {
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
    /** An annotated release tag with its own creation date, so the order never depends on the clock. */
    const release = (name: string, sha: string, date: string) => {
      const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "tag", "-a", "-m", name, `${RELEASE_PREFIX}${name}`, sha], { cwd: dev, env: { ...process.env, GIT_COMMITTER_DATE: date } });
      expect(r.status).toBe(0);
    };
    const push = () => gitIn(dev, "push", "-q", "origin", "main", "--tags");
    const head = () => gitIn(install, "rev-parse", "HEAD").trim();
    const calls: { tool: string; args: string[]; cwd?: string }[] = [];
    const real = realSelfUpdateDeps().git;
    const git: GitRunner = (args, opts) => {
      calls.push({ tool: "git", args, cwd: opts?.cwd });
      return real(args, opts);
    };
    const deps: SelfUpdateDeps = {
      install,
      git,
      npm: async (args, cwd) => (calls.push({ tool: "npm", args, cwd }), ""),
      node: async (args, cwd) => (calls.push({ tool: "node", args, cwd }), "zero 1.0.1"),
      now: () => new Date("2026-11-11T10:00:00Z"),
    };
    const factory = (selfUpdate: Record<string, unknown> | undefined) => testFactory({ ...(selfUpdate ? { selfUpdate } : {}), lines: [] });
    const built = () => calls.filter((c) => c.tool !== "git");
    return { dev, install, commit, release, push, head, calls, deps, factory, built };
  }

  it("without a channel and enabled prepares the branch tip, as today", async () => {
    const w = world();
    const tip = w.commit();
    w.push();
    const ctx = w.factory({ enabled: true });
    await selfUpdateCheck(ctx, w.deps);
    const { state } = readSelfUpdate(ctx.store);
    expect(state.status).toBe("ready");
    expect(state.to).toBe(tip);
    expect(state.available).toBeUndefined();
    expect(w.calls.some((c) => c.args[0] === "for-each-ref")).toBe(false);
  }, 60_000);

  it("without a channel and off makes no git call", async () => {
    const w = world();
    w.commit();
    w.push();
    const ctx = w.factory(undefined);
    await runDaemon(ctx, { once: true, pollMs: 10, selfUpdate: w.deps });
    expect(w.calls).toEqual([]);
    expect(readSelfUpdate(ctx.store).state).toEqual({ status: "idle" });
  }, 60_000);

  it("on ultimo takes the branch tip even ahead of a release", async () => {
    const w = world();
    const released = w.commit();
    w.release("a", released, "2026-11-01T10:00:00Z");
    const tip = w.commit();
    w.push();
    const ctx = w.factory({ enabled: true, channel: "ultimo" });
    await selfUpdateCheck(ctx, w.deps);
    const { state } = readSelfUpdate(ctx.store);
    expect(state.status).toBe("ready");
    expect(state.to).toBe(tip);
    expect(state.available).toEqual({ commit: tip });
  }, 60_000);

  it("on estable takes the newest release ahead of HEAD, never untagged commits", async () => {
    const w = world();
    const a = w.commit();
    w.release("a", a, "2026-11-01T10:00:00Z");
    w.push();
    gitIn(w.install, "pull", "-q", "--ff-only");
    expect(w.head()).toBe(a);
    const b = w.commit();
    w.release("b", b, "2026-11-05T10:00:00Z");
    const older = w.commit();
    // Created before b: b is still the newest release.
    w.release("older", older, "2026-11-03T10:00:00Z");
    const tip = w.commit();
    w.push();
    const ctx = w.factory({ enabled: true, channel: "estable" });
    await selfUpdateCheck(ctx, w.deps);
    const { state } = readSelfUpdate(ctx.store);
    expect(state.status).toBe("ready");
    expect(state.to).toBe(b);
    expect(state.to).not.toBe(tip);
    expect(state.available).toEqual({ commit: b, tag: "estable/b" });
    expect(state.dir && existsSync(state.dir)).toBe(true);
  }, 60_000);

  it("on estable prepares nothing while no release is ahead of HEAD", async () => {
    const w = world();
    w.commit();
    w.commit();
    w.push();
    const ctx = w.factory({ enabled: true, channel: "estable" });
    await selfUpdateCheck(ctx, w.deps);
    const { state } = readSelfUpdate(ctx.store);
    expect(state.status).toBe("idle");
    expect(state.available).toBeUndefined();
    expect(state.problem).toBeUndefined();
    expect(w.built()).toEqual([]);
  }, 60_000);

  it("on estable ignores a release behind HEAD", async () => {
    const w = world();
    const old = w.commit();
    w.release("old", old, "2026-11-01T10:00:00Z");
    w.commit();
    w.push();
    gitIn(w.install, "pull", "-q", "--ff-only");
    w.commit();
    w.push();
    const ctx = w.factory({ enabled: true, channel: "estable" });
    await selfUpdateCheck(ctx, w.deps);
    const { state } = readSelfUpdate(ctx.store);
    expect(state.status).toBe("idle");
    expect(state.to).toBeUndefined();
    expect(w.built()).toEqual([]);
  }, 60_000);

  it("with a channel and self-update off only records the version available", async () => {
    const w = world();
    const b = w.commit();
    w.release("b", b, "2026-11-05T10:00:00Z");
    w.commit();
    w.push();
    const before = w.head();
    const ctx = w.factory({ enabled: false, channel: "estable" });
    await runDaemon(ctx, { once: true, pollMs: 10, selfUpdate: w.deps });
    const { state } = readSelfUpdate(ctx.store);
    expect(state.status).toBe("idle");
    expect(state.available).toEqual({ commit: b, tag: "estable/b" });
    expect(state.to).toBeUndefined();
    expect(w.built()).toEqual([]);
    expect(w.calls.some((c) => c.args[0] === "clone")).toBe(false);
    expect(existsSync(join(ctx.home.root, "self-update"))).toBe(false);
    expect(w.head()).toBe(before);
    expect(gitIn(w.install, "status", "--porcelain")).toBe("");
  }, 60_000);

  it("drops what was available once the install is up to date", async () => {
    const w = world();
    const ctx = w.factory({ enabled: false, channel: "ultimo" });
    const tip = w.commit();
    w.push();
    await selfUpdateCheck(ctx, w.deps);
    expect(readSelfUpdate(ctx.store).state.available).toEqual({ commit: tip });
    gitIn(w.install, "pull", "-q", "--ff-only");
    // HEAD moved by hand: the check is due again.
    await selfUpdateCheck(ctx, w.deps);
    expect(readSelfUpdate(ctx.store).state.available).toBeUndefined();
  }, 60_000);
});
