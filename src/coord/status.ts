import type { FactoryConfig } from "../config.js";
import { jobName } from "../format.js";
import { pullRequestOf } from "../line/automerge.js";
import { endedElsewhere } from "../line/finish.js";
import { scrubLocal } from "../line/research.js";
import { jobStage } from "../line/spec.js";
import type { MachineIdentity } from "../machine.js";
import { storedPriority } from "../priority.js";
import { FINAL_STATUSES, type Job, type Store } from "../state/store.js";
import { outbox } from "./outbox.js";
import { CONTROL, MAX_STATUS_ITEMS, MAX_STATUS_REASON, MAX_STATUS_TEXT, MAX_STATUS_TITLE, readStatusRecord, STATUS_PULL_REQUEST, statusJob, statusProposal, statusRef, TEXT_CONTROL, type ClaimRecord, type CoordApi, type StatusJob, type StatusRecord } from "./protocol.js";

/** What the other machines said of their jobs, and who holds them, as the last coordination pass read it. */
export const STATUS_KEY = "coord:status";

/** How far back a finished job is still told, and how many of them. */
export const STATUS_DAYS = 7;
const STATUS_FINISHED = 10;

export interface StoredStatus {
  records: StatusRecord[];
  /** The claims of the jobs told in `records`, not finished here or asked for from here. */
  claims: ClaimRecord[];
}

interface StatusCtx {
  store: Store;
  config: FactoryConfig;
  home?: { root: string };
}

const order = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The address of a job's GitHub pull request, without whatever follows its number. */
function deliveredPullRequest(job: Job): string | undefined {
  const pr = job.delivery?.url ? pullRequestOf(job.delivery.url) : undefined;
  const url = pr && `https://github.com/${pr.repository}/pull/${pr.number}`;
  return url && STATUS_PULL_REQUEST.test(url) ? url : undefined;
}

/** A job as this machine shows it, with its texts as they are. */
export function ownStatusJob(job: Job): StatusJob {
  const stage = FINAL_STATUSES.includes(job.status) ? undefined : jobStage(job);
  const question = job.status === "waiting" ? job.question : undefined;
  const pullRequest = deliveredPullRequest(job);
  const costUsd = Math.round(job.costUsd * 100) / 100;
  return {
    id: job.id,
    line: job.line,
    title: jobName(job),
    status: job.status,
    ...(job.station && { station: job.station }),
    ...(job.attempt && { attempt: job.attempt }),
    ...(stage && { stage }),
    priority: storedPriority(job),
    createdAt: job.createdAt,
    ...(job.finishedAt && { finishedAt: job.finishedAt }),
    ...(question && { question }),
    ...(job.reason && { reason: job.reason }),
    ...(pullRequest && { pullRequest }),
    ...(costUsd > 0 && { costUsd }),
  };
}

/** Text fit for another machine: no local paths, no secrets and nothing a terminal obeys. Whole texts first, so a cut never leaves half a secret behind. */
export function toldText(ctx: Omit<StatusCtx, "store">, line: string, value: string, max = MAX_STATUS_TEXT, control = TEXT_CONTROL): string {
  const repos = [ctx.config.lines.find((l) => l.name === line)?.repo, ctx.home?.root].filter((r) => r !== undefined);
  const shown = value.replace(/\r\n?/g, "\n").replace(control, " ");
  return repos.reduce((out, repo) => scrubLocal(out, { repo }), shown).trim().slice(0, max);
}

const toldTitle = (ctx: StatusCtx, line: string, value: string) => toldText(ctx, line, value, MAX_STATUS_TITLE, CONTROL);

/** A job as the other machines are told of it, with its texts clean; undefined when it does not fit a record. */
export function toldJob(ctx: StatusCtx, job: Job): StatusJob | undefined {
  const title = (value: string) => toldTitle(ctx, job.line, value);
  const clean = ownStatusJob({ ...job, request: title(job.request), title: job.title && title(job.title) });
  const { stage, question, reason: why, ...rest } = clean;
  const reason = why && toldText(ctx, job.line, why, MAX_STATUS_REASON);
  return statusJob({
    ...rest,
    title: clean.title || job.id,
    ...(stage && { stage: { ...stage, title: title(stage.title) } }),
    ...(question && { question: { ...question, text: toldText(ctx, job.line, question.text) } }),
    ...(reason && { reason }),
  });
}

/** What this machine tells the others: its jobs, but not those another machine finished, and the proposals that wait. */
export function ownStatus(ctx: StatusCtx, id: string, now: Date): StatusRecord {
  const { store } = ctx;
  const listed = (status: Job["status"]) => store.listJobs({ status: [status], limit: -1 });
  const finished = store
    .finishedSince(new Date(now.getTime() - STATUS_DAYS * 86_400_000))
    .filter((j) => FINAL_STATUSES.includes(j.status) && !endedElsewhere(j))
    .slice(-STATUS_FINISHED);
  const open = [...listed("running"), ...listed("waiting"), ...listed("queued")].slice(0, MAX_STATUS_ITEMS - STATUS_FINISHED);
  return {
    id,
    at: now.toISOString(),
    jobs: [...open, ...finished].map((j) => toldJob(ctx, j)).filter((j) => j !== undefined).sort(order),
    proposals: store
      .listProposals({ status: ["pending"] })
      .slice(-MAX_STATUS_ITEMS)
      .map((p) => statusProposal({ ...p, title: toldTitle(ctx, p.line, p.title) || p.id, why: toldText(ctx, p.line, p.why), change: toldText(ctx, p.line, p.change) }))
      .filter((p) => p !== undefined)
      .sort(order),
  };
}

/**
 * The status's share of the coordination pass, only with the protocol on and
 * after the queue, whose `claims` say which machine has each job: the valid
 * records of the other machines, alive or not, are kept in kv for the view of
 * the whole factory, and this machine's `status/<id>` is written when it says
 * something new (a finished job that only grew old is no change).
 */
export async function statusPass(ctx: StatusCtx, api: CoordApi, machine: MachineIdentity, claims: Map<string, ClaimRecord>, now: Date): Promise<void> {
  const { store } = ctx;
  const refs = await api.list(statusRef(""));
  const all = refs.map(readStatusRecord).filter((r) => r !== undefined);
  const records = all.filter((r) => r.id !== machine.id);
  const open = store.listJobs({ status: ["queued", "running", "waiting"], limit: -1 });
  const asked = outbox(store).flatMap((e) => (e.kind === "request" ? [e.record] : []));
  const ids = new Set([...open, ...records.flatMap((r) => r.jobs), ...asked].map((j) => j.id));
  store.setKv(STATUS_KEY, JSON.stringify({ records, claims: [...claims.values()].filter((c) => ids.has(c.job)) } satisfies StoredStatus));

  const own = ownStatus(ctx, machine.id, now);
  const published = all.find((r) => r.id === machine.id);
  const oldest = new Date(now.getTime() - STATUS_DAYS * 86_400_000).toISOString();
  const content = (r: StatusRecord | undefined) => JSON.stringify([r?.jobs.filter((j) => !j.finishedAt || j.finishedAt >= oldest) ?? [], r?.proposals ?? []]);
  if (content(published) === content(own)) return;
  await api.write(statusRef(machine.id), JSON.stringify(own));
}

/** What the last pass kept of the other machines; nothing when it does not read. */
export function readStatus(store: Store): StoredStatus {
  const raw = store.getKv(STATUS_KEY);
  try {
    const v = raw ? (JSON.parse(raw) as StoredStatus | null) : undefined;
    if (v && Array.isArray(v.records) && Array.isArray(v.claims)) return v;
  } catch {
    // Nothing kept, then.
  }
  return { records: [], claims: [] };
}
