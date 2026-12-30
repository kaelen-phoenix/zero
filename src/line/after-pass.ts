/**
 * Follows what held jobs wait for: marks a dependency met once its work is in the base branch, asks the person in
 * charge about one that broke, and withdraws the question when it mends itself.
 */
import type { FactoryContext } from "../app.js";
import { readClosing, takenBy, type Closing } from "../coord/queue.js";
import type { LineConfig } from "../config.js";
import { log } from "../log.js";
import { tryGit } from "../shell.js";
import type { Dependency, Job } from "../state/store.js";
import { dependencyName, pendingDependencies, type PullRequestReader } from "./after.js";
import { pullRequestOf, readMergeState, type PullRequestState } from "./automerge.js";
import { contains, inBase } from "./discard.js";
import { askOwner, closeQuestion, closedAsAlreadyIn, LOST_TO_ANOTHER, TAKEN_BY_ANOTHER } from "./finish.js";
import { startingBase } from "./runner.js";

/** `unknown`: it could not be looked at this time, so a question already asked about it stays. */
type Verdict = { state: "met" } | { state: "pending"; note?: string; unknown?: true } | { state: "broken"; why: string };

const MET: Verdict = { state: "met" };
const PENDING: Verdict = { state: "pending" };
const broken = (why: string): Verdict => ({ state: "broken", why });
const unknown = (note: string): Verdict => ({ state: "pending", note, unknown: true });

/** What one pass has already looked up, so each pull request and base is read once. */
interface Look {
  ctx: FactoryContext;
  api?: PullRequestReader;
  jobs: Map<string, Job>;
  pulls: Map<string, Promise<PullRequestState>>;
  bases: Map<string, string>;
}

/** The base a job of this line would start from now. */
function baseOf(look: Look, line: LineConfig): string {
  let base = look.bases.get(line.name);
  if (!base) look.bases.set(line.name, (base = startingBase(line, "dependencies")));
  return base;
}

const behind = (line: LineConfig): Verdict => ({ state: "pending", note: `ya se fundió, falta actualizar la base de la línea ${line.name}` });

/** A pull request of `line`: merged into its base and, when the dependent is of that line, already where it starts from. */
async function pullVerdict(look: Look, line: LineConfig, dependent: Job, pull: { repository: string; number: number }, url: string): Promise<Verdict> {
  const gh = look.api?.(pull.repository, line);
  if (!gh) return unknown(`sin acceso a GitHub para comprobar #${pull.number}`);
  const key = `${pull.repository}#${pull.number}`;
  let pr: PullRequestState;
  try {
    let read = look.pulls.get(key);
    if (!read) look.pulls.set(key, (read = gh.pullRequest(pull.number)));
    pr = await read;
  } catch (err) {
    if ((err as { status?: unknown }).status === 404) return broken(`su pull request ${url} ya no existe`);
    log.warn("cannot read the pull request a job waits for", { job: dependent.id, url, error: String(err) });
    return unknown(`no puedo consultar #${pull.number} en GitHub`);
  }
  if (!pr.merged) return pr.open ? PENDING : broken(`su pull request ${url} se cerró sin fundir`);
  if (pr.base !== undefined && pr.base !== line.baseBranch) return broken(`su pull request ${url} se fundió en ${pr.base}, no en ${line.baseBranch}`);
  if (line.name !== dependent.line) return MET;
  if (!pr.mergeCommitSha) return unknown(`GitHub no dice con qué commit se fundió #${pull.number}`);
  return contains(line.repo, pr.mergeCommitSha, baseOf(look, line)) ? MET : behind(line);
}

/** A delivery or a closed job whose work is in git: the branch or its content is in the base. */
function branchVerdict(look: Look, line: LineConfig, job: Job): Verdict {
  const branch = job.delivery?.branch ?? `zero/${job.id}`;
  const tip = tryGit(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], line.repo);
  const base = baseOf(look, line);
  // A branch deleted after merging leaves only the job's commits in the base.
  const inside = tip ? inBase(line, job, branch, tip, base) : tryGit(["log", "-1", "--format=%H", "--fixed-strings", `--grep=zero(${job.id})`, base], line.repo);
  if (inside) return MET;
  return { state: "pending", note: tip ? undefined : `la rama ${branch} ya no existe y no puedo comprobar que se haya fundido` };
}

/** A job another machine ended, judged by what its closing record says it delivered. */
async function closingVerdict(look: Look, id: string, closing: Closing, lineName: string, dependent: Job): Promise<Verdict> {
  if (closing.status !== "delivered") return broken(closing.status === "failed" ? "falló" : "se detuvo o se descartó");
  const line = look.ctx.config.lines.find((l) => l.name === lineName);
  if (!line) return unknown(`la línea ${lineName} no está acá`);
  const pull = closing.url ? pullRequestOf(closing.url) : undefined;
  if (pull) return pullVerdict(look, line, dependent, pull, closing.url!);
  if (closing.commit) return contains(line.repo, closing.commit, baseOf(look, line)) ? MET : behind(line);
  return unknown(`no puedo comprobar que ${id} se haya fundido`);
}

async function jobVerdict(look: Look, id: string, dependent: Job): Promise<Verdict> {
  const job = look.jobs.get(id);
  if (!job) return broken("ya no existe");
  if (job.status === "queued" || job.status === "running" || job.status === "waiting") return PENDING;
  // This copy ended because another machine goes on with the job, under its own id or the one that serves the same request.
  const elsewhere = job.reason === LOST_TO_ANOTHER || job.reason === TAKEN_BY_ANOTHER;
  const owner = (job.reason === TAKEN_BY_ANOTHER && takenBy(look.ctx.store, id)) || id;
  const local = owner === id ? undefined : look.ctx.store.getJob(owner);
  if (local) {
    look.jobs.set(owner, local);
    return jobVerdict(look, owner, dependent);
  }
  const closing = readClosing(look.ctx.store, owner);
  if (closing) return closingVerdict(look, owner, closing, job.line, dependent);
  if (elsewhere) return PENDING;
  const closed = closedAsAlreadyIn(job);
  if (job.status === "failed") return broken("falló");
  if (job.status === "stopped" && !closed) return broken("se detuvo o se descartó");
  const line = look.ctx.config.lines.find((l) => l.name === job.line);
  // The factory found its work in its base: only a same line still has to have it where it starts from.
  if (closed && job.line !== dependent.line) return MET;
  const delivery = job.delivery;
  const sameLine = job.line === dependent.line;
  if (delivery?.mode === "merge" && delivery.commit) {
    if (!sameLine) return MET;
    return line && contains(line.repo, delivery.commit, baseOf(look, line)) ? MET : line ? behind(line) : unknown(`la línea ${job.line} no está acá`);
  }
  const pull = delivery?.url ? pullRequestOf(delivery.url) : undefined;
  if (pull) {
    // zero's own merge is on record; only a same line needs to see the commit in its base.
    if (!sameLine && readMergeState(look.ctx.store, job.id)?.status === "merged") return MET;
    if (!line) return unknown(`la línea ${job.line} no está acá`);
    const verdict = await pullVerdict(look, line, dependent, pull, delivery!.url!);
    // Closed as already in: its changes may have entered without the pull request.
    if (!(closed && verdict.state === "broken")) return verdict;
  }
  if (!line) return unknown(`la línea ${job.line} no está acá`);
  if (delivery?.mode === "branch" || closed) return branchVerdict(look, line, job);
  return unknown(`no puedo comprobar que ${job.id} se haya fundido`);
}

async function verdictOf(look: Look, dep: Dependency, dependent: Job, line: LineConfig): Promise<Verdict> {
  try {
    return dep.kind === "job" ? await jobVerdict(look, dep.id, dependent) : await pullVerdict(look, line, dependent, dep, dep.url);
  } catch (err) {
    log.warn("cannot check a dependency", { job: dependent.id, dependency: dependencyName(dep), error: String(err) });
    return unknown(`no puedo comprobar ${dependencyName(dep)}`);
  }
}

/** The job's dependencies with what this look saw of each. */
function marked(after: Dependency[], seen: Map<Dependency, Verdict>): Dependency[] {
  return after.map((dep) => {
    const v = seen.get(dep);
    if (!v) return dep;
    const { note: _note, ...rest } = dep;
    if (v.state === "met") return { ...rest, done: "merged" };
    return { ...rest, ...(v.state === "pending" && v.note && { note: v.note }) };
  });
}

/** The names of the dependencies a `dependency` question is about. */
export const askedAbout = (job: Job): string[] => (job.question?.data?.dependencies as string[] | undefined) ?? [];

function ask(ctx: FactoryContext, job: Job, gone: { name: string; why: string }[]) {
  const what = gone.map((g) => `${g.name}, que ${g.why}`).join("; y a ");
  const text = `El trabajo ${job.id} espera a ${what}. ¿Sigue sin esperar eso (aprobar) o se cancela (rechazar)?`;
  askOwner(ctx, job, { kind: "dependency", text, data: { dependencies: gone.map((g) => g.name) } }, { onTimeout: "reject" });
  log.info("a dependency broke: asking", { job: job.id, dependencies: gone.map((g) => g.name) });
}

async function follow(look: Look, job: Job, line: LineConfig): Promise<void> {
  const { ctx } = look;
  const seen = new Map<Dependency, Verdict>();
  await Promise.all((job.after ?? []).filter((d) => !d.done).map(async (dep) => void seen.set(dep, await verdictOf(look, dep, job, line))));

  // Read again: it may have been answered, stopped or started while GitHub answered.
  const current = ctx.store.getJob(job.id);
  if (!current || current.stopRequested || current.status !== job.status || current.question?.askedAt !== job.question?.askedAt) return;
  const after = marked(job.after!, seen);
  const changed = JSON.stringify(after) !== JSON.stringify(job.after);
  const gone = [...seen].flatMap(([dep, v]) => (v.state === "broken" ? [{ name: dependencyName(dep), why: v.why }] : []));

  if (current.status === "waiting") {
    const asked = askedAbout(current);
    const still = [...seen].filter(([dep, v]) => asked.includes(dependencyName(dep)) && (v.state === "broken" || (v.state === "pending" && v.unknown)));
    if (still.length === asked.length) return;
    closeQuestion(ctx, current, "withdrawn");
    const queued = ctx.store.updateJob(job.id, { status: "queued", question: null, after });
    if (gone.length) ask(ctx, queued, gone);
    return;
  }
  const updated = changed ? ctx.store.updateJob(job.id, { after }) : current;
  if (gone.length) ask(ctx, updated, gone);
}

/**
 * One pass over the jobs that have not started for their dependencies, and those asking about a broken one. Without
 * `api` (no GitHub, or a pause) pull requests are left as they are. One that fails never stops the others.
 */
export async function dependencyPass(ctx: FactoryContext, api?: PullRequestReader): Promise<void> {
  const held = ctx.store
    .listJobs({ status: ["queued", "waiting"], limit: -1 })
    .filter((j) => !j.stopRequested && (j.status === "queued" ? pendingDependencies(j).length > 0 : j.question?.kind === "dependency"));
  if (!held.length) return;
  const ids = held.flatMap((j) => (j.after ?? []).flatMap((d) => (d.kind === "job" && !d.done ? [d.id] : [])));
  const look: Look = { ctx, api, jobs: ctx.store.getJobs(ids), pulls: new Map(), bases: new Map() };
  for (const job of held) {
    // A line that is gone from here is the daemon's to settle.
    const line = ctx.config.lines.find((l) => l.name === job.line);
    if (!line) continue;
    try {
      await follow(look, job, line);
    } catch (err) {
      log.warn("cannot follow a job's dependencies", { job: job.id, error: String(err) });
    }
  }
}
