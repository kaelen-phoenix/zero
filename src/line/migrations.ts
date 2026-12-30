import { posix } from "node:path";
import { spawnGit, tryGit } from "../shell.js";
import { FACTORY_IDENTITY } from "../workspace.js";

/**
 * Duplicate migration versions when the base is merged into a branch: two migrations of the same folder with the
 * same version (`0122_users.sql` and `0122_orders.sql`, or the same 14-digit timestamp) make the migrator fail, so
 * the branch's file takes the next free version, keeping its zero-padding and its suffix.
 */

const MIGRATION = /^(\d+)(_.+)$/;
const TIMESTAMP_DIGITS = 14;

interface Migration {
  path: string;
  dir: string;
  version: string;
  suffix: string;
}

function parse(path: string): Migration | undefined {
  const dir = posix.dirname(path);
  if (!dir.split("/").includes("migrations")) return undefined;
  const m = MIGRATION.exec(posix.basename(path));
  return m ? { path, dir, version: m[1]!, suffix: m[2]! } : undefined;
}

const lines = (out: string | undefined) => (out ?? "").split("\0").filter(Boolean);

/** The next version after every one in use: for timestamps the greatest plus one, which sorts after all of them. */
function nextVersion(used: string[], like: string): string {
  const top = used.reduce((max, v) => (BigInt(v) > max ? BigInt(v) : max), 0n);
  return String(top + 1n).padStart(like.length, "0");
}

export interface Renumbered {
  /** Migrations renamed to a new version. */
  renamed: number;
  /** Paths still in conflict afterwards (empty for a merge that was clean or only conflicted on migrations). */
  remaining: string[];
}

/**
 * Renames the migrations `head` added whose version the base commit also uses, in the work copy where the base was
 * just merged into `head`. A clean merge (`merged`) is amended; with conflicts the merge stays in progress, the
 * add/add conflicts of migrations are resolved (the base's file stays, the branch's content takes the new version)
 * and the paths still conflicted are returned for the usual flow.
 */
export function renumberMigrations(cwd: string, side: { head: string; baseCommit: string }, merged: boolean): Renumbered {
  const none: Renumbered = { renamed: 0, remaining: unmerged(cwd) };
  const fork = tryGit(["merge-base", side.head, side.baseCommit], cwd);
  if (!fork) return none;
  const added = lines(tryGit(["diff", "--name-only", "--diff-filter=A", "-z", `${fork}..${side.head}`], cwd) ?? "").map(parse).filter((m): m is Migration => !!m);
  if (!added.length) return none;
  const baseFiles = lines(tryGit(["ls-tree", "-r", "--name-only", "-z", side.baseCommit], cwd)).map(parse).filter((m): m is Migration => !!m);
  const headFiles = lines(tryGit(["ls-tree", "-r", "--name-only", "-z", side.head], cwd)).map(parse).filter((m): m is Migration => !!m);
  const taken = (m: Migration) => baseFiles.some((b) => b.dir === m.dir && b.version === m.version);
  const conflicted = new Set(unmerged(cwd));
  const colliding = added.filter((m) => taken(m) && (conflicted.has(m.path) || !baseFiles.some((b) => b.path === m.path)));
  if (!colliding.length) return none;

  const used = new Map<string, string[]>();
  const versions = (dir: string) => {
    if (!used.has(dir)) used.set(dir, [...baseFiles, ...headFiles].filter((f) => f.dir === dir).map((f) => f.version));
    return used.get(dir)!;
  };
  let renamed = 0;
  for (const m of colliding) {
    const list = versions(m.dir);
    const target = posix.join(m.dir, `${nextVersion(list, m.version)}${m.suffix}`);
    if (!conflicted.has(m.path)) {
      if (spawnGit(["mv", "--", m.path, target], cwd).status !== 0) continue;
    } else if (!splitAddAdd(cwd, m.path, target)) continue;
    list.push(posix.basename(target).match(MIGRATION)![1]!);
    renamed++;
  }
  if (merged && renamed) spawnGit([...FACTORY_IDENTITY, "commit", "-q", "--amend", "--no-edit"], cwd);
  return { renamed, remaining: unmerged(cwd) };
}

function unmerged(cwd: string): string[] {
  return lines(tryGit(["diff", "--name-only", "--diff-filter=U", "-z"], cwd));
}

/** Resolves an add/add conflict: the base's side (stage 3) stays at `path`, the branch's side (stage 2) goes to `target`. */
function splitAddAdd(cwd: string, path: string, target: string): boolean {
  const r = spawnGit(["ls-files", "-u", "-z", "--", path], cwd);
  if (r.status !== 0) return false;
  const stages = new Map<string, { mode: string; sha: string }>();
  for (const e of lines(r.stdout)) {
    const m = /^(\d+) ([0-9a-f]+) ([123])\t/.exec(e);
    if (m) stages.set(m[3]!, { mode: m[1]!, sha: m[2]! });
  }
  const ours = stages.get("2");
  const theirs = stages.get("3");
  if (stages.has("1") || !ours || !theirs) return false;
  const put = (at: string, s: { mode: string; sha: string }) =>
    spawnGit(["update-index", "--add", "--cacheinfo", `${s.mode},${s.sha},${at}`], cwd).status === 0 && spawnGit(["checkout-index", "-f", "--", at], cwd).status === 0;
  return put(path, theirs) && put(target, ours);
}
