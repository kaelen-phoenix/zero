import type { FactoryContext } from "../app.js";
import type { LineConfig } from "../config.js";
import { GithubHalted, isRateLimit } from "../github-quota.js";
import { linePaused } from "../line-pause.js";
import { log } from "../log.js";
import type { Job } from "../state/store.js";
import { MAX_CANCELLED_RERUNS, MAX_REFRESHES, mergeDecision, pullRequestOf, type MergeApi } from "./automerge.js";
import type { DeployApi, WorkflowRun } from "./deploy.js";
import { askOwner } from "./finish.js";
import { migrationHolds, migrationRecord, saveMigrationRecord, type MigrationHold } from "./migration-delivery.js";
import { closingIssue } from "./runner.js";

/**
 * Follows the first pull request of the jobs held by a migration, polled by the daemon: merges it on lines with
 * `autoMerge` (only at the head zero verified), asks the job to update it when behind, and once merged waits for
 * the line's `applied` workflows on the merge commit before releasing the job. Whatever cannot go on is asked to
 * the person in charge; nothing here spends attempts.
 */

export type MigrationApi = MergeApi & Pick<DeployApi, "workflowRuns">;

/** A first pull request not merged in this long is asked about. */
const WATCH_MS = 14 * 24 * 3_600_000;

const fileOf = (path: string) => path.split("/").pop() ?? path;

interface Held {
  job: Job;
  line: LineConfig;
  record: MigrationHold;
}

/** Whether the job still waits as it was read: it may have been stopped while GitHub answered. */
function stillHeld(ctx: FactoryContext, jobId: string): boolean {
  const job = ctx.store.getJob(jobId);
  return job?.status === "queued" && !job.stopRequested;
}

async function ask(ctx: FactoryContext, { job, record }: Held, gh: MigrationApi, why: string): Promise<void> {
  if (!stillHeld(ctx, job.id)) return;
  const text = `La migración del trabajo ${job.id} no se puede confirmar: ${why}\nPrimera parte: ${record.url}\n\nSi aprobás, vuelvo a mirar con un plazo nuevo. Si rechazás, el trabajo se detiene y la rama ${job.branch} queda.`;
  ctx.store.transaction(() => {
    saveMigrationRecord(ctx.store, job.id, { ...record, asked: true, why });
    askOwner(ctx, ctx.store.getJob(job.id)!, { kind: "migration-wait", text }, { onTimeout: "reject" });
  });
  log.warn("migration not confirmed; asking the person in charge", { job: job.id, url: record.url });
  // A job from an issue has its question posted by the intake; a proposal's issue hears of it here.
  const issue = job.source?.kind === "github-issue" ? undefined : closingIssue(job, ctx.store);
  if (issue !== undefined) await gh.comment(issue, text).catch((err) => log.warn("could not tell the issue about the migration", { job: job.id, error: String(err) }));
}

/** Puts the job back to work: verify and the reviews on the rest, with the base brought in by the runner. */
function release(ctx: FactoryContext, { job, line, record }: Held): void {
  if (!stillHeld(ctx, job.id)) return;
  ctx.store.transaction(() => {
    saveMigrationRecord(ctx.store, job.id, { ...record, released: true, why: undefined });
    ctx.store.updateJob(job.id, { checkpoint: "spec", station: "verify", feedback: null, base: `${line.remote}/${line.baseBranch}` });
  });
  log.info("migration confirmed; the job goes on with the rest", { job: job.id, url: record.url });
}

/** What is still missing of the `applied` workflows on the merge commit, and whether one ended badly. */
function applied(runs: WorkflowRun[], workflows: string[]): { missing: string[]; failed: boolean } {
  let failed = false;
  const missing = workflows.flatMap((workflow) => {
    const latest = runs.filter((r) => r.name === workflow || fileOf(r.path) === workflow).sort((a, b) => b.id - a.id)[0];
    if (!latest) return [`el workflow ${workflow} no corrió sobre el commit`];
    const url = latest.url ? ` (${latest.url})` : "";
    if (latest.status !== "completed") return [`el workflow ${workflow} todavía no terminó${url}`];
    if (latest.conclusion === "success") return [];
    failed = true;
    return [`el workflow ${workflow} terminó con ${latest.conclusion ?? "error"}${url}`];
  });
  return { missing, failed };
}

async function follow(ctx: FactoryContext, held: Held, gh: MigrationApi, number: number, now: number): Promise<void> {
  const { job, line } = held;
  const at = new Date(now).toISOString();
  const save = (patch: Partial<MigrationHold>) => {
    held.record = { ...held.record, ...patch };
    if (stillHeld(ctx, job.id)) saveMigrationRecord(ctx.store, job.id, held.record);
  };
  const wait = (why: string) => save({ why });
  // Queued again after a question: it was approved.
  if (held.record.asked) {
    const { merged } = held.record;
    save({ asked: undefined, openedAt: at, updates: 0, reruns: 0, ...(merged && { merged: { ...merged, at } }) });
  }

  if (!held.record.merged) {
    const pr = await gh.pullRequest(number);
    if (pr.merged) save({ merged: { commit: pr.mergeCommitSha ?? pr.headSha, at } });
    else {
      if (!pr.open) return ask(ctx, held, gh, "el primer pull request se cerró sin fundir.");
      if (now - Date.parse(held.record.openedAt) >= WATCH_MS) return ask(ctx, held, gh, "pasaron 14 días sin que se funda el primer pull request.");
      if (pr.mergeable === false) return ask(ctx, held, gh, "el primer pull request tiene conflictos con la rama base.");
      const checks = await gh.checks(pr.headSha);
      const failed = checks.filter((c) => c.done && !c.ok && !c.cancelled);
      if (failed.length) return ask(ctx, held, gh, `fallaron los checks ${failed.map((c) => c.name).join(", ")} del primer pull request.`);
      if (!line.autoMerge) return wait("esperando que una persona funda el primer pull request");
      if (pr.headSha !== held.record.head) return wait("el primer pull request no está en el commit que zero verificó: si querés ese cambio, fundilo vos");
      const decision = mergeDecision(pr, checks, now - Date.parse(held.record.pushedAt ?? held.record.openedAt));
      if (decision.kind === "cancelled") {
        const reruns = held.record.reruns ?? 0;
        if (!gh.rerun || !decision.runs.length || reruns >= MAX_CANCELLED_RERUNS) return ask(ctx, held, gh, `${decision.why}.`);
        for (const run of decision.runs) await gh.rerun(run);
        return save({ reruns: reruns + 1, why: decision.why });
      }
      if (decision.kind !== "merge") return wait(decision.kind === "gone" ? "ya no está abierto" : decision.why);
      if (pr.base && gh.behind && (await gh.behind(pr.base, pr.headSha))) {
        const updates = held.record.updates ?? 0;
        if (updates >= MAX_REFRESHES) return ask(ctx, held, gh, `el primer pull request sigue atrás de la rama base y ya se usaron las ${MAX_REFRESHES} actualizaciones automáticas.`);
        return save({ update: true, updates: updates + 1, why: "actualizándolo con la rama base" });
      }
      if (!stillHeld(ctx, job.id)) return;
      let commit: string | undefined;
      try {
        commit = await gh.merge(number, pr.headSha);
      } catch (err) {
        if (err instanceof GithubHalted || isRateLimit(err)) throw err;
        return wait(`GitHub no lo dejó fundir: ${err instanceof Error ? err.message : String(err)}`);
      }
      save({ merged: { commit: commit ?? pr.headSha, at } });
      log.info("migration pull request merged", { job: job.id, url: held.record.url });
      await gh.deleteBranch(held.record.branch).catch((err) => log.warn("could not delete merged branch", { job: job.id, error: String(err) }));
    }
  }

  const expected = line.migrations?.applied;
  if (!expected) return release(ctx, held);
  const merged = held.record.merged!;
  const { missing, failed } = applied(await gh.workflowRuns(merged.commit), expected.workflows);
  if (!missing.length) return release(ctx, held);
  if (failed) return ask(ctx, held, gh, `${missing.join("; ")}.`);
  if (now - Date.parse(merged.at) >= expected.timeoutMinutes * 60_000) return ask(ctx, held, gh, `pasaron ${expected.timeoutMinutes} minutos desde la fusión sin confirmación: ${missing.join("; ")}.`);
  wait(`fundido; ${missing.join("; ")}`);
}

/** One pass over every job held by a migration; one that fails never stops the others. */
export async function migrationPass(ctx: FactoryContext, api: (repository: string, line?: LineConfig) => MigrationApi | undefined): Promise<void> {
  const now = (ctx.now ?? (() => new Date()))().getTime();
  const holds = migrationHolds(ctx.store);
  if (!holds.size) return;
  for (const job of ctx.store.listJobs({ status: ["queued"], limit: -1 })) {
    const record = holds.get(job.id);
    const line = ctx.config.lines.find((l) => l.name === job.line);
    if (!record || !line || job.stopRequested || linePaused(ctx.store, job.line)) continue;
    const pr = pullRequestOf(record.url);
    const gh = pr && api(pr.repository, line);
    // Read again: the look may have saved what it learned before failing.
    const note = (why: string) => {
      if (stillHeld(ctx, job.id)) saveMigrationRecord(ctx.store, job.id, { ...migrationRecord(ctx.store, job.id)!, why: why.slice(0, 300) });
    };
    if (!pr || !gh) {
      note("sin acceso a GitHub: iniciá sesión con `gh auth login` o definí GH_TOKEN");
      continue;
    }
    try {
      await follow(ctx, { job, line, record }, gh, pr.number, now);
    } catch (err) {
      if (err instanceof GithubHalted || isRateLimit(err)) {
        log.warn("migration pass cut short by the GitHub limit", { job: job.id, error: String(err) });
        return;
      }
      log.warn("could not follow a migration's pull request", { job: job.id, error: String(err) });
      note(`no se pudo consultar GitHub: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
