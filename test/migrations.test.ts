import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { renumberMigrations } from "../src/line/migrations.js";
import { spawnGit } from "../src/shell.js";
import { cleanup, gitIn, gitRepo, writeTree } from "./helpers.js";

afterEach(cleanup);

/** A repo whose main and branch diverge: `base` lands on main, `branch` on the branch; then main is merged into the branch. */
function merged(initial: Record<string, string>, base: Record<string, string>, branch: Record<string, string>) {
  const repo = gitRepo({ "README.md": "# demo\n", ...initial });
  gitIn(repo, "checkout", "-q", "-b", "job");
  writeTree(repo, branch);
  gitIn(repo, "add", "-A");
  gitIn(repo, "commit", "-q", "-m", "branch");
  const head = gitIn(repo, "rev-parse", "HEAD");
  gitIn(repo, "checkout", "-q", "main");
  writeTree(repo, base);
  gitIn(repo, "add", "-A");
  gitIn(repo, "commit", "-q", "-m", "base");
  const baseCommit = gitIn(repo, "rev-parse", "HEAD");
  gitIn(repo, "checkout", "-q", "job");
  const r = spawnGit(["-c", "user.name=t", "-c", "user.email=t@t", "merge", "--no-edit", baseCommit], repo);
  const clean = r.status === 0;
  const result = renumberMigrations(repo, { head, baseCommit }, clean);
  return { repo, result, clean, files: () => gitIn(repo, "ls-files").split("\n").filter((f) => f.includes("migrations/")) };
}

describe("renumberMigrations", () => {
  it("gives the branch's migration the next free version when the names differ", () => {
    const m = merged({}, { "migrations/0122_users.sql": "users\n" }, { "migrations/0122_orders.sql": "orders\n" });
    expect(m.result).toEqual({ renamed: 1, remaining: [] });
    expect(m.files()).toEqual(["migrations/0122_users.sql", "migrations/0123_orders.sql"]);
    expect(readFileSync(join(m.repo, "migrations/0123_orders.sql"), "utf8")).toBe("orders\n");
    expect(readFileSync(join(m.repo, "migrations/0122_users.sql"), "utf8")).toBe("users\n");
    expect(gitIn(m.repo, "status", "--porcelain")).toBe("");
    expect(gitIn(m.repo, "rev-list", "--parents", "-n", "1", "HEAD").split(" ")).toHaveLength(3);
    expect(gitIn(m.repo, "ls-tree", "-r", "--name-only", "HEAD")).not.toContain("0122_orders");
  });

  it("resolves an add/add of the same name: the base keeps it, the branch's content is the next version", () => {
    const m = merged({}, { "migrations/0122_x.sql": "base\n" }, { "migrations/0122_x.sql": "branch\n" });
    expect(m.clean).toBe(false);
    expect(m.result).toEqual({ renamed: 1, remaining: [] });
    expect(readFileSync(join(m.repo, "migrations/0122_x.sql"), "utf8")).toBe("base\n");
    expect(readFileSync(join(m.repo, "migrations/0123_x.sql"), "utf8")).toBe("branch\n");
    gitIn(m.repo, "commit", "-q", "--no-edit");
    expect(gitIn(m.repo, "status", "--porcelain")).toBe("");
  });

  it("skips versions the base already uses", () => {
    const m = merged({}, { "migrations/0122_users.sql": "u\n", "migrations/0123_roles.sql": "r\n" }, { "migrations/0122_orders.sql": "o\n" });
    expect(m.files()).toContain("migrations/0124_orders.sql");
    expect(m.files()).toHaveLength(3);
  });

  it("renames timestamped migrations to one after the highest in the folder", () => {
    const m = merged(
      {},
      { "db/migrations/20261230101500_users.sql": "u\n", "db/migrations/20261231000000_later.sql": "l\n" },
      { "db/migrations/20261230101500_orders.sql": "o\n" },
    );
    expect(m.result.renamed).toBe(1);
    expect(m.files()).toEqual(["db/migrations/20261230101500_users.sql", "db/migrations/20261231000000_later.sql", "db/migrations/20261231000001_orders.sql"]);
  });

  it("renames nothing when no version collides", () => {
    const m = merged({}, { "migrations/0122_users.sql": "u\n" }, { "migrations/0123_orders.sql": "o\n" });
    expect(m.result).toEqual({ renamed: 0, remaining: [] });
    expect(m.files()).toEqual(["migrations/0122_users.sql", "migrations/0123_orders.sql"]);
  });

  it("leaves the other conflicts for the usual flow", () => {
    const m = merged({ "a.txt": "0\n" }, { "migrations/0122_x.sql": "base\n", "a.txt": "base\n" }, { "migrations/0122_x.sql": "branch\n", "a.txt": "branch\n" });
    expect(m.result).toEqual({ renamed: 1, remaining: ["a.txt"] });
    expect(existsSync(join(m.repo, "migrations/0123_x.sql"))).toBe(true);
  });
});
