import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { releaseVersion } from "../src/app.js";
import { realSelfUpdateDeps, RELEASE_PREFIX } from "../src/self-update.js";
import { cleanup, gitIn, gitRepo, tempDir, testFactory } from "./helpers.js";

afterEach(cleanup);

describe("zero liberar", () => {
  /** A development clone pushing to a bare remote, and zero's install folder cloned from that remote. */
  function world() {
    const dev = gitRepo({ "package.json": JSON.stringify({ version: "1.0.0" }) });
    const bare = tempDir("zero-bare-");
    spawnSync("git", ["clone", "-q", "--bare", dev, bare]);
    gitIn(dev, "remote", "add", "origin", bare);
    const install = join(tempDir(), "zero");
    spawnSync("git", ["clone", "-q", bare, install]);
    for (const [k, v] of [["user.name", "t"], ["user.email", "t@t"]]) spawnSync("git", ["config", k!, v!], { cwd: install });
    let n = 0;
    const commit = (dir = dev) => {
      writeFileSync(join(dir, "change.txt"), String(++n));
      gitIn(dir, "add", "-A");
      gitIn(dir, "commit", "-q", "-m", `change ${n}`);
      return gitIn(dir, "rev-parse", "HEAD").trim();
    };
    const pushes: string[][] = [];
    const real = realSelfUpdateDeps().git;
    const git: typeof real = (args, opts) => {
      if (args[0] === "push") pushes.push(args);
      return real(args, opts);
    };
    const remoteTags = () => gitIn(bare, "for-each-ref", "--format=%(refname) %(objecttype) %(*objectname)", "refs/tags").trim();
    const ctx = testFactory({ lines: [] });
    const release = (target: string) => releaseVersion(ctx, target, { git, install });
    return { dev, bare, install, commit, pushes, remoteTags, release };
  }

  it("tags a merged commit with its short sha and pushes only that annotated tag", async () => {
    const w = world();
    const sha = w.commit();
    w.commit();
    gitIn(w.dev, "push", "-q", "origin", "main");
    const r = await w.release(sha);
    const short = gitIn(w.install, "rev-parse", "--short", sha).trim();
    expect(r.ok).toBe(true);
    expect(r.tag).toBe(`${RELEASE_PREFIX}${short}`);
    expect(r.text).toContain(`${RELEASE_PREFIX}${short}`);
    expect(w.remoteTags()).toBe(`refs/tags/${RELEASE_PREFIX}${short} tag ${sha}`);
    expect(w.pushes).toEqual([["push", "--quiet", "origin", `refs/tags/${RELEASE_PREFIX}${short}`]]);
  });

  it("names a version on the fetched branch tip", async () => {
    const w = world();
    const tip = w.commit();
    gitIn(w.dev, "push", "-q", "origin", "main");
    const r = await w.release("1.2.0");
    expect(r.ok).toBe(true);
    expect(r.tag).toBe(`${RELEASE_PREFIX}v1.2.0`);
    expect(w.remoteTags()).toBe(`refs/tags/${RELEASE_PREFIX}v1.2.0 tag ${tip}`);
  });

  it("refuses a commit not merged into the remote branch", async () => {
    const w = world();
    const local = w.commit(w.install);
    const r = await w.release(local);
    expect(r.ok).toBe(false);
    expect(r.text).toContain("no está fundido");
    expect(w.pushes).toEqual([]);
    expect(w.remoteTags()).toBe("");
    expect(gitIn(w.install, "tag", "--list").trim()).toBe("");
  });

  it("refuses a tag that already exists, locally or on the remote", async () => {
    const w = world();
    w.commit();
    gitIn(w.dev, "push", "-q", "origin", "main");
    gitIn(w.dev, "tag", `${RELEASE_PREFIX}v1.2.0`);
    gitIn(w.dev, "push", "-q", "origin", `refs/tags/${RELEASE_PREFIX}v1.2.0`);
    const onRemote = await w.release("v1.2.0");
    expect(onRemote.ok).toBe(false);
    expect(onRemote.text).toContain("ya existe");

    gitIn(w.install, "fetch", "-q", "origin", "main");
    gitIn(w.install, "tag", `${RELEASE_PREFIX}v2.0.0`, "FETCH_HEAD");
    const local = await w.release("2.0.0");
    expect(local.ok).toBe(false);
    expect(local.text).toContain("ya existe");
    expect(w.pushes).toEqual([]);
  });
});
