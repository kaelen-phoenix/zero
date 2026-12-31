import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, gitIn, gitRepo, gitRepoStats, removeTempDir, removeTempDirs, run, runFailure, tempDir } from "./helpers.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  return cleanup();
});

const failing = (code?: string) =>
  vi.fn(() => {
    throw Object.assign(new Error(`rm failed${code ? `: ${code}` : ""}`), code ? { code } : {});
  }) as unknown as typeof rmSync;

describe("removeTempDir", () => {
  it("retries a busy folder more and for longer", () => {
    const rm = vi.fn();
    removeTempDir("/tmp/zero-x", rm as unknown as typeof rmSync);
    const [dir, opts] = rm.mock.calls[0]!;
    expect(dir).toBe("/tmp/zero-x");
    expect(opts).toMatchObject({ recursive: true, force: true });
    expect(opts.maxRetries).toBeGreaterThanOrEqual(10);
    expect(opts.retryDelay).toBeGreaterThanOrEqual(200);
  });

  it.each(["EBUSY", "EPERM", "ENOTEMPTY"])("warns and does not throw on %s", (code) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => removeTempDir("/tmp/zero-held", failing(code))).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]![0])).toContain("/tmp/zero-held");
    expect(String(warn.mock.calls[0]![0])).toContain(code);
  });

  it("throws any other error", () => {
    expect(() => removeTempDir("/tmp/zero-x", failing("EACCES"))).toThrow(/EACCES/);
    expect(() => removeTempDir("/tmp/zero-x", failing())).toThrow(/rm failed/);
  });

  it("keeps removing the other folders after one stays busy", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const first = tempDir();
    const second = tempDir();
    writeFileSync(join(second, "file.txt"), "x");
    const rm = ((dir: string, opts: Parameters<typeof rmSync>[1]) => {
      if (dir === first) throw Object.assign(new Error("busy"), { code: "EPERM" });
      rmSync(dir, opts);
    }) as typeof rmSync;
    removeTempDirs([first, second], rm);
    expect(existsSync(first)).toBe(true);
    expect(existsSync(second)).toBe(false);
  });
});

describe("cleanup", () => {
  it("removes a temp folder with files in it", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "a.txt"), "a");
    cleanup();
    expect(existsSync(dir)).toBe(false);
  });
});

describe("gitRepo", () => {
  const git = (repo: string, ...args: string[]) => run("git", args, repo);

  const expectDefault = (repo: string) => {
    expect(git(repo, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(git(repo, "rev-list", "--count", "HEAD")).toBe("1");
    expect(git(repo, "log", "-1", "--format=%s")).toBe("init");
    expect(git(repo, "status", "--porcelain")).toBe("");
    expect(git(repo, "config", "--local", "core.autocrlf")).toBe("false");
    expect(readFileSync(join(repo, "README.md"), "utf8")).toBe("# demo\n");
  };

  it("meets the default contract", () => {
    expectDefault(gitRepo());
  });

  it("holds exactly the given files, nested paths included", () => {
    const repo = gitRepo({ "a.txt": "a", "src/b.ts": "b" });
    expect(git(repo, "ls-files").split("\n")).toEqual(["a.txt", "src/b.ts"]);
    expect(readFileSync(join(repo, "a.txt"), "utf8")).toBe("a");
    expect(readFileSync(join(repo, "src/b.ts"), "utf8")).toBe("b");
  });

  it("meets the contract on a second call of the same files", () => {
    const first = gitRepo();
    const second = gitRepo();
    expectDefault(first);
    expectDefault(second);
  });

  it("copies the same files instead of building them again", () => {
    const before = gitRepoStats();
    const first = gitRepo({ "x.txt": "unique-1" });
    const second = gitRepo({ "x.txt": "unique-1" });
    const after = gitRepoStats();
    expect(after.built - before.built).toBe(1);
    expect(after.copied - before.copied).toBe(1);
    expect(first).not.toBe(second);
  });

  it("builds different contents separately", () => {
    const before = gitRepoStats();
    const two = gitRepo({ "x.txt": "unique-2" });
    const three = gitRepo({ "x.txt": "unique-3" });
    expect(gitRepoStats().built - before.built).toBe(2);
    expect(readFileSync(join(two, "x.txt"), "utf8")).toBe("unique-2");
    expect(readFileSync(join(three, "x.txt"), "utf8")).toBe("unique-3");
  });

  it("ignores the order of the files", () => {
    const before = gitRepoStats();
    gitRepo({ a: "order-1", b: "order-2" });
    gitRepo({ b: "order-2", a: "order-1" });
    const after = gitRepoStats();
    expect(after.built - before.built).toBe(1);
    expect(after.copied - before.copied).toBe(1);
  });

  it("keeps a commit in one copy out of the others", () => {
    const files = { "x.txt": "independent" };
    const first = gitRepo(files);
    const second = gitRepo(files);
    writeFileSync(join(first, "new.txt"), "new");
    gitIn(first, "add", "-A");
    gitIn(first, "commit", "-q", "-m", "new");
    const third = gitRepo(files);
    expect(git(first, "rev-list", "--count", "HEAD")).toBe("2");
    for (const repo of [second, third]) {
      expect(git(repo, "rev-list", "--count", "HEAD")).toBe("1");
      expect(existsSync(join(repo, "new.txt"))).toBe(false);
      expect(git(repo, "status", "--porcelain")).toBe("");
    }
  });

  it("leaves no background git maintenance touching the template while it is copied", () => {
    const trace = join(tempDir(), "trace.log");
    vi.stubEnv("GIT_TRACE", trace);
    gitRepo({ "x.txt": "no-maintenance" });
    const log = readFileSync(trace, "utf8");
    expect(log).toContain("commit");
    expect(log).not.toContain("maintenance run");
  });

  it("cleanup removes the copy and keeps the template", () => {
    const first = gitRepo();
    cleanup();
    expect(existsSync(first)).toBe(false);
    const before = gitRepoStats();
    const second = gitRepo();
    expect(gitRepoStats().copied - before.copied).toBe(1);
    expectDefault(second);
  });
});

describe("run", () => {
  it("names ENOENT when the command does not exist", () => {
    let message = "";
    try {
      run("zero-no-such-command-xyz", [], tempDir());
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain("zero-no-such-command-xyz");
    expect(message).toContain("ENOENT");
    expect(message).not.toContain("undefined");
  });

  it("names the signal of a killed process", () => {
    const message = runFailure("git", ["init"], { status: null, signal: "SIGKILL", error: undefined, stderr: undefined });
    expect(message).toContain("git init");
    expect(message).toContain("SIGKILL");
    expect(message).not.toContain("undefined");
  });

  it("keeps stderr and the exit status of a failing command", () => {
    const repo = gitRepo();
    expect(() => run("git", ["rev-parse", "--verify", "no-such-ref"], repo)).toThrow(
      expect.objectContaining({ message: expect.stringMatching(/^git rev-parse --verify no-such-ref: .*exit 128.*fatal/s) }),
    );
  });

  it("returns the trimmed stdout on success", () => {
    expect(run("git", ["rev-parse", "--abbrev-ref", "HEAD"], gitRepo())).toBe("main");
  });
});

describe("conflict suites", () => {
  it.each(["automerge-conflicts.test.ts", "conflict-agents.test.ts"])("%s sets its own test timeout of at least 180 s", (file) => {
    const source = readFileSync(join(import.meta.dirname, file), "utf8");
    const match = source.match(/vi\.setConfig\(\{\s*testTimeout:\s*([\d_]+)\s*\}\)/);
    expect(match).not.toBeNull();
    expect(Number(match![1]!.replace(/_/g, ""))).toBeGreaterThanOrEqual(180_000);
  });
});
