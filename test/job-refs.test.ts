import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { PullRequestState } from "../src/line/automerge.js";
import { detectMentions, jobRefsKey, loadJobRefs, matchBranches, MAX_JOB_REFS, readJobRefs, resolveJobRefs, type ResolveOptions } from "../src/line/job-refs.js";
import { openCloneCopy, openWorkCopy } from "../src/workspace.js";
import { cleanup, gitIn, gitRepo, run, tempDir, testStore, writeTree } from "./helpers.js";

afterEach(cleanup);

const detect = (text: string) => detectMentions(text, { repository: "kaelen/demo", remote: "origin" });
const named = (text: string, branches: string[]) => matchBranches(detect(text).words, new Set(branches), ["main"]);
const missing = (text: string) => detect(text).words.filter((w) => w.explicit).map((w) => w.name);

describe("pull requests named by a request", () => {
  it("reads every form, only of the line's repository", () => {
    const prs = detect("Mirá #3, PR 4, pull request #5 y https://github.com/kaelen/demo/pull/6.").prs;
    expect(prs.map((p) => [p.number, p.explicit, p.text])).toEqual([
      [3, false, "#3"],
      [4, true, "PR 4"],
      [5, true, "pull request #5"],
      [6, true, "https://github.com/kaelen/demo/pull/6"],
    ]);
  });

  it("ignores other repositories and what is not a number of one", () => {
    expect(detect("otro/repo#3, https://github.com/otro/repo/pull/4, https://example.com/x#5, a&#39;b, color #3f0000 y v#2").prs).toEqual([]);
  });

  it("keeps one mention per number, the explicit one", () => {
    expect(detect("#7 (o sea, PR #7)").prs).toEqual([{ number: 7, text: "PR #7", explicit: true }]);
  });
});

describe("branches named by a request", () => {
  it("strips punctuation, quotes and the remote prefix", () => {
    expect(named("partir de la rama preparado/x.", ["preparado/x"])).toEqual(["preparado/x"]);
    expect(named("mirá «origin/preparado/x», (fix-2) y `docs`!", ["preparado/x", "fix-2", "docs", "main"])).toEqual(["preparado/x", "fix-2", "docs"]);
  });

  it("takes a plain word only after rama or between backticks, and never the base", () => {
    expect(named("actualizá los docs de main", ["docs", "main"])).toEqual([]);
    expect(named("actualizá la rama docs", ["docs"])).toEqual(["docs"]);
    expect(named("mirá branch docs y la rama main", ["docs", "main"])).toEqual(["docs"]);
  });

  it("is explicit after rama or branch, also in a list, and not for one to create", () => {
    expect(missing("partir de la rama preparado/nada")).toEqual(["preparado/nada"]);
    expect(missing("las ramas a/uno, b/dos y c/tres; branches d/x and e/y")).toEqual(["a/uno", "b/dos", "c/tres", "d/x", "e/y"]);
    expect(missing("creá la rama feature/nueva-cosa, create a new branch f/x, una nueva rama g/y")).toEqual([]);
    expect(missing("Creá un test en la rama preparado/nada")).toEqual(["preparado/nada"]);
    expect(missing("en la rama preparado/x, src/app.ts falla")).toEqual(["preparado/x"]);
    expect(missing("arreglá src/app.ts y la rama nueva")).toEqual([]);
  });

  it("notices the word fork, not a name holding it", () => {
    expect(detect("revisá el PR 8 del fork").fork).toBe(true);
    expect(detect("la rama fix/fork-thing").fork).toBe(false);
  });
});

/**
 * A line repository whose bare remote's path looks like GitHub. A second clone pushed `preparado/x`, pull
 * request 7 (`refs/pull/7/head`, branch `feature`) and pull request 8 (from a fork), unknown to the line.
 */
function fixture() {
  const bare = join(tempDir("zero-remote-"), "github.com", "kaelen", "demo.git").replace(/\\/g, "/");
  mkdirSync(bare, { recursive: true });
  run("git", ["init", "-q", "--bare", "-b", "main"], bare);
  const repo = gitRepo({ "README.md": "# demo\n" });
  gitIn(repo, "remote", "add", "origin", bare);
  gitIn(repo, "push", "-q", "origin", "main");
  const other = tempDir("zero-other-");
  run("git", ["clone", "-q", bare, "."], other);
  const push = (file: string, ref: string) => {
    gitIn(other, "checkout", "-q", "-B", "work", "origin/main");
    writeTree(other, { [file]: `${file}\n` });
    gitIn(other, "add", "-A");
    gitIn(other, "commit", "-q", "-m", file);
    gitIn(other, "push", "-q", "-f", "origin", `work:${ref}`);
    return run("git", ["rev-parse", "HEAD"], other);
  };
  const branch = push("x.txt", "refs/heads/preparado/x");
  const pr = push("pr.txt", "refs/pull/7/head");
  const fork = push("fork.txt", "refs/pull/8/head");
  const prs: Record<number, Partial<PullRequestState>> = {
    7: { headRef: "feature", title: "Una función", headRepository: "kaelen/demo" },
    8: { headRef: "main", title: "De afuera", headRepository: "otra/demo" },
  };
  const asked: number[] = [];
  const api: ResolveOptions["api"] = () => ({
    pullRequest: async (n) => {
      asked.push(n);
      if (!prs[n]) throw Object.assign(new Error("Not Found"), { status: 404 });
      return prs[n] as PullRequestState;
    },
  });
  const options = (text: string, more: Partial<ResolveOptions> = {}): ResolveOptions => ({ repo, remote: "origin", baseBranch: "main", jobId: "j1", text, owner: true, api, ...more });
  const resolve = (text: string, more: Partial<ResolveOptions> = {}) => resolveJobRefs(options(text, more));
  const localBranches = (cwd = repo) => run("git", ["for-each-ref", "--format=%(refname:short)", "refs/heads"], cwd).split("\n").sort();
  return { repo, bare, branch, pr, fork, push, asked, options, resolve, localBranches };
}

const PR = "refs/zero/refs/j1/pr/7";
const BRANCH = "refs/zero/refs/j1/branch/preparado/x";

describe("resolving a request's references", () => {
  it("fetches pull requests and remote branches without touching local branches or tracking refs", async () => {
    const f = fixture();
    const tracking = gitIn(f.repo, "for-each-ref", "refs/remotes");
    const got = await f.resolve("Destrabar el PR 7 partiendo de la rama preparado/x. Ver #9.");
    expect(got.refs).toEqual([
      { kind: "pr", ref: PR, sha: f.pr, number: 7, title: "Una función", branch: "feature" },
      { kind: "branch", ref: BRANCH, sha: f.branch, branch: "preparado/x" },
    ]);
    expect(got).toMatchObject({ missing: [], unread: [], forks: [], dropped: [] });
    expect(f.localBranches()).toEqual(["main"]);
    expect(gitIn(f.repo, "for-each-ref", "refs/remotes")).toBe(tracking);
  });

  it("takes a branch that is only local from the line's repository", async () => {
    const f = fixture();
    gitIn(f.repo, "branch", "zero/abc");
    const got = await f.resolve("seguí con zero/abc");
    expect(got.refs).toEqual([{ kind: "branch", ref: "refs/zero/refs/j1/branch/zero/abc", sha: gitIn(f.repo, "rev-parse", "main"), branch: "zero/abc", local: true }]);
    expect(got.missing).toEqual([]);
  });

  it("says by name what does not exist", async () => {
    const f = fixture();
    const got = await f.resolve("PR 999 y la rama preparado/nada. También #9.");
    expect(got.missing).toEqual(["PR 999", "preparado/nada"]);
    expect(got.refs).toEqual([]);
  });

  it("fetches a fork's pull request only when the person in charge says fork", async () => {
    const f = fixture();
    for (const got of [await f.resolve("mirá el PR 8"), await f.resolve("mirá el PR 8 del fork", { owner: false })]) {
      expect(got.forks).toEqual([{ number: 8, name: "PR 8" }]);
      expect(got.refs).toEqual([]);
    }
    expect(gitIn(f.repo, "for-each-ref", "refs/zero")).toBe("");
    expect((await f.resolve("revisá el PR 8 del fork")).refs).toMatchObject([{ number: 8, sha: f.fork, fork: true }]);
  });

  it("reports what it cannot check, with the cause, and nothing when nothing is named", async () => {
    const f = fixture();
    expect((await f.resolve("PR 5", { api: () => undefined })).unread).toEqual([{ name: "PR 5", cause: expect.stringContaining("GitHub") }]);
    expect((await f.resolve("el #5", { api: () => undefined })).unread).toEqual([]);
    gitIn(f.repo, "remote", "set-url", "origin", join(f.bare, "gone"));
    expect((await f.resolve("la rama preparado/x")).unread).toEqual([{ name: "preparado/x", cause: expect.any(String) }]);
    expect(await f.resolve("agregá un test")).toEqual({ refs: [], missing: [], unread: [], forks: [], dropped: [] });
  });

  it("skips pull requests on a line without a GitHub remote", async () => {
    const f = fixture();
    gitIn(f.repo, "remote", "remove", "origin");
    expect(await f.resolve("PR 7")).toMatchObject({ refs: [], missing: [], unread: [] });
    expect(f.asked).toEqual([]);
  });

  it(`takes at most ${MAX_JOB_REFS} references`, async () => {
    const f = fixture();
    const names = Array.from({ length: MAX_JOB_REFS + 2 }, (_, i) => `b/${i}`);
    for (const name of names) gitIn(f.repo, "branch", name);
    const got = await f.resolve(names.join(" "));
    expect(got.refs).toHaveLength(MAX_JOB_REFS);
    expect(got.dropped).toEqual(names.slice(MAX_JOB_REFS));
  });

  it("saves the list and keeps its commits when the branch moves", async () => {
    const f = fixture();
    const store = testStore();
    const first = await loadJobRefs(store, f.options("la rama preparado/x"));
    expect(readJobRefs(store, "j1")).toEqual(first);
    f.push("later.txt", "refs/heads/preparado/x");
    expect(await loadJobRefs(store, f.options("la rama preparado/x"))).toEqual(first);
    expect(gitIn(f.repo, "rev-parse", BRANCH)).toBe(f.branch);
  });

  it("does not save what could not be read, so it looks again", async () => {
    const f = fixture();
    const store = testStore();
    await loadJobRefs(store, f.options("PR 7", { api: () => undefined }));
    expect(store.getKv(jobRefsKey("j1"))).toBeUndefined();
  });
});

describe("references in the work copy", () => {
  const TEXT = "PR 7 y la rama preparado/x";

  it("are in the box's clone, with no new local branch but the job's", async () => {
    const f = fixture();
    const { refs } = await f.resolve(TEXT);
    const path = join(tempDir(), "j1");
    await openCloneCopy(f.repo, "origin/main", "zero/j1", path, [], "zero", refs.map((r) => r.ref));
    expect(gitIn(path, "rev-parse", PR)).toBe(f.pr);
    expect(gitIn(path, "rev-parse", BRANCH)).toBe(f.branch);
    expect(gitIn(path, "diff", "--name-only", `origin/main...${PR}`)).toBe("pr.txt");
    expect(gitIn(path, "diff", "--name-only", `origin/main...${BRANCH}`)).toBe("x.txt");
    expect(f.localBranches(path).filter((b) => b !== "main")).toEqual(["zero/j1"]);
  });

  it("are shared with a worktree copy", async () => {
    const f = fixture();
    await f.resolve(TEXT);
    const path = join(tempDir(), "j1");
    await openWorkCopy(f.repo, "origin/main", "zero/j1", path);
    expect(gitIn(path, "rev-parse", BRANCH)).toBe(f.branch);
    expect(f.localBranches()).toEqual(["main", "zero/j1"]);
  });
});
