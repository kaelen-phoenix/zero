import { Octokit } from "@octokit/rest";
import type { FactoryContext } from "../app.js";
import type { LineConfig } from "../config.js";
import { GithubHalted, isRateLimit } from "../github-quota.js";
import { FACTORY_MARK } from "../intake/keys.js";
import { log } from "../log.js";
import { sh, type ShellResult } from "../shell.js";
import type { Job } from "../state/store.js";
import { githubMerges, pullRequestOf, recordMergeCommit, type PullRequestState } from "./automerge.js";
import { closingIssue } from "./runner.js";

/**
 * Closes the issue of a merged pull request only once its line's `deploy` confirms the change reached production.
 * On those lines the pull request only references the issue (`Refs #N`), so merging leaves it open. Polled by the
 * daemon: each delivered job gets a `deploy:<job>` record once its pull request is merged, holding the merge commit
 * and a deadline. Every declared check must pass on that commit: the latest run of each workflow, the latest status
 * of each environment's deployment, and the command (at most once every `COMMAND_EVERY_MS`). A failure or the
 * deadline leaves the issue open with one comment per missing set; a failed record is still looked at until the
 * deadline, so a later success closes the issue. The command's output is never published, only its exit code.
 */

export interface WorkflowRun {
  id: number;
  /** The workflow's name. */
  name: string;
  /** Its file, as `.github/workflows/deploy.yml`. */
  path: string;
  /** `queued`, `in_progress`, `completed`... */
  status: string;
  /** Only once `completed`. */
  conclusion?: string;
  url?: string;
}

export interface DeploymentState {
  /** The latest status of the deployment: `success`, `failure`, `error`, `pending`, `in_progress`... */
  state: string;
  url?: string;
}

/** The slice of GitHub the deploy pass needs; tests use a fake. */
export interface DeployApi {
  pullRequest(number: number): Promise<PullRequestState>;
  /** The GitHub Actions runs whose head is `sha`. */
  workflowRuns(sha: string): Promise<WorkflowRun[]>;
  /** The latest deployment of `sha` to `environment` and its latest status, when there is one. */
  deployment(environment: string, sha: string): Promise<DeploymentState | undefined>;
  comment(number: number, body: string): Promise<void>;
  /** Closes the issue as completed. */
  closeIssue(number: number): Promise<void>;
}

/** Runs the check command; tests inject a fake. */
export type DeployCommand = (command: string, cwd: string, timeoutMs: number) => Promise<Pick<ShellResult, "code" | "timedOut">>;

export interface DeployState {
  status: "waiting" | "failed" | "confirmed" | "expired" | "closed";
  /** The merge commit every check is looked for on. */
  commit?: string;
  startedAt?: string;
  deadline?: string;
  /** What is still missing, as shown to the owner. */
  missing?: string[];
  /** The issue was told the change is in the base branch. */
  announced?: true;
  /** The last missing set the issue was told about (`<status>:<missing>`), so it is never repeated. */
  told?: string;
  /** When the command last ran and how it ended. */
  commandAt?: string;
  commandCode?: number;
  commandTimedOut?: true;
}

export const deployKey = (job: string) => `deploy:${job}`;

export const DEPLOY_FINAL = new Set<DeployState["status"]>(["confirmed", "expired", "closed"]);

/** How often the check command may run for one job. */
export const COMMAND_EVERY_MS = 5 * 60_000;
/** How long the check command may run. */
export const COMMAND_TIMEOUT_MS = 2 * 60_000;

const QUIET = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };

export function githubDeploys(token: string, repository: string, client?: Octokit): DeployApi {
  const [owner, repo] = repository.split("/") as [string, string];
  const gh = client ?? new Octokit({ auth: token, log: QUIET });
  const merges = githubMerges(token, repository, gh);
  return {
    pullRequest: (number) => merges.pullRequest(number),
    async workflowRuns(sha) {
      const runs = await gh.paginate(gh.actions.listWorkflowRunsForRepo, { owner, repo, head_sha: sha, per_page: 100 });
      return runs.map((r) => ({ id: r.id, name: r.name ?? "", path: r.path, status: r.status ?? "", ...(r.conclusion && { conclusion: r.conclusion }), url: r.html_url }));
    },
    async deployment(environment, sha) {
      const [latest] = (await gh.repos.listDeployments({ owner, repo, sha, environment, per_page: 1 })).data;
      if (!latest) return undefined;
      const [status] = (await gh.repos.listDeploymentStatuses({ owner, repo, deployment_id: latest.id, per_page: 1 })).data;
      const url = status?.log_url || status?.environment_url || undefined;
      return { state: status?.state ?? "pending", ...(url && { url }) };
    },
    comment: (number, body) => merges.comment(number, body),
    async closeIssue(number) {
      await gh.issues.update({ owner, repo, issue_number: number, state: "closed", state_reason: "completed" });
    },
  };
}

const runCommand: DeployCommand = (command, cwd, timeoutMs) => sh(command, cwd, { timeoutMs });

/**
 * Delivered pull-request jobs of lines with `deploy` that have an issue to close and no final deploy record. Only
 * pull requests opened under `deploy` count: older ones said `Closes #N`, so GitHub closed their issue on merge.
 */
export function deployJobs(ctx: FactoryContext): { job: Job; line: LineConfig; issue: number }[] {
  const lines = new Map(ctx.config.lines.filter((l) => l.deploy).map((l) => [l.name, l]));
  if (!lines.size) return [];
  return ctx.store.listJobs({ status: ["delivered"], limit: -1 }).flatMap((job) => {
    const line = lines.get(job.line);
    if (!line || job.delivery?.mode !== "pull-request" || !job.delivery.deploy || !job.delivery.url) return [];
    const issue = closingIssue(job, ctx.store);
    if (issue === undefined) return [];
    const record = readDeploy(ctx, job.id);
    return record && DEPLOY_FINAL.has(record.status) ? [] : [{ job, line, issue }];
  });
}

export function readDeploy(ctx: FactoryContext, job: string): DeployState | undefined {
  const raw = ctx.store.getKv(deployKey(job));
  return raw ? (JSON.parse(raw) as DeployState) : undefined;
}

/** What the line waits for, as the issue is told. */
function awaited(deploy: NonNullable<LineConfig["deploy"]>): string {
  return [...(deploy.workflows ?? []).map((w) => `el workflow ${w}`), ...(deploy.deployments ?? []).map((e) => `el entorno ${e}`), ...(deploy.command ? [`el comando \`${deploy.command}\``] : [])].join(", ");
}

const fileOf = (path: string) => path.split("/").pop() ?? path;

interface Looked {
  missing: string[];
  /** Something ended without success. */
  failed: boolean;
  /** What confirmed it, once nothing is missing. */
  passed: string[];
}

async function look(job: Job, line: LineConfig, state: DeployState, gh: DeployApi, run: DeployCommand, now: number, save: (s: DeployState) => void): Promise<Looked> {
  const deploy = line.deploy!;
  const commit = state.commit!;
  const looked: Looked = { missing: [], failed: false, passed: [] };
  if (deploy.workflows?.length) {
    const runs = await gh.workflowRuns(commit);
    for (const workflow of deploy.workflows) {
      const latest = runs.filter((r) => r.name === workflow || fileOf(r.path) === workflow).sort((a, b) => b.id - a.id)[0];
      if (!latest) looked.missing.push(`el workflow ${workflow} no corrió sobre el commit`);
      else if (latest.status !== "completed") looked.missing.push(`el workflow ${workflow} todavía no terminó${latest.url ? ` (${latest.url})` : ""}`);
      else if (latest.conclusion !== "success") {
        looked.failed = true;
        looked.missing.push(`el workflow ${workflow} terminó con ${latest.conclusion ?? "error"}${latest.url ? ` (${latest.url})` : ""}`);
      } else looked.passed.push(`el workflow ${workflow} terminó bien${latest.url ? ` (${latest.url})` : ""}`);
    }
  }
  for (const environment of deploy.deployments ?? []) {
    const d = await gh.deployment(environment, commit);
    if (!d) looked.missing.push(`el entorno ${environment} no tiene un deployment del commit`);
    else if (d.state === "success") looked.passed.push(`el entorno ${environment} quedó desplegado${d.url ? ` (${d.url})` : ""}`);
    else if (d.state === "failure" || d.state === "error") {
      looked.failed = true;
      looked.missing.push(`el deployment del entorno ${environment} terminó con ${d.state}${d.url ? ` (${d.url})` : ""}`);
    } else looked.missing.push(`el deployment del entorno ${environment} está en ${d.state}`);
  }
  if (deploy.command) {
    let { commandCode: code, commandTimedOut: timedOut } = state;
    // Between runs the last exit code stands for it.
    if (!state.commandAt || now - Date.parse(state.commandAt) >= COMMAND_EVERY_MS) {
      const r = await run(deploy.command, line.repo, COMMAND_TIMEOUT_MS);
      code = r.code;
      timedOut = r.timedOut ? true : undefined;
      const { commandTimedOut: _t, ...rest } = state;
      save({ ...rest, commandAt: new Date(now).toISOString(), commandCode: code, ...(timedOut && { commandTimedOut: true as const }) });
    }
    if (code === 0) looked.passed.push(`el comando \`${deploy.command}\` salió con código 0`);
    else if (timedOut) looked.missing.push(`el comando \`${deploy.command}\` no terminó a tiempo`);
    else looked.missing.push(`el comando \`${deploy.command}\` salió con código ${code}`);
  }
  return looked;
}

async function follow(ctx: FactoryContext, job: Job, line: LineConfig, issue: number, gh: DeployApi, number: number, run: DeployCommand, now: number) {
  const key = deployKey(job.id);
  let state: DeployState = readDeploy(ctx, job.id) ?? { status: "waiting" };
  const save = (next: DeployState) => {
    state = next;
    ctx.store.setKv(key, JSON.stringify(state));
  };
  const url = job.delivery!.url!;
  if (!state.commit) {
    let commit = job.delivery!.commit;
    if (!commit) {
      const pr = await gh.pullRequest(number);
      if (!pr.merged) {
        if (!pr.open) {
          save({ status: "closed" });
          log.info("pull request closed without merging: no deployment to wait for", { job: job.id, url });
        }
        return;
      }
      commit = pr.mergeCommitSha ?? pr.headSha;
      recordMergeCommit(ctx, job, commit);
    }
    save({ status: "waiting", commit, startedAt: new Date(now).toISOString(), deadline: new Date(now + line.deploy!.timeoutMinutes * 60_000).toISOString() });
  }
  const commit = state.commit!.slice(0, 12);
  if (!state.announced) {
    await gh.comment(issue, `El cambio de ${url} está en la rama base (commit ${commit}). El issue se cierra cuando se confirme el despliegue: ${awaited(line.deploy!)}.`);
    save({ ...state, announced: true });
  }
  const looked = await look(job, line, state, gh, run, now, save);
  if (!looked.missing.length) {
    if (state.told !== "confirmed") {
      await gh.comment(issue, `Se confirmó el despliegue de ${url} (commit ${commit}): ${looked.passed.join("; ")}. Cierro el issue.`);
      save({ ...state, told: "confirmed" });
    }
    await gh.closeIssue(issue);
    save({ ...state, status: "confirmed", missing: [] });
    log.info("deployment confirmed: issue closed", { job: job.id, url, issue });
    return;
  }
  const expired = now >= Date.parse(state.deadline!);
  const status: DeployState["status"] = expired ? "expired" : looked.failed ? "failed" : "waiting";
  const told = `${status}:${looked.missing.join("\n")}`;
  if (status !== "waiting" && state.told !== told) {
    const missing = looked.missing.map((m) => `- ${m}`).join("\n");
    await gh.comment(
      issue,
      expired
        ? `Pasaron ${line.deploy!.timeoutMinutes} minutos sin confirmar el despliegue de ${url} (commit ${commit}). El issue queda abierto. Falta:\n${missing}`
        : `El despliegue de ${url} (commit ${commit}) todavía no se confirmó y el issue queda abierto. Falta:\n${missing}`,
    );
    save({ ...state, told });
  }
  save({ ...state, status, missing: looked.missing });
  if (status !== "waiting") log.warn(expired ? "deployment not confirmed in time" : "deployment failed", { job: job.id, url, missing: looked.missing.length });
}

/** One pass over every merged pull request waiting for its deployment; one that fails never stops the others. */
export async function deployPass(ctx: FactoryContext, api: (repository: string, line: LineConfig) => DeployApi | undefined, run: DeployCommand = runCommand): Promise<void> {
  const now = (ctx.now ?? (() => new Date()))().getTime();
  for (const { job, line, issue } of deployJobs(ctx)) {
    const pr = pullRequestOf(job.delivery!.url!);
    const gh = pr && api(pr.repository, line);
    if (!pr || !gh) continue;
    try {
      await follow(ctx, job, line, issue, gh, pr.number, run, now);
    } catch (err) {
      if (err instanceof GithubHalted || isRateLimit(err)) {
        log.warn("deploy pass cut short by the GitHub limit", { job: job.id, error: String(err) });
        return;
      }
      log.warn("deploy pass failed", { job: job.id, error: String(err) });
    }
  }
}
