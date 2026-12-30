import type { LineConfig } from "../config.js";
import { readKvJson } from "../state/kv.js";
import type { PrRefresh } from "./finish.js";
import type { Job, Store } from "../state/store.js";
import { git, tryGit } from "../shell.js";
import type { ChangedFile, WorkCopy } from "../workspace.js";
import { splitChange, type SplitParts } from "./migration-split.js";

/**
 * Delivering a change's migrations first: the branch of the first pull request and the record of a job that waits
 * for it. While the record is there and not released, the job stays queued and nothing runs it.
 */

export interface MigrationHold {
  /** The first pull request. */
  url: string;
  branch: string;
  /** The head zero verified and published. */
  head: string;
  openedAt: string;
  /** The migration is confirmed: the job goes on with the rest and is never split again. */
  released?: boolean;
  /** What the last look saw, as the status shows it. */
  why?: string;
  /** The pull request is behind its base: the job runs once to bring the base into it. */
  update?: boolean;
  updates?: number;
  /** When zero last pushed to it. */
  pushedAt?: string;
  /** Migrations an update renumbered, to be renamed the same way on the job's branch. */
  renamed?: { from: string; to: string }[];
  /** Cancelled runs run again so far. */
  reruns?: number;
  /** When zero first saw it merged, or the person last asked to look again, and the commit that merged it. */
  merged?: { commit: string; at: string };
  /** The person in charge was asked: approving starts the terms again. */
  asked?: boolean;
  /** The base merged into the job's branch once released; the same as a pull request update's mark. */
  merge?: PrRefresh;
}

const HOLD = "migration-hold:";
export const migrationHoldKey = (jobId: string) => `${HOLD}${jobId}`;

export const migrationRecord = (store: Pick<Store, "getKv">, jobId: string) => readKvJson<MigrationHold>(store, migrationHoldKey(jobId));

export const saveMigrationRecord = (store: Pick<Store, "setKv">, jobId: string, record: MigrationHold) => store.setKv(migrationHoldKey(jobId), JSON.stringify(record));

/** The record while the job waits for its first pull request. */
export function migrationHold(store: Pick<Store, "getKv">, jobId: string): MigrationHold | undefined {
  const record = migrationRecord(store, jobId);
  return record && waits(record) ? record : undefined;
}

const waits = (record: MigrationHold) => !record.released && !record.update;

/** Every waiting job's record by job id, in one query. */
export function migrationHolds(store: Pick<Store, "kvWithPrefix">): Map<string, MigrationHold> {
  const holds = new Map<string, MigrationHold>();
  for (const [key, value] of store.kvWithPrefix(HOLD)) {
    const record = readKvJson<MigrationHold>({ getKv: () => value }, key);
    if (record && waits(record)) holds.set(key.slice(HOLD.length), record);
  }
  return holds;
}

/** The two parts of a job's change when its line delivers migrations first and this job may be split. */
export function splitsDelivery(line: LineConfig, job: Job, updates: boolean, files: ChangedFile[]): SplitParts | undefined {
  if (!line.migrations || updates || job.delivery || job.source?.kind === "pull-request" || job.approvals.migrationTogether) return undefined;
  return splitChange(files, line.migrations);
}

export const migrationBranch = (jobId: string) => `zero/${jobId}-migracion`;

/**
 * Leaves the work copy on the first part's branch: where the job's branch parted from the base, plus only `files`
 * as the job's branch has them, in one commit. An earlier identical commit is kept, so a retry pushes the same head.
 */
export function checkoutFirstPart(copy: WorkCopy, branch: string, files: ChangedFile[], message: string): void {
  const source = git(["rev-parse", "HEAD"], copy.cwd);
  const fork = git(["merge-base", copy.base, source], copy.cwd);
  const previous = tryGit(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], copy.cwd);
  git(["checkout", "-q", "-f", "-B", branch, fork], copy.cwd);
  // What the job's branch ignored may not be ignored here: it must not reach the commit.
  copy.discardChanges();
  const removed = files.filter((f) => f.status === "D").map((f) => f.path);
  const written = files.filter((f) => f.status !== "D").map((f) => f.path);
  if (written.length) git(["--literal-pathspecs", "checkout", "-q", source, "--", ...written], copy.cwd);
  if (removed.length) git(["--literal-pathspecs", "rm", "-q", "--ignore-unmatch", "--", ...removed], copy.cwd);
  copy.commitAll(message);
  const same = (a: string, b: string) => tryGit(["rev-parse", a], copy.cwd) === tryGit(["rev-parse", b], copy.cwd);
  if (previous && same(`${previous}^{tree}`, "HEAD^{tree}") && same(`${previous}^`, "HEAD^")) git(["reset", "-q", "--hard", previous], copy.cwd);
}

/** Puts the work copy back on the job's branch, also after a run cut short while it was on the first part's. */
export function restoreJobBranch(copy: WorkCopy, jobId: string): void {
  if (tryGit(["symbolic-ref", "--short", "-q", "HEAD"], copy.cwd) !== migrationBranch(jobId)) return;
  copy.discardChanges();
  git(["checkout", "-q", "-f", copy.branch], copy.cwd);
}
