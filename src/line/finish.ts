import { AGENT_STATIONS, type FactoryConfig } from "../config.js";
import { log } from "../log.js";
import { tryGit } from "../shell.js";
import { recordCleanup } from "./cleanup.js";
import { dropJobRefs, jobRefsKey } from "./job-refs.js";
import { migrationHoldKey } from "./migration-delivery.js";
import { readKvJson } from "../state/kv.js";
import type { MergeState } from "./automerge.js";
import { FINAL_STATUSES, type Delivery, type Job, type Question, type Store } from "../state/store.js";
import { APPROVAL_SPAN } from "../telemetry/metrics.js";
import type { Tracer } from "../telemetry/tracer.js";
import type { NewPost, Townhall } from "../townhall/index.js";
import { checkedOutAt, removeWorkCopy } from "../workspace.js";

export interface LedgerDeps {
  config: FactoryConfig;
  store: Store;
  tracer: Tracer;
  townhall: Townhall;
  now?: () => Date;
  /** Removes a finished job's work copy; tests inject a failing one. */
  removeCopy?: (repo: string, path: string) => void;
}

/**
 * A delivered job taken back to update its pull request with the base: the tip
 * the pull request had, and how far the merge went. While this exists, the job
 * can only end delivered, with its pull request as it found it or updated.
 */
export interface PrRefresh {
  head: string;
  /** The owner had approved integrating the code before this update. */
  approved?: boolean;
  started?: boolean;
  /** The commit of the base being merged: a remote-tracking ref is shared and moves during the job, and this merge must not move with it. */
  baseCommit?: string;
  /** The files that were in conflict; absent when the merge was clean. */
  paths?: string[];
  /** The merge is committed on the branch. */
  resolved?: boolean;
  /** Taken back to fix its failed checks, not to merge the base: what the checks said. Nothing of the base is merged. */
  checks?: string;
}

export const mergeKey = (jobId: string) => `automerge:${jobId}`;

/** Moves a pending requested merge to the tip zero pushed updating its pull request. */
export function pinRequest(store: Pick<Store, "getKv" | "setKv">, jobId: string, head: string): void {
  const state = readKvJson<MergeState>(store, mergeKey(jobId));
  if (state?.requested) store.setKv(mergeKey(jobId), JSON.stringify({ ...state, requestedHead: head } satisfies MergeState));
}

/**
 * Ends the requested merge of a pull request whose update gave up: what its branch holds now was never verified.
 * A line with `autoMerge` merges on its own, request or not.
 */
function dropRequest(store: Pick<Store, "getKv" | "setKv">, job: Job, at: string): void {
  const state = readKvJson<MergeState>(store, mergeKey(job.id));
  if (!state?.requested || job.delivery?.autoMerge) return;
  const { requested: _via, requestedHead: _head, ...rest } = state;
  const why = "falló la actualización con la rama base: revisalo y pedilo de nuevo";
  store.setKv(mergeKey(job.id), JSON.stringify({ ...rest, status: "blocked", why, blockedSince: at } satisfies MergeState));
}

export const prRefreshKey = (jobId: string) => `pr-refresh:${jobId}`;
/** The verified findings of zero's performance reviewer that did not block its last passing run: the pull request lists them. */
export const performanceFindingsKey = (jobId: string) => `performance-findings:${jobId}`;
/** The `## Para aprender` section made for a commit of the job (`{ head, section }`, empty when it could not be made), so resuming the integration does not ask again. */
export const learningKey = (jobId: string) => `learning:${jobId}`;

export function prRefresh(store: Pick<Store, "getKv">, jobId: string): PrRefresh | undefined {
  const raw = store.getKv(prRefreshKey(jobId));
  return raw ? (JSON.parse(raw) as PrRefresh) : undefined;
}

export function engineSummary(config: FactoryConfig): string {
  return AGENT_STATIONS.map((s) => `${s}=${config.stations[s].engine ?? config.engine}`).join(", ");
}

export function describeDelivery(d: Delivery): string {
  if (d.mode === "merge") return `integrado en la rama base (${d.commit?.slice(0, 8)})`;
  if (d.mode === "pull-request") return `solicitud de cambio ${d.url}`;
  return `rama ${d.branch} lista`;
}

export const STANDING_APPROVAL_SPAN = "zero.protected.standing";
export interface StandingApproval {
  glob: string;
  paths: string[];
}
const standingApprovalsKey = (jobId: string) => `protected-standing:${jobId}`;

/** Protected paths a line's `protectedApprovals` let through for this job so far, for its report. */
export function standingApprovalsOf(store: Pick<Store, "getKv">, jobId: string): StandingApproval[] {
  try {
    return JSON.parse(store.getKv(standingApprovalsKey(jobId)) ?? "[]") as StandingApproval[];
  } catch {
    return [];
  }
}

export function recordStandingApprovals(store: Pick<Store, "getKv" | "setKv">, jobId: string, approved: StandingApproval[]): void {
  const kept = standingApprovalsOf(store, jobId);
  for (const a of approved) {
    const known = kept.find((k) => k.glob === a.glob);
    if (known) known.paths = [...new Set([...known.paths, ...a.paths])];
    else kept.push({ glob: a.glob, paths: [...a.paths] });
  }
  store.setKv(standingApprovalsKey(jobId), JSON.stringify(kept));
}

/** The stored reason of a job the person stopped; it speaks to them, so anything other people read goes through `reasonForOthers`. */
export const STOPPED_BY_YOU = "Lo detuviste vos.";

/** The stored reason of a job the person rejected, with their note when there is one. */
export const rejectedByYou = (note?: string) => `Lo rechazaste vos${note ? `: ${note}` : "."}`;

/** The stored reason of a job the person discarded, with their reason when there is one. */
export const discardedByYou = (reason?: string) => `Lo descartaste vos${reason ? `: ${reason}` : "."}`;

/** The stored reason of a failed job the factory closed on its own because its work is already in. */
export const discardedByFactory = (why: string) => `Descartado por la fábrica: ${why}.`;

/** Whether the factory closed the job because its work is already in the base branch. */
export const closedAsAlreadyIn = (job: Pick<Job, "status" | "reason">) => job.status === "stopped" && !!job.reason?.startsWith("Descartado por la fábrica: ");

/** The stored reason of a job whose claim another machine of a distributed factory took over: this copy ends without pushing, integrating or telling its origin. */
export const LOST_TO_ANOTHER = "Lo retomó otra máquina de la fábrica.";

/** The stored reason of a local job for a request another machine had already queued. */
export const TAKEN_BY_ANOTHER = "Lo tomó otra máquina de la fábrica.";

/** The stored reason of a local copy of a job another machine finished. */
export const endedOn = (name: string) => `Lo terminó la máquina ${name}.`;

/** A job that ended because another machine has it: its origin (issue, Linear, Jira) hears about it from that machine, never from this one. */
export function endedElsewhere(job: Pick<Job, "status" | "reason">): boolean {
  if (!FINAL_STATUSES.includes(job.status) || !job.reason) return false;
  return job.reason === LOST_TO_ANOTHER || job.reason === TAKEN_BY_ANOTHER || /^Lo terminó la máquina .+\.$/.test(job.reason);
}

/** A stored reason in the third person, for issues, the reply station and the townhall. Any other reason stays as it is. */
export function reasonForOthers(reason: string): string {
  return reason.replace(/^Lo detuviste vos/, "Lo detuvo la persona responsable").replace(/^Lo rechazaste vos/, "Lo rechazó la persona responsable").replace(/^Lo descartaste vos/, "Lo descartó la persona responsable");
}

/**
 * Parks a job until the owner answers, recording how long the factory waited.
 * `onTimeout` overrides the configured default answer, for gates that must
 * never pass without a human.
 */
export function askOwner(deps: LedgerDeps, job: Job, q: Omit<Question, "askedAt" | "expiresAt" | "onTimeout">, opts: { onTimeout?: Question["onTimeout"] } = {}): Job {
  const now = (deps.now ?? (() => new Date()))();
  const spanId = `approval-${job.id}-${now.getTime()}`;
  deps.tracer.start(APPROVAL_SPAN, { id: spanId, jobId: job.id, parentId: deps.tracer.jobSpanId(job.id), attrs: { "zero.question": q.kind } });
  const { timeoutHours } = deps.config.approvals;
  const onTimeout = opts.onTimeout ?? deps.config.approvals.onTimeout;
  return deps.store.updateJob(job.id, {
    status: "waiting",
    question: {
      ...q,
      data: { ...q.data, spanId },
      askedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + timeoutHours * 3_600_000).toISOString(),
      onTimeout,
    },
  });
}

/** Ends the approval span of a pending question, if any. */
export function closeQuestion(deps: LedgerDeps, job: Job, answer: string) {
  const spanId = job.question?.data?.spanId;
  if (typeof spanId === "string") deps.store.endSpan(spanId, (deps.now ?? (() => new Date()))().toISOString(), "ok", { "zero.answer": answer });
}

/**
 * Every way a job ends goes through here: final status, the job span, the
 * townhall report and removal of the work copy (the branch is kept). An update
 * of a pull request that did not get pushed leaves the job delivered as it was,
 * with its branch back at the tip on record, so the pull request stays watched.
 */
export async function finalizeJob(
  deps: LedgerDeps,
  job: Job,
  status: "delivered" | "failed" | "stopped",
  opts: { reason?: string; delivery?: Delivery } = {},
): Promise<Job> {
  if (job.question) closeQuestion(deps, job, "closed");
  const refresh = prRefresh(deps.store, job.id);
  const gaveUp = refresh && status !== "delivered" ? refresh : undefined;
  const outcome = gaveUp ? "delivered" : status;
  const delivery = gaveUp ? job.delivery : opts.delivery;
  const done = deps.store.finishJob(job.id, outcome, {
    reason: gaveUp ? undefined : opts.reason,
    delivery,
    ...(outcome === "delivered" && { checkpoint: "delivered" as const }),
  });
  deps.store.endSpan(deps.tracer.jobSpanId(job.id), done.finishedAt!, outcome === "failed" ? "error" : "ok", {
    "zero.outcome": outcome,
    "zero.attempts": done.attempt,
    "zero.cost.usd": done.costUsd,
  });

  // A copy that cannot be removed now (EBUSY on Windows) never changes how the job ended: the daemon retries it.
  const line = deps.config.lines.find((l) => l.name === job.line);
  if (line && done.worktree) {
    try {
      (deps.removeCopy ?? removeWorkCopy)(line.repo, done.worktree);
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      log.warn("work copy cleanup failed; retrying in the background", { job: job.id, path: done.worktree, error });
      recordCleanup(deps.store, job.id, { repo: line.repo, path: done.worktree, error, since: (deps.now ?? (() => new Date()))().toISOString() });
    }
  }
  if (gaveUp) {
    dropRequest(deps.store, done, done.finishedAt!);
    log.warn("pull request not updated", { job: job.id, status, reason: opts.reason });
    const branch = delivery?.branch;
    if (line && branch && !checkedOutAt(line.repo, branch)) tryGit(["update-ref", `refs/heads/${branch}`, gaveUp.head], line.repo);
  }
  if (refresh) deps.store.deleteKv(prRefreshKey(job.id));
  deps.store.deleteKv(performanceFindingsKey(job.id));
  // A failed or stopped job keeps it: retried, it still waits for that first pull request instead of opening another.
  if (outcome === "delivered") deps.store.deleteKv(migrationHoldKey(job.id));
  deps.store.deleteKv(learningKey(job.id));
  if (line) dropJobRefs(line.repo, job.id);
  deps.store.deleteKv(jobRefsKey(job.id));

  const standing = standingApprovalsOf(deps.store, job.id);
  deps.store.deleteKv(standingApprovalsKey(job.id));
  const standingNote = standing.length ? `Rutas protegidas aprobadas de antemano (línea ${done.line}): ${standing.map((a) => `${a.glob} → ${a.paths.join(", ")}`).join("; ")}.` : "";

  const topic = done.title ?? done.request.slice(0, 80);
  const posts: NewPost[] = [
    {
      kind: "run",
      line: done.line,
      job: done.id,
      source: "zero",
      topic,
      body: [outcome === "delivered" && delivery ? describeDelivery(delivery) : reasonForOthers(opts.reason ?? status).slice(0, 500), standingNote].filter(Boolean).join("\n"),
      data: {
        status: outcome,
        attempts: done.attempt,
        costUsd: done.costUsd,
        durationMs: Date.parse(done.finishedAt!) - Date.parse(done.createdAt),
        engines: engineSummary(deps.config),
        delivery: delivery && describeDelivery(delivery),
        ...(standing.length && { protectedApprovals: standing }),
      },
    },
  ];
  if (outcome === "failed" && !endedElsewhere({ status: "failed", reason: opts.reason })) posts.push({ kind: "blocker", line: done.line, job: done.id, source: "zero", topic, body: (opts.reason ?? "").slice(0, 1000) });
  if (gaveUp) posts.push({ kind: "blocker", line: done.line, job: done.id, source: "zero", topic, body: `${gaveUp.checks ? "No se arreglaron los checks del pull request" : "No se actualizó el pull request con la rama base"}: ${reasonForOthers(opts.reason ?? status)}`.slice(0, 1000) });
  await deps.townhall.publish(posts);
  return done;
}
