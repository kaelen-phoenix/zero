import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { briefing, factoryStatus } from "../src/app.js";
import { runDaemon } from "../src/daemon.js";
import { formatStatus, installAdvice } from "../src/format.js";
import { checkInstall, INSTALL_FRESHNESS_KEY, installBehind, readInstallFreshness, type InstallFreshness } from "../src/install-freshness.js";
import type { GitRunner } from "../src/package-install.js";
import { overviewPage } from "../src/panel/html.js";
import { recordSelfUpdate } from "../src/self-update.js";
import { cleanup, gitIn, gitRepo, run, tempDir, testFactory, testStore } from "./helpers.js";

afterEach(cleanup);

/** Real git in the test's folders, recording every call; `failFetch` makes the fetch fail like an unreachable remote. */
function recordingGit(opts: { failFetch?: boolean } = {}) {
  const calls: string[][] = [];
  const git: GitRunner = async (args, o = {}) => {
    calls.push(args);
    if (opts.failFetch && args[0] === "fetch") throw new Error("git fetch: could not read from remote");
    return run("git", args, o.cwd ?? process.cwd());
  };
  return { git, calls };
}

/** An installation cloned from a bare remote on GitHub's address, with `ahead` commits merged after the clone. */
function installation(ahead: number) {
  const source = gitRepo({ "src/cli.ts": "export {};\n", "README.md": "# zero\n" });
  const remote = tempDir("zero-remote-");
  run("git", ["clone", "-q", "--bare", source, remote], tempDir());
  const root = join(tempDir("zero-install-"), "zero");
  run("git", ["clone", "-q", remote, root], tempDir());
  for (let i = 0; i < ahead; i++) {
    gitIn(source, "commit", "-q", "--allow-empty", "-m", `merged ${i}`);
  }
  gitIn(source, "push", "-q", remote, "main");
  mkdirSync(join(root, "dist"), { recursive: true });
  writeFileSync(join(root, "dist", "cli.js"), "// built\n");
  // The build is newer than the code unless a test says otherwise.
  utimesSync(join(root, "src", "cli.ts"), new Date("2026-11-01T00:00:00Z"), new Date("2026-11-01T00:00:00Z"));
  utimesSync(join(root, "dist", "cli.js"), new Date("2026-11-02T00:00:00Z"), new Date("2026-11-02T00:00:00Z"));
  return { root, remote };
}

const at = (iso: string) => new Date(iso);

describe("installed copy freshness", () => {
  it("counts the merged commits the installation does not have", async () => {
    const { root } = installation(3);
    const store = testStore();
    const { git } = recordingGit();
    const record = await checkInstall(store, at("2026-11-12T10:00:00Z"), { root, git });
    expect(record).toMatchObject({ behind: 3, staleBuild: false, upstream: "origin/main", checkedAt: "2026-11-12T10:00:00.000Z" });
    expect(readInstallFreshness(store)).toEqual(record);
  });

  it("names the GitHub repository of the upstream remote", async () => {
    const { root } = installation(0);
    run("git", ["remote", "set-url", "origin", "git@github.com:kaelen/zero.git"], root);
    const store = testStore();
    // The address is not reachable here: the fetch fails and the record comes from the local refs.
    const { git } = recordingGit({ failFetch: true });
    expect(await checkInstall(store, at("2026-11-12T10:00:00Z"), { root, git })).toMatchObject({ behind: 0, repository: "kaelen/zero" });
  });

  it("says when the build is older than the code", async () => {
    const { root } = installation(0);
    utimesSync(join(root, "src", "cli.ts"), new Date("2026-11-03T00:00:00Z"), new Date("2026-11-03T00:00:00Z"));
    const store = testStore();
    expect(await checkInstall(store, at("2026-11-12T10:00:00Z"), { root, git: recordingGit().git })).toMatchObject({ behind: 0, staleBuild: true });
  });

  describe("after a self-update", () => {
    /** An installation whose src/ is newer than its build, with the self-update having put HEAD in place. */
    function updated() {
      const { root } = installation(0);
      utimesSync(join(root, "src", "cli.ts"), new Date("2026-11-03T00:00:00Z"), new Date("2026-11-03T00:00:00Z"));
      const store = testStore();
      const head = run("git", ["rev-parse", "HEAD"], root).trim();
      recordSelfUpdate(store, { entry: { from: "0".repeat(40), to: head, at: "2026-11-12T09:00:00.000Z", outcome: "updated" } });
      return { root, store };
    }

    it("does not call the build stale", async () => {
      const { root, store } = updated();
      const record = await checkInstall(store, at("2026-11-12T10:00:00Z"), { root, git: recordingGit().git });
      expect(record).toMatchObject({ behind: 0, staleBuild: false });
      expect(installBehind(record)).toBe(false);
    });

    it("calls it stale after a manual edit under src/", async () => {
      const { root, store } = updated();
      writeFileSync(join(root, "src", "cli.ts"), "export const edited = 1;\n");
      utimesSync(join(root, "src", "cli.ts"), new Date("2026-11-03T00:00:00Z"), new Date("2026-11-03T00:00:00Z"));
      expect(await checkInstall(store, at("2026-11-12T10:00:00Z"), { root, git: recordingGit().git })).toMatchObject({ staleBuild: true });
    });

    it("looks again when an update came after the last record", async () => {
      const { root } = installation(0);
      const store = testStore();
      store.setKv(INSTALL_FRESHNESS_KEY, JSON.stringify({ checkedAt: "2026-11-12T10:00:00.000Z", behind: 3, staleBuild: false, upstream: "origin/main" }));
      recordSelfUpdate(store, { entry: { from: "a", to: "b", at: "2026-11-12T10:20:00.000Z", outcome: "updated" } });
      expect(await checkInstall(store, at("2026-11-12T10:30:00Z"), { root, git: recordingGit().git })).toMatchObject({ behind: 0 });
    });

    it("keeps the hour when the update is older than the record", async () => {
      const { root } = installation(0);
      const store = testStore();
      store.setKv(INSTALL_FRESHNESS_KEY, JSON.stringify({ checkedAt: "2026-11-12T10:00:00.000Z", behind: 3, staleBuild: false, upstream: "origin/main" }));
      recordSelfUpdate(store, { entry: { from: "a", to: "b", at: "2026-11-12T09:20:00.000Z", outcome: "updated" } });
      expect(await checkInstall(store, at("2026-11-12T10:30:00Z"), { root, git: recordingGit().git })).toBeUndefined();
    });
  });

  it("asks git at most once an hour", async () => {
    const { root } = installation(1);
    const store = testStore();
    const { git, calls } = recordingGit();
    await checkInstall(store, at("2026-11-12T10:00:00Z"), { root, git });
    const asked = calls.length;
    expect(asked).toBeGreaterThan(0);
    expect(await checkInstall(store, at("2026-11-12T10:59:00Z"), { root, git })).toBeUndefined();
    expect(calls).toHaveLength(asked);
    await checkInstall(store, at("2026-11-12T11:00:00Z"), { root, git });
    expect(calls.length).toBeGreaterThan(asked);
  });

  it("writes the record from the local refs when the fetch fails", async () => {
    const { root, remote } = installation(0);
    // Two merged commits the clone already fetched, then a remote that no longer answers.
    const other = tempDir();
    run("git", ["clone", "-q", remote, join(other, "c")], other);
    gitIn(join(other, "c"), "commit", "-q", "--allow-empty", "-m", "a");
    gitIn(join(other, "c"), "commit", "-q", "--allow-empty", "-m", "b");
    gitIn(join(other, "c"), "push", "-q", "origin", "main");
    run("git", ["fetch", "-q", "origin"], root);
    const store = testStore();
    const { git } = recordingGit({ failFetch: true });
    await expect(checkInstall(store, at("2026-11-12T10:00:00Z"), { root, git })).resolves.toMatchObject({ behind: 2 });
    expect(readInstallFreshness(store)).toMatchObject({ behind: 2 });
  });

  it("stores only a problem for a folder that is not a git repository", async () => {
    const root = tempDir("zero-install-");
    mkdirSync(join(root, "dist"));
    writeFileSync(join(root, "dist", "cli.js"), "");
    const store = testStore();
    const record = await checkInstall(store, at("2026-11-12T10:00:00Z"), { root, git: recordingGit().git });
    expect(record?.problem).toBeTruthy();
    expect(record?.behind).toBeUndefined();
    expect(record?.staleBuild).toBeUndefined();
  });
});

describe("installed copy in the stable channel", () => {
  it("does not count unreleased commits as missing", async () => {
    const { root } = installation(3);
    const ctx = testFactory({ isolation: "worktree", selfUpdate: { channel: "estable" }, lines: [{ name: "demo", repo: gitRepo() }] });
    const record = await checkInstall(ctx.store, new Date(), { root, git: recordingGit().git, channel: "estable" });
    expect(record).toMatchObject({ channel: "estable", unreleased: 3, staleBuild: false });
    expect(record?.behind).toBeUndefined();
    expect(installBehind(record)).toBe(false);
    expect(formatStatus(factoryStatus(ctx))).not.toContain("Instalación atrasada");
    expect(overviewPage(factoryStatus(ctx), ["demo"], "n")).not.toContain("Instalación atrasada");
    expect((await briefing(ctx)).body).not.toContain("Instalación");
  });

  it("tells a stale build, and only that", async () => {
    const { root } = installation(3);
    utimesSync(join(root, "src", "cli.ts"), new Date("2026-11-03T00:00:00Z"), new Date("2026-11-03T00:00:00Z"));
    const ctx = testFactory({ isolation: "worktree", selfUpdate: { channel: "estable" }, lines: [{ name: "demo", repo: gitRepo() }] });
    await checkInstall(ctx.store, new Date(), { root, git: recordingGit().git, channel: "estable" });
    const line = formatStatus(factoryStatus(ctx)).split("\n").find((l) => l.startsWith("Instalación atrasada"));
    expect(line).toContain("npm run build");
    expect(line).not.toContain("commit");
    const { body } = await briefing(ctx);
    expect(body).toContain("## Instalación");
    expect(body).not.toContain("git pull");
  });

  it("looks again when the channel changes, and keeps the hour otherwise", async () => {
    const { root } = installation(3);
    const store = testStore();
    const look = (iso: string, channel?: "estable" | "ultimo") => checkInstall(store, at(iso), { root, git: recordingGit().git, ...(channel && { channel }) });
    expect(await look("2026-11-12T10:00:00Z")).toMatchObject({ behind: 3 });
    expect(await look("2026-11-12T10:10:00Z", "estable")).toMatchObject({ channel: "estable", unreleased: 3 });
    expect(await look("2026-11-12T10:20:00Z", "estable")).toBeUndefined();
    expect(await look("2026-11-12T10:30:00Z", "ultimo")).toMatchObject({ channel: "ultimo", behind: 3 });
    const none = await look("2026-11-12T10:40:00Z");
    expect(none).toMatchObject({ behind: 3 });
    expect(none).not.toHaveProperty("channel");
  });

  it("takes the channel of the factory file in the daemon", async () => {
    const { root } = installation(2);
    const ctx = testFactory({ isolation: "worktree", selfUpdate: { channel: "estable" }, lines: [{ name: "demo", repo: gitRepo() }] });
    await runDaemon(ctx, { once: true, pollMs: 10, install: { root, git: recordingGit().git } });
    expect(readInstallFreshness(ctx.store)).toMatchObject({ channel: "estable", unreleased: 2 });
  });
});

describe("installed copy in the daemon", () => {
  it("looks at the installation in a once run only when it is injected", async () => {
    const { root } = installation(2);
    const ctx = testFactory({ isolation: "worktree", lines: [{ name: "demo", repo: gitRepo() }] });
    await runDaemon(ctx, { once: true, pollMs: 10 });
    expect(ctx.store.getKv(INSTALL_FRESHNESS_KEY)).toBeUndefined();
    await runDaemon(ctx, { once: true, pollMs: 10, install: { root, git: recordingGit().git } });
    expect(readInstallFreshness(ctx.store)).toMatchObject({ behind: 2 });
  });
});

describe("installed copy warning", () => {
  const factory = (record?: Partial<InstallFreshness>) => {
    const ctx = testFactory({ isolation: "worktree", lines: [{ name: "demo", repo: gitRepo() }] });
    if (record) ctx.store.setKv(INSTALL_FRESHNESS_KEY, JSON.stringify({ checkedAt: new Date().toISOString(), ...record }));
    return ctx;
  };

  it("warns in status, the panel and the briefing when merged commits are missing", async () => {
    const ctx = factory({ behind: 2, staleBuild: false, upstream: "origin/main" });
    const line = formatStatus(factoryStatus(ctx)).split("\n").find((l) => l.startsWith("Instalación atrasada"));
    expect(line).toContain("2 commits");
    expect(overviewPage(factoryStatus(ctx), ["demo"], "n")).toContain("Instalación atrasada");
    expect((await briefing(ctx)).body).toContain("## Instalación");
  });

  it("warns when the build is older than the code", async () => {
    const ctx = factory({ behind: 0, staleBuild: true });
    expect(formatStatus(factoryStatus(ctx))).toMatch(/^Instalación atrasada: .*npm run build/m);
    expect((await briefing(ctx)).body).toContain("## Instalación");
  });

  it("says nothing while the installation is up to date", async () => {
    for (const record of [{ behind: 0, staleBuild: false }, { problem: "La instalación de zero no es un repositorio de git." }, undefined]) {
      const ctx = factory(record);
      expect(factoryStatus(ctx).install).toBeUndefined();
      expect(formatStatus(factoryStatus(ctx))).not.toContain("Instalación");
      expect((await briefing(ctx)).body).not.toContain("Instalación");
    }
  });
});

describe("install advice", () => {
  const at = (r: Partial<InstallFreshness>): InstallFreshness => ({ checkedAt: new Date().toISOString(), ...r });
  const factory = (selfUpdate: boolean, record: Partial<InstallFreshness>) => {
    const ctx = testFactory({ isolation: "worktree", selfUpdate: { enabled: selfUpdate }, lines: [{ name: "demo", repo: gitRepo() }] });
    ctx.store.setKv(INSTALL_FRESHNESS_KEY, JSON.stringify(at(record)));
    return ctx;
  };

  it("tells to update and to turn selfUpdate on when it is off", () => {
    const text = installAdvice(at({ behind: 3, staleBuild: false }), false);
    expect(text).toContain("zero actualizar");
    expect(text).toContain("selfUpdate.enabled");
  });

  it("does not suggest selfUpdate when it is on", () => {
    const text = installAdvice(at({ behind: 3 }), true);
    expect(text).toContain("zero actualizar");
    expect(text).not.toContain("selfUpdate.enabled");
  });

  it("only asks for a build when dist is old, and is empty when up to date", () => {
    const text = installAdvice(at({ behind: 0, staleBuild: true }), false);
    expect(text).toContain("npm run build");
    expect(text).not.toContain("zero actualizar");
    for (const r of [at({ behind: 0 }), at({ problem: "x" }), undefined]) expect(installAdvice(r)).toBe("");
  });

  it("shows it in status, the panel and the briefing", async () => {
    const off = factory(false, { behind: 2 });
    const lines = formatStatus(factoryStatus(off)).split("\n");
    const i = lines.findIndex((l) => l.startsWith("Instalación atrasada"));
    expect(lines[i + 1]).toContain("zero actualizar");
    expect(lines[i + 1]).toContain("selfUpdate.enabled");
    expect(overviewPage(factoryStatus(off), ["demo"], "n")).toContain("selfUpdate.enabled");
    const body = (await briefing(off)).body;
    expect(body).toContain("zero actualizar");
    expect(body).not.toContain("git pull");
    const on = factory(true, { behind: 2 });
    expect(factoryStatus(on).selfUpdateEnabled).toBe(true);
    expect(factoryStatus(off).selfUpdateEnabled).toBe(false);
    expect(formatStatus(factoryStatus(on))).not.toContain("selfUpdate.enabled");
    const stale = (await briefing(factory(false, { behind: 0, staleBuild: true, channel: "estable" }))).body;
    expect(stale).toContain("npm run build");
    expect(stale).not.toContain("git pull");
  });
});
