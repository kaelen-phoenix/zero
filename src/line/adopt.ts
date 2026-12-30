/**
 * Taking an open pull request to update it with its base: the checks, the local branches, zero's own spec and the
 * mark that makes its job push to the same branch. Shared by `zero actualizar-pr`, `zero tren` and a request that
 * only asks to update or unblock one pull request.
 */
import type { LineConfig } from "../config.js";
import { lineRepository } from "../intake/github.js";
import { spawnGit, tryGit } from "../shell.js";
import { FINAL_STATUSES, type Job, type Store } from "../state/store.js";
import { checkedOutAt } from "../workspace.js";
import type { MergeApi, PullRequestState } from "./automerge.js";
import { prRefreshKey, type PrRefresh } from "./finish.js";
import { detectMentions, type PrMention } from "./job-refs.js";
import type { Spec } from "./spec.js";

const COURTESY = /(?<!\p{L})(?:por favor|porfa(?:vor)?|please|gracias|thanks|hola|che)(?!\p{L})/giu;
const PR_PART = String.raw`((?:pull[ -]request|PR) ?#?\d+|#\d+|(?:PR )?https?:\/\/\S+)`;

/** The one pull request a request is about when all it asks, courtesy and punctuation apart, is to update or unblock it. */
export function onlyUpdate(text: string, opts: { repository: string; remote: string; baseBranch: string }): PrMention | undefined {
  const plain = text
    .replace(COURTESY, " ")
    .replace(/[¡¿`"'“”«»]|[.,;:!?…]+(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const base = opts.baseBranch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const asked = new RegExp(
    `^(?:destrab(?:ar|á|a)|desbloque(?:ar|á|a)|actualiz(?:ar|á|a)|update|unblock) (?:(?:el|the) )?${PR_PART}(?: (?:con la base|(?:con|with) ${base}))?$`,
    "iu",
  ).exec(plain);
  // Another repository's URL names no pull request here.
  return asked ? detectMentions(asked[1]!, opts).prs[0] : undefined;
}

/** A pull request zero can take, as read before anything is written. */
export interface Adoption {
  repository: string;
  number: number;
  url: string;
  branch: string;
  head: string;
  /** `<remote>/<base>`. */
  base: string;
}

/** The spec zero writes itself for a pull request it takes: no model reads the pull request to write it. */
function adoptionSpec(number: number, branch: string, base: string): Spec {
  return {
    feasible: true,
    reason: "",
    title: `Actualizar el pull request #${number} con ${base}`,
    summary: `La rama ${branch} del pull request #${number} queda con ${base} mezclada, sin conflictos y con la verificación en verde, en el mismo pull request.`,
    capability: "pull-request-update",
    requirements: [
      {
        name: `La rama del pull request #${number} contiene ${base}`,
        text: `The branch ${branch} SHALL contain ${base}, without conflict markers, keeping the intent of both sides, and MUST pass the line's verify commands.`,
        scenarios: [{ name: "Mezcla de la base", when: `${base} is merged into ${branch}`, then: "the branch has no conflict markers, contains both tips and verify passes" }],
      },
    ],
    tasks: [`Resolve the conflicts of merging ${base} into ${branch}, keeping the intent of the pull request and of ${base}.`],
    risks: [],
    learnings: [],
    followUps: [],
  };
}

/** The checks on a pull request and the fetch of its branch. Throws the refusal; writes no branch and no job. */
export async function readAdoption(store: Pick<Store, "listJobs">, line: LineConfig, number: number, api: (repository: string, line: LineConfig) => Pick<MergeApi, "pullRequest"> | undefined): Promise<Adoption> {
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error(`"${number}" no es un número de pull request.`);
  if (line.integrate !== "pull-request") throw new Error(`La línea ${line.name} no integra por pull request: no tomo pull requests en ella.`);
  const repository = lineRepository(line);
  if (!repository) throw new Error(`El remoto ${line.remote} de la línea ${line.name} no está en GitHub.`);
  const gh = api(repository, line);
  if (!gh) throw new Error("Sin acceso a GitHub: iniciá sesión con `gh auth login` o definí GH_TOKEN.");
  let pr: PullRequestState;
  try {
    pr = await gh.pullRequest(number);
  } catch (err) {
    throw new Error(`No pude leer el pull request #${number} de ${repository}: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
  }
  if (pr.merged || !pr.open) throw new Error(`El pull request #${number} de ${repository} no está abierto${pr.merged ? ": ya se fundió" : ""}.`);
  if (!pr.headRepository || pr.headRepository.toLowerCase() !== repository.toLowerCase()) throw new Error(`La rama del pull request #${number} no está en ${repository} (viene de un fork): no puedo subir a ella.`);
  if (pr.base !== line.baseBranch) throw new Error(`El pull request #${number} va a ${pr.base ?? "otra rama"}, no a ${line.baseBranch}, la rama base de la línea ${line.name}.`);
  const branch = pr.headRef ?? "";
  const head = pr.headSha;
  if (!branch || branch.startsWith("-") || tryGit(["check-ref-format", "--branch", branch], line.repo) === undefined) throw new Error(`La rama del pull request #${number} tiene un nombre que no acepto.`);
  if (!/^[0-9a-f]{40}$/.test(head)) throw new Error(`GitHub no dio un commit válido para el pull request #${number}.`);
  const taken = store.listJobs({ line: line.name, limit: -1 }).find((j) => (!FINAL_STATUSES.includes(j.status) || j.status === "delivered") && (j.branch === branch || j.delivery?.branch === branch));
  if (taken) throw new Error(`La rama ${branch} ya es del trabajo ${taken.id}.`);
  if (checkedOutAt(line.repo, branch)) throw new Error(`La rama ${branch} está abierta en una copia de trabajo de ${line.repo}: cerrala antes.`);
  const ref = (name: string) => tryGit(["rev-parse", "--verify", "--quiet", `refs/heads/${name}^{commit}`], line.repo);
  const local = ref(branch);
  if (local && local !== head) throw new Error(`Ya hay una rama local ${branch} en otro commit (${local.slice(0, 8)}): no la piso.`);
  const fetched = spawnGit(["fetch", "-q", line.remote, `refs/heads/${branch}`, line.baseBranch], line.repo, { timeout: 120_000 });
  if (fetched.status !== 0 || tryGit(["cat-file", "-e", `${head}^{commit}`], line.repo) === undefined) {
    throw new Error(`No pude traer la rama ${branch} del pull request #${number} en ${head.slice(0, 8)}: ${(fetched.stderr || String(fetched.error ?? "el commit no llegó")).trim().slice(0, 300)}`);
  }
  return { repository, number, url: `https://github.com/${repository}/pull/${number}`, branch, head, base: `${line.remote}/${line.baseBranch}` };
}

/** The backup branch `respaldo/pr<N>` and the local branch of the pull request, both at its head. */
export function makeBranches(line: LineConfig, { number, branch, head }: Adoption): void {
  // The backup goes first, so whatever comes after can be undone by hand; one left at another commit is never moved.
  if (!revision(line.repo, `respaldo/pr${number}`)) git(["update-ref", `refs/heads/respaldo/pr${number}`, head, ""], line.repo);
  if (!revision(line.repo, branch)) git(["update-ref", `refs/heads/${branch}`, head, ""], line.repo);
}

/** Turns a queued job into the update of the pull request: zero's spec, the `prRefreshKey` mark and the delivery. */
export function applyAdoption(store: Pick<Store, "setKv" | "updateJob">, line: LineConfig, plan: Adoption, jobId: string): Job {
  const { number, url, branch, head, base } = plan;
  const backup = `respaldo/pr${number}`;
  if (revision(line.repo, backup) !== head) git(["update-ref", `refs/heads/${backup}-${jobId}`, head, ""], line.repo);
  store.setKv(prRefreshKey(jobId), JSON.stringify({ head } satisfies PrRefresh));
  const spec = adoptionSpec(number, branch, base);
  return store.updateJob(jobId, {
    title: spec.title,
    spec,
    branch,
    base,
    source: { kind: "pull-request", repository: plan.repository, number, url },
    checkpoint: "review",
    station: "integrate",
    delivery: { mode: "pull-request", branch, url, ...(line.autoMerge && { autoMerge: true }) },
  });
}

function revision(repo: string, branch: string): string | undefined {
  return tryGit(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`], repo);
}

/** Runs git in a repository, throwing its error. */
function git(args: string[], cwd: string): string {
  const r = spawnGit(args, cwd, { timeout: 60_000 });
  if (r.status !== 0) throw new Error(`git ${args[0]} falló: ${(r.stderr || String(r.error ?? "")).trim().slice(0, 300)}`);
  return r.stdout.trim();
}

