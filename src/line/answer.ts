import type { Approvals, Dependency, Job } from "../state/store.js";
import { dependencyName } from "./after.js";
import { closeQuestion, finalizeJob, rejectedByYou, type LedgerDeps } from "./finish.js";

export type Decision = "approve" | "reject";

/** What approving each kind of question allows, so the runner does not ask again. */
function granted(job: Job): Approvals {
  const q = job.question!;
  const a = { ...job.approvals };
  switch (q.kind) {
    case "spec-ready":
      a.spec = true;
      break;
    case "before-integrate":
      a.integrate = true;
      break;
    case "protected-path":
      a.protectedPaths = [...(a.protectedPaths ?? []), ...((q.data?.paths as string[] | undefined) ?? [])];
      break;
    case "budget-exceeded":
      a.extraBudgetUsd = (a.extraBudgetUsd ?? 0) + Number(q.data?.extraUsd ?? 0);
      break;
    case "integration-blocked":
      a.retryIntegration = true;
      break;
    case "migration-split":
      a.migrationTogether = true;
      break;
    case "egress-suspicious":
      a.egressSeq = Math.max(a.egressSeq ?? 0, Number(q.data?.seq ?? 0));
      break;
  }
  return a;
}

/** The job's dependencies once the broken ones it asked about are waived. */
function waived(job: Job): Dependency[] {
  const asked = (job.question!.data?.dependencies as string[] | undefined) ?? [];
  return (job.after ?? []).map(({ note: _note, ...d }) => (!d.done && asked.includes(dependencyName(d)) ? { ...d, done: "waived" } : d));
}

/**
 * Applies the owner's answer to a waiting job. Approving puts it back in the
 * queue to continue after the approved point; rejecting stops it.
 */
export async function answerJob(deps: LedgerDeps, job: Job, decision: Decision, note?: string, opts: { expired?: boolean } = {}): Promise<Job> {
  if (job.status !== "waiting" || !job.question) throw new Error(`El trabajo ${job.id} no está esperando una respuesta (estado: ${job.status}).`);
  if (decision === "reject") {
    const kept = (job.question.kind === "integration-blocked" || job.question.kind === "migration-split" || job.question.kind === "migration-wait" || job.source?.kind === "initiative") && job.branch ? ` La rama ${job.branch} queda disponible.` : "";
    return finalizeJob(deps, job, "stopped", { reason: `${opts.expired ? `Se rechazó solo: ${note}.` : rejectedByYou(note)}${kept}` });
  }
  return approveJob(deps, job);
}

/** The approving half of `answerJob`, synchronous so it can run inside a store transaction. */
export function approveJob(deps: LedgerDeps, job: Job): Job {
  if (job.status !== "waiting" || !job.question) throw new Error(`El trabajo ${job.id} no está esperando una respuesta (estado: ${job.status}).`);
  closeQuestion(deps, job, "approve");
  return deps.store.updateJob(job.id, { status: "queued", question: null, approvals: granted(job), ...(job.question.kind === "dependency" && { after: waived(job) }) });
}
