/**
 * «This goes after that»: what a request's dependencies may name, how they are checked before the job exists
 * and which of them a job still waits for.
 */
import type { LineConfig } from "../config.js";
import { lineRepository } from "../intake/github.js";
import type { Dependency, Job, Store } from "../state/store.js";
import { pullRequestOf, type MergeApi, type PullRequestState } from "./automerge.js";

/** A dependency as written: a job id, `#N` or a pull request URL. */
export type DependencyRef = { job: string } | { number: number; repository?: string };

const FORMS = "usá el id de un trabajo, #N o la URL de un pull request";

/** Reads what was written; each value may hold several separated by commas. */
export function parseDependencies(values: string[]): DependencyRef[] {
  const written = values.flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
  if (values.length && !written.length) throw new Error(`La dependencia está vacía: ${FORMS}.`);
  return written.map((text) => {
    if (/^[0-9a-f]{8}$/.test(text)) return { job: text };
    const number = /^#([1-9]\d{0,8})$/.exec(text)?.[1];
    if (number) return { number: Number(number) };
    const pr = /^https?:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/[1-9]\d{0,8}\/?$/.test(text) ? pullRequestOf(text) : undefined;
    if (pr) return pr;
    throw new Error(`No entiendo la dependencia "${text}": ${FORMS}.`);
  });
}

/** The error that names a cycle among what `start` waits for, directly or through other jobs; undefined without one. */
export function cycleError(start: string, dependenciesOf: (id: string) => string[]): string | undefined {
  const path: string[] = [];
  const clear = new Set<string>();
  const walk = (id: string): string[] | undefined => {
    if (path.includes(id)) return [...path.slice(path.indexOf(id)), id];
    if (clear.has(id)) return undefined;
    path.push(id);
    for (const next of dependenciesOf(id)) {
      const cycle = walk(next);
      if (cycle) return cycle;
    }
    path.pop();
    clear.add(id);
    return undefined;
  };
  const cycle = walk(start);
  return cycle && `Las dependencias forman un ciclo: ${cycle.join(" → ")}.`;
}

/** Builds what reads a repository's pull requests for a line, or nothing without access to GitHub. */
export type PullRequestReader = (repository: string, line: LineConfig) => Pick<MergeApi, "pullRequest"> | undefined;

/** The dependencies of a new job of `line`, each once. Throws in Spanish on the first that is not valid; writes nothing. */
export async function resolveDependencies(store: Pick<Store, "dependencyGraph">, line: LineConfig, values: string[], api: PullRequestReader): Promise<Dependency[]> {
  const refs = parseDependencies(values);
  const jobs = [...new Set(refs.flatMap((r) => ("job" in r ? [r.job] : [])))];
  const graph = store.dependencyGraph(jobs);
  const missing = jobs.find((id) => !graph.has(id));
  if (missing) throw new Error(`No existe el trabajo ${missing}: no puede ser una dependencia.`);
  // The job has no id yet, so nothing can point back at it: this guards against a cycle already stored.
  const cycle = cycleError("nuevo", (id) => (id === "nuevo" ? jobs : (graph.get(id) ?? [])));
  if (cycle) throw new Error(cycle);

  const pulls = refs.flatMap((r) => ("number" in r ? [r] : []));
  const numbers = [...new Set(pulls.map((r) => r.number))];
  if (!numbers.length) return jobs.map((id) => ({ kind: "job", id }));
  const unchecked = (why: string) => new Error(`No puedo comprobar el pull request #${numbers[0]}: ${why}.`);
  const repository = lineRepository(line);
  if (!repository) throw unchecked(`la línea ${line.name} no tiene un repositorio de GitHub en el remoto ${line.remote}`);
  const other = pulls.find((r) => r.repository && r.repository.toLowerCase() !== repository.toLowerCase());
  if (other) throw new Error(`El pull request ${other.repository}#${other.number} es de otro repositorio: la línea ${line.name} es de ${repository}.`);
  const gh = api(repository, line);
  if (!gh) throw unchecked("sin acceso a GitHub, iniciá sesión con `gh auth login` o definí GH_TOKEN");
  const checked = await Promise.all(
    numbers.map(async (number): Promise<Dependency> => {
      let pr: PullRequestState;
      try {
        pr = await gh.pullRequest(number);
      } catch (err) {
        if ((err as { status?: unknown }).status === 404) throw new Error(`No existe el pull request #${number} en ${repository}.`, { cause: err });
        throw new Error(`No puedo comprobar el pull request #${number} de ${repository}: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
      }
      if (pr.base !== line.baseBranch) throw new Error(`El pull request #${number} va a ${pr.base ?? "otra rama"}, no a ${line.baseBranch}, la rama base de la línea ${line.name}.`);
      return { kind: "pr", repository, number, url: `https://github.com/${repository}/pull/${number}` };
    }),
  );
  return [...jobs.map((id): Dependency => ({ kind: "job", id })), ...checked];
}

/** How a dependency is named to the owner: the job id or `#N`. */
export const dependencyName = (d: Dependency) => (d.kind === "job" ? d.id : `#${d.number}`);

/** What a job that has not started still waits for: neither met nor waived. */
export function pendingDependencies(job: Pick<Job, "status" | "checkpoint" | "after">): Dependency[] {
  return job.status === "queued" && job.checkpoint === "none" ? (job.after ?? []).filter((d) => !d.done) : [];
}

/** "espera a a1b2c3d4 y #12", or nothing when the job waits for no one. */
export function waitingFor(job: Pick<Job, "status" | "checkpoint" | "after">): string | undefined {
  const pending = pendingDependencies(job);
  const names = pending.map(dependencyName);
  if (!names.length) return undefined;
  const last = names.pop()!;
  const notes = pending.flatMap((d) => (d.note ? [`${dependencyName(d)}: ${d.note}`] : []));
  return `espera a ${names.length ? `${names.join(", ")} y ${last}` : last}${notes.length ? ` (${notes.join("; ")})` : ""}`;
}
