import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createAgentRunner, runHere, type AgentRunner, type EngineExecute } from "./agent.js";
import { activeJobs, linePaused } from "./line-pause.js";
import { migrationHolds } from "./line/migration-delivery.js";
import { migrationPass, type MigrationApi } from "./line/migration-wait.js";
import { ANDON_KEY, currentBox, daemonInfo, DAEMON_KEY, LAUNCH_KEY, readGate, SHUTDOWN_KEY, STOPPED_KEY, waitsForBox, type DaemonStopReason, type FactoryContext, type StopRecord } from "./app.js";
import { egressPolicy } from "./box/egress.js";
import { budgetState } from "./budget.js";
import { createBoxExecutor, type BoxExecutor } from "./box/executor.js";
import { syncAutostart, type AutostartResult } from "./autostart.js";
import { checkInstall } from "./install-freshness.js";
import { githubCoord } from "./coord/github.js";
import { linesPass, type LineCloner } from "./coord/lines.js";
import { coordPass, coordReady, DECISIONS_READ_KEY } from "./coord/pass.js";
import { remoteDaemonPark, remoteDaemonPass } from "./remote-session/pass.js";
import { REMOTE_STATE_KEY, readRemoteState } from "./remote-session/supervisor.js";
import type { RemoteClient } from "./remote-session/client.js";
import { claimJob, finished, releaseJob, stillHolds, type CoordApi } from "./coord/protocol.js";
import { canTake, readQueued } from "./coord/queue.js";
import { pushProgress, resumeProgress } from "./coord/progress.js";
import type { GitRunner } from "./package-install.js";
import { acquireDaemonLock } from "./daemon-lock.js";
import { githubHalt, githubMeter, type GithubMeter, type GithubPass } from "./github-quota.js";
import { noticeQuestions } from "./line/question-notices.js";
import { commentOnJobIssue, githubIssues, pollIssues, type IssueApi } from "./intake/github.js";
import { LINEAR_SECRET, linearIssues, pollLinear, type LinearApi } from "./intake/linear.js";
import { jiraIssues, pollJira, type JiraApi, type JiraCredentials } from "./intake/jira.js";
import { syncProposalIssues } from "./intake/proposals.js";
import { syncResearchIssues } from "./intake/research.js";
import { githubAlerts, pollSecurityAlerts, type AlertApi } from "./intake/security-alerts.js";
import { githubMerges, mergeAsked, pollMerges, type MergeApi } from "./line/automerge.js";
import { allTrains } from "./line/train.js";
import { deployPass, githubDeploys, type DeployApi, type DeployCommand } from "./line/deploy.js";
import { githubToken } from "./line/integrate.js";
import { createGateHost, type GateHost } from "./box/network.js";
import { inspectBox, saveBoxStatus, type BoxStatus } from "./box/status.js";
import { billingPass } from "./billing/pass.js";
import { billingReaders } from "./billing/readers.js";
import { lineServices, type BillingReader, type BillingService } from "./billing/records.js";
import { lineSignature, type FactoryConfig, type LineConfig } from "./config.js";
import type { FactoryHome } from "./home.js";
import { factoryConfig } from "./packages.js";
import { KeepAwake, KEEP_AWAKE_KEY, type KeepAwakeDeps } from "./keep-awake.js";
import { effectivePriority, priorityRank } from "./priority.js";
import { beingGuarded } from "./readonly-guard.js";
import { answerJob } from "./line/answer.js";
import { cleanupPass } from "./line/cleanup.js";
import { killLeftovers } from "./leftovers.js";
import { endedOn, finalizeJob, LOST_TO_ANOTHER, STOPPED_BY_YOU } from "./line/finish.js";
import { runJob, type StopReason } from "./line/runner.js";
import { packageUpdatesPass } from "./line/package-updates.js";
import { duePackageUpdate, launchPackage, launchPackageUpdate, PACKAGE_RUN_KEY, packageRunUnderWay, packageUpdateLockHeld, readPackageRun, type PackageUpdateLauncher } from "./package-auto-update.js";
import { busyPass, onDemandPass, onDemandPending, packagesPass, scheduledPass, whenBusyStations } from "./line/packages.js";
import { closeInterruptedAudit, performanceAuditPass, performanceAuditReady } from "./line/performance.js";
import { closeInterruptedResearch, researchOnDemandPass, researchOnDemandReady, researchPass } from "./line/research.js";
import { detectReverts } from "./line/reverts.js";
import { scoutPass } from "./line/scout.js";
import { recruitPass } from "./line/recruit.js";
import { discardResolved } from "./line/discard.js";
import { pendingDependencies } from "./line/after.js";
import { dependencyPass } from "./line/after-pass.js";
import { closeInterruptedUnjam, rescuePass, rescuePending, resendAfterCapability, unjamOnDemandPass, unjamOnDemandReady, unjamPass, urgentUnjamPass } from "./line/unjam.js";
import { switchLockHeldAt } from "./self-update-switch.js";
import { afterFailure, closeInterruptedUpdate, importSwitchResult, isMachineFailure, launchSwitch, ofChannel, readSelfUpdate, readUpdateRequest, realSelfUpdateDeps, recordSelfUpdate, retriesAlone, selfUpdateCheck, selfUpdateWanted, type SelfUpdateDeps, type SwitchLauncher } from "./self-update.js";
import { signedDeploys, signedIssues, signedMerges } from "./signature.js";
import { guardLogStreams, log } from "./log.js";
import { exportPass } from "./telemetry/otlp.js";
import { FINAL_STATUSES, type Job } from "./state/store.js";
import type { WorkCopy } from "./workspace.js";
import { machineIdentity, type MachineIdentity } from "./machine.js";
import { panelKey } from "./panel/key.js";
import { createPanelServer } from "./panel/server.js";
import { TUNNEL_TOKEN_SECRET, tunnelKeeper } from "./panel/tunnel.js";

export interface DaemonOptions {
  /** How often the loop wakes up to beat, apply andon and start work. */
  pollMs?: number;
  /** Holds the machine awake while there is work; tests inject a spawner. Without it, `once` runs hold nothing. */
  keepAwake?: KeepAwakeDeps;
  /** Stop once nothing is running and nothing can start (tests, one-shot runs). */
  once?: boolean;
  /** Agent runner per config; tests inject fakes. */
  agentRunner?: (config: FactoryConfig) => AgentRunner;
  /** Probes the isolation box; tests inject a result instead of running container commands. */
  inspectBox?: (config: FactoryConfig) => BoxStatus;
  /** Builds the executor for a ready box; tests inject a simulated one. */
  boxExecutor?: (config: FactoryConfig, status: BoxStatus) => BoxExecutor;
  /** GitHub for the issue intake; tests inject a fake. */
  issues?: (repository: string, line?: LineConfig) => IssueApi | undefined;
  /** Linear for the Linear intake, per line (undefined without a key); tests inject a fake. */
  linear?: (line: LineConfig) => LinearApi | undefined;
  /** Jira for the Jira issue intake, per line with the stored credentials; tests inject a fake. */
  jira?: (line: LineConfig, credentials: JiraCredentials) => JiraApi | undefined;
  /** GitHub's Dependabot alerts, per line; tests inject a fake. Without it, `once` runs do not read alerts. */
  alerts?: (repository: string, line?: LineConfig) => AlertApi | undefined;
  /** What the lines' external services cost, one reader per service; tests inject fakes. Without it, `once` runs do not read billing. */
  billing?: Partial<Record<BillingService, BillingReader>>;
  /** GitHub for automatic merging; tests inject a fake. */
  merges?: (repository: string, line?: LineConfig) => MergeApi | undefined;
  /** GitHub for the jobs that wait for their migration's pull request; tests inject a fake. */
  migrations?: (repository: string, line?: LineConfig) => MigrationApi | undefined;
  /** GitHub for confirming the deployments of merged pull requests; tests inject a fake. */
  deploys?: (repository: string, line: LineConfig) => DeployApi | undefined;
  /** Runs the lines' deploy check commands; tests inject a fake. */
  deployCommand?: DeployCommand;
  /** Serve the control panel (and its tunnel when the owner turned it on). Defaults to on, except in `once` runs. */
  panel?: boolean;
  /** Run the initiative (scout) while the factory is idle. Defaults to on, except in `once` runs. */
  scout?: boolean;
  /** Run the unjam station (diagnosis of what holds the lines up) while the factory is idle. Defaults to on, except in `once` runs. */
  unjam?: boolean;
  /** Run the unjam station during the day for a line with a pull request blocked too long (`unjam.urgentAfterHours`), busy factory or not. Defaults to on, except in `once` runs. */
  urgentUnjam?: boolean;
  /** Diagnose pull requests whose automatic fixes are used up, busy factory or not. Defaults to on, except in `once` runs. */
  rescue?: boolean;
  /** Run the unjam station when the person in charge asks for it, busy factory or not. Defaults to on, except in `once` runs. */
  unjamOnDemand?: boolean;
  /** Run the research station while the factory is idle. Defaults to on, except in `once` runs. */
  research?: boolean;
  /** Run the research station when the person in charge asks for it, busy factory or not. Defaults to on, except in `once` runs. */
  researchOnDemand?: boolean;
  /** Run the performance audit of a line when the person in charge asks for it, busy factory or not. Defaults to on, except in `once` runs. */
  performanceAudit?: boolean;
  /** Run the recruiter (public agents for the catalog) while the factory is idle. Defaults to on, except in `once` runs. */
  recruit?: boolean;
  /** Run the stations of the installed packages while the factory is idle, and at the times of their `schedule`. Defaults to on, except in `once` runs. */
  packages?: boolean;
  /** Look once a day at what the remotes of the git and npm packages have. Defaults to on, except in `once` runs. */
  packageUpdates?: boolean;
  /** Where zero's installation is and how to ask its git; tests inject both. Without it, `once` runs do not look at the installation. */
  install?: { root?: string; git?: GitRunner };
  /** Kills the processes an interrupted job left in its work copy; defaults to the real one. */
  killLeftovers?: (folder: string) => number;
  /** Makes the login entry match the file's `autostart`; tests inject a fake. Without it, `once` runs leave the entry alone. */
  autostart?: (home: FactoryHome, enabled: boolean) => AutostartResult;
  /** git, npm and node for zero's own update; tests inject fakes. Without it, `once` runs do not look. */
  selfUpdate?: SelfUpdateDeps;
  /** Starts the switch to a prepared version; tests inject a fake. Without it, `once` runs never switch. */
  launchSwitch?: SwitchLauncher;
  /** Starts the update of a package on the stable channel; tests inject a fake. Without it, `once` runs update none. */
  launchPackageUpdate?: PackageUpdateLauncher;
  /** The coordination repository of a distributed factory; tests inject a memory one. Without it, `once` runs do not beat. */
  coord?: (repository: string) => CoordApi | undefined;
  /** Clones a line another machine published; tests inject a fake. Defaults to git. */
  cloneLine?: LineCloner;
  /** The client of the remote session; tests inject a simulated one. Without it, `once` runs do not touch the session. */
  remoteClient?: RemoteClient;
}

const BOX_RECHECK_MS = 10 * 60_000;
const INTAKE_MS = 60_000;
const REMOTE_SESSION_MS = 30_000;
const EXPORT_MS = 30_000;

/** The real GitHub adapters, signed with the signature of the line they act for (the global one without a line), and counting their requests for the pass that uses them. */
const realIssues = (ctx: FactoryContext, meter: GithubMeter, pass: GithubPass) => (repository: string, line?: LineConfig) => {
  const token = githubToken();
  return token ? signedIssues(githubIssues(token, repository, meter.client(token, pass)), lineSignature(ctx.config, line ?? {})) : undefined;
};

const realMerges = (ctx: FactoryContext, meter: GithubMeter, pass: GithubPass) => (repository: string, line?: LineConfig) => {
  const token = githubToken();
  return token ? signedMerges(githubMerges(token, repository, meter.client(token, pass)), lineSignature(ctx.config, line ?? {})) : undefined;
};

const realDeploys = (ctx: FactoryContext, meter: GithubMeter) => (repository: string, line: LineConfig) => {
  const token = githubToken();
  return token ? signedDeploys(githubDeploys(token, repository, meter.client(token, "deploys")), lineSignature(ctx.config, line)) : undefined;
};

const realMigrations = (ctx: FactoryContext, meter: GithubMeter) => (repository: string, line?: LineConfig) => {
  const token = githubToken();
  if (!token) return undefined;
  const client = meter.client(token, "migrations");
  return { ...signedMerges(githubMerges(token, repository, client), lineSignature(ctx.config, line ?? {})), workflowRuns: githubDeploys(token, repository, client).workflowRuns };
};

const realAlerts = (meter: GithubMeter) => (repository: string) => {
  const token = githubToken();
  return token ? githubAlerts(token, repository, meter.client(token, "alerts")) : undefined;
};

const realCoord = (meter: GithubMeter) => (repository: string) => {
  const token = githubToken();
  return token ? githubCoord(meter.client(token, "coord"), repository) : undefined;
};

/** The real billing readers, straight from zero's process: read-only calls with each service's token from the secret store. */
const realBilling = (ctx: FactoryContext) => billingReaders({ fetch: globalThis.fetch, secrets: ctx.secrets, githubToken: () => githubToken(process.env, ctx.secrets) });

/** The real Linear adapter, with the key from the secret store; pollLinear signs its comments. */
const realLinear = (ctx: FactoryContext) => () => {
  const key = ctx.secrets.get(LINEAR_SECRET);
  return key ? linearIssues(key) : undefined;
};
/** The real Jira adapter, straight from zero's process with the global fetch; Jira is not GitHub, so no meter. */
const realJira = (line: LineConfig, credentials: JiraCredentials) => (line.jira ? jiraIssues({ ...credentials, project: line.jira.project, fetch: globalThis.fetch }) : undefined);

interface Running {
  line: string;
  controller: AbortController;
  done: Promise<unknown>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The factory working on its own: one job per line at a time, up to the
 * configured concurrency, resuming anything a previous run left unfinished.
 */
export async function runDaemon(ctx: FactoryContext, opts: DaemonOptions = {}): Promise<void> {
  // A log line that cannot be written (no memory, a full disk) must never stop the factory.
  guardLogStreams();
  // First of all: a daemon that does not hold the lock must not change anything, not even the shutdown request meant for the one that does.
  const lock = acquireDaemonLock(ctx.home);
  if (!lock) {
    const { pid } = daemonInfo(ctx.store);
    throw new Error(`La fábrica ya está en marcha${pid ? ` (proceso ${pid})` : ""}.`);
  }
  try {
    await factoryLoop(ctx, opts);
  } finally {
    lock.release();
  }
}

async function factoryLoop(ctx: FactoryContext, opts: DaemonOptions): Promise<void> {
  const { store } = ctx;
  const pollMs = opts.pollMs ?? 2_000;
  const agentRunner = opts.agentRunner ?? ((config: FactoryConfig) => createAgentRunner(config, { secrets: ctx.secrets }));
  const now = () => (ctx.now ?? (() => new Date()))();

  // A daemon of an earlier version holds no lock: only its heartbeat tells it is there.
  const other = daemonInfo(store, now());
  if (other.alive && other.pid !== process.pid) throw new Error(`La fábrica ya está en marcha (proceso ${other.pid}).`);
  const beat = () => store.setKv(DAEMON_KEY, JSON.stringify({ pid: process.pid, beatAt: now().toISOString() }));
  beat();
  store.deleteKv(SHUTDOWN_KEY);
  store.deleteKv(STOPPED_KEY);
  store.deleteKv(LAUNCH_KEY);

  // The login entry follows the file: at start, and whenever a reloaded definition changes `autostart`. A failure is only logged.
  const autostart = opts.autostart ?? (opts.once ? undefined : syncAutostart);
  let autostartSynced: boolean | undefined;
  const followAutostart = () => {
    if (!autostart || autostartSynced === ctx.config.autostart) return;
    autostartSynced = ctx.config.autostart;
    try {
      const result = autostart(ctx.home, ctx.config.autostart);
      if (result.status === "created" || result.status === "removed") log.info("login autostart entry updated", { status: result.status, path: result.path });
    } catch (err) {
      log.warn("cannot update the login autostart entry", { error: err instanceof Error ? err.message : String(err) });
    }
  };
  followAutostart();

  // What the switch that started this daemon did, when it already said so.
  await importSwitchResult(ctx);

  for (const job of store.listJobs({ status: ["running"] })) {
    log.info("resuming interrupted job", { job: job.id, checkpoint: job.checkpoint, station: job.station });
    // What the dead daemon left running there would keep the folder locked (EBUSY) when the job resumes.
    if (job.worktree && existsSync(job.worktree)) {
      try {
        (opts.killLeftovers ?? killLeftovers)(job.worktree);
      } catch (err) {
        log.warn("cannot kill the processes left in an interrupted job's work copy", { job: job.id, error: err instanceof Error ? err.message : String(err) });
      }
    }
    store.updateJob(job.id, { status: "queued" });
  }

  closeInterruptedUnjam(ctx, now());
  closeInterruptedResearch(ctx, now());
  closeInterruptedAudit(ctx, now());
  closeInterruptedUpdate(ctx, now());

  const running = new Map<string, Running>();
  // One gate host per runtime and image, shared by every job so only one of them starts the gate.
  const gates = new Map<string, GateHost>();
  const gateFor = (st: BoxStatus) => {
    const key = `${st.runtime}:${st.image}`;
    let gate = gates.get(key);
    if (!gate) {
      gate = createGateHost({ runtime: st.runtime!, image: st.image, dir: ctx.home.gate, store, policy: () => egressPolicy(ctx.config) });
      gates.set(key, gate);
    }
    return gate;
  };
  const readyBox = (config: FactoryConfig): BoxExecutor | undefined => {
    const { status, availability } = currentBox(ctx);
    return config.isolation === "container" && availability.ready && status ? (opts.boxExecutor ?? ((c, st) => createBoxExecutor(c, st, ctx.secrets, gateFor(st))))(config, status) : undefined;
  };
  const jobsIn = (folder: string) => [...running.values()].filter((r) => ctx.config.lines.some((l) => l.name === r.line && resolve(l.repo) === resolve(folder))).map((r) => r.done);
  const passRunner = opts.agentRunner ?? ((config: FactoryConfig) => createAgentRunner(config, { secrets: ctx.secrets, execute: passExecute(() => readyBox(config), jobsIn) }));
  let stopping = false;
  let boxCheckedAt = 0;
  let boxWaitLogged = false;
  const refreshBox = () => {
    if (ctx.config.isolation !== "container") return;
    try {
      saveBoxStatus(store, (opts.inspectBox ?? inspectBox)(ctx.config));
    } catch (err) {
      log.warn("box inspection failed", { error: String(err) });
    }
    boxCheckedAt = Date.now();
  };
  const awake = new KeepAwake(opts.keepAwake);
  const remoteActive = () => ctx.config.remoteSession?.enabled === true && readRemoteState(store)?.status === "running";
  const holdAwake = () => {
    if (opts.once && !opts.keepAwake) return;
    try {
      const state = awake.sync({ mode: ctx.config.keepAwake, lid: ctx.config.keepAwakeLid, jobs: running.size, stations: [scheduling, demanding, busyRunning].filter(Boolean).length, remote: remoteActive() });
      store.setKv(KEEP_AWAKE_KEY, JSON.stringify(state));
    } catch (err) {
      log.warn("keep-awake failed", { error: String(err) });
    }
  };
  const shutdown = () => {
    stopping = true;
    for (const r of running.values()) r.controller.abort("shutdown" satisfies StopReason);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  log.info("factory started", { pid: process.pid, home: ctx.home.root });

  // The panel is fixed to the port the factory started with; changing it needs a restart.
  const port = (opts.panel ?? !opts.once) ? ctx.config.panel.port : 0;
  const panel = port > 0 ? createPanelServer(ctx, { key: () => panelKey(ctx.secrets), merges: (repository, line) => (opts.merges ?? realMerges(ctx, meter, "merges"))(repository, line) }) : undefined;
  panel?.on("error", (err) => log.warn("control panel unavailable", { port, error: String(err) }));
  const host = ctx.config.panel.host;
  panel?.listen(port, host, () => log.info("control panel listening", { url: `http://${host}:${port}` }));
  const tunnel = tunnelKeeper({ home: ctx.home, store, port: panel ? port : 0, hostname: ctx.config.panel.tunnel?.hostname, token: () => ctx.secrets.get(TUNNEL_TOKEN_SECRET) });
  // Every pass that talks to GitHub does it through this meter; while it holds a pause, none of them starts.
  const meter = githubMeter(store, now);
  let githubPauseLogged = false;
  const githubPaused = () => {
    const halt = githubHalt(store, now());
    if (halt && !githubPauseLogged) log.warn("github passes paused", { until: halt.until, why: halt.why });
    githubPauseLogged = Boolean(halt);
    return githubPauseLogged;
  };
  // GitHub issues are read in the background: a slow GitHub never holds up the loop, and passes never overlap.
  let intakeAt = 0;
  let intake: Promise<void> | undefined;
  const takeIssues = () => {
    if (intake || !ctx.config.lines.some((l) => l.issues) || Date.now() - intakeAt < (opts.once ? 0 : INTAKE_MS)) return;
    intakeAt = Date.now();
    intake = pollIssues(ctx, opts.issues ?? realIssues(ctx, meter, "issues"), { runAgent: passRunner(ctx.config) })
      .catch((err) => log.warn("issue intake failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("issues");
        intake = undefined;
      });
  };
  // Linear issues are read the same way, outside the GitHub meter and its pauses.
  let linearAt = 0;
  let linearIntake: Promise<void> | undefined;
  const takeLinear = () => {
    if (linearIntake || !ctx.config.lines.some((l) => l.linear) || Date.now() - linearAt < (opts.once ? 0 : INTAKE_MS)) return;
    linearAt = Date.now();
    linearIntake = pollLinear(ctx, opts.linear ?? realLinear(ctx))
      .catch((err) => log.warn("linear intake failed", { error: String(err) }))
      .finally(() => (linearIntake = undefined));
  };
  // Jira issues, read the same way but outside the GitHub meter and its pauses.
  let jiraAt = 0;
  let jiraIntake: Promise<void> | undefined;
  const takeJira = () => {
    if (jiraIntake || !ctx.config.lines.some((l) => l.jira) || Date.now() - jiraAt < (opts.once ? 0 : INTAKE_MS)) return;
    jiraAt = Date.now();
    jiraIntake = pollJira(ctx, opts.jira ?? realJira)
      .catch((err) => log.warn("jira intake failed", { error: String(err) }))
      .finally(() => (jiraIntake = undefined));
  };
  // Initiative proposals mirrored as GitHub issues, then research notes published, on every line with a GitHub remote, polled the same way.
  let proposalsAt = 0;
  let publishing: Promise<void> | undefined;
  const syncProposals = () => {
    if (publishing || !ctx.config.lines.length || Date.now() - proposalsAt < (opts.once ? 0 : INTAKE_MS)) return;
    proposalsAt = Date.now();
    publishing = syncProposalIssues(ctx, opts.issues ?? realIssues(ctx, meter, "proposals"))
      .catch((err) => log.warn("proposal issues failed", { error: String(err) }))
      .then(() => meter.endRun("proposals"))
      .then(() => syncResearchIssues(ctx, opts.issues ?? realIssues(ctx, meter, "research")))
      .catch((err) => log.warn("research issues failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("research");
        publishing = undefined;
      });
  };
  // Pull requests to merge, polled the same way.
  let mergesAt = 0;
  let merging: Promise<void> | undefined;
  const mergeReady = () => {
    if (merging || Date.now() - mergesAt < (opts.once ? 0 : INTAKE_MS)) return;
    mergesAt = Date.now();
    // Without `autoMerge`, there may still be a train under way or a merge the person in charge asked for.
    if (!ctx.config.lines.some((l) => l.autoMerge) && !allTrains(ctx).length && !mergeAsked(ctx)) return;
    merging = pollMerges(ctx, opts.merges ?? realMerges(ctx, meter, "merges"))
      .catch((err) => log.warn("automatic merge failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("merges");
        merging = undefined;
      });
  };
  // First pull requests of changes delivered in two, followed whatever the lines' `autoMerge`, polled the same way.
  let migrationsAt = 0;
  let migrating: Promise<void> | undefined;
  const followMigrations = () => {
    if (migrating || Date.now() - migrationsAt < (opts.once ? 0 : INTAKE_MS)) return;
    migrationsAt = Date.now();
    if (!migrationHolds(store).size) return;
    migrating = migrationPass(ctx, opts.migrations ?? realMigrations(ctx, meter))
      .catch((err) => log.warn("migration pass failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("migrations");
        migrating = undefined;
      });
  };
  // Merged pull requests of lines with `deploy`, whose issue closes only once the deployment is confirmed, polled the same way.
  let deploysAt = 0;
  let confirming: Promise<void> | undefined;
  const confirmDeploys = () => {
    if (confirming || !ctx.config.lines.some((l) => l.deploy) || Date.now() - deploysAt < (opts.once ? 0 : INTAKE_MS)) return;
    deploysAt = Date.now();
    confirming = deployPass(ctx, opts.deploys ?? realDeploys(ctx, meter), opts.deployCommand)
      .catch((err) => log.warn("deploy pass failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("deploys");
        confirming = undefined;
      });
  };
  // Dependabot alerts of the lines on GitHub, read the same way; they become urgent security jobs.
  let alertsAt = 0;
  let readingAlerts: Promise<void> | undefined;
  const readAlerts = () => {
    if (readingAlerts || (opts.once && !opts.alerts) || !ctx.config.lines.some((l) => l.securityAlerts.mode !== "off") || Date.now() - alertsAt < (opts.once ? 0 : INTAKE_MS)) return;
    alertsAt = Date.now();
    readingAlerts = pollSecurityAlerts(ctx, opts.alerts ?? realAlerts(meter))
      .catch((err) => log.warn("security alerts failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("alerts");
        readingAlerts = undefined;
      });
  };
  // Initiative integrations the owner reverted on the base branch, read the same way.
  let revertsAt = 0;
  let checkingReverts: Promise<unknown> | undefined;
  const findReverts = () => {
    if (checkingReverts || !ctx.config.lines.length || Date.now() - revertsAt < (opts.once ? 0 : INTAKE_MS)) return;
    revertsAt = Date.now();
    checkingReverts = detectReverts(ctx, opts.merges ?? realMerges(ctx, meter, "reverts"))
      .catch((err) => log.warn("revert detection failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("reverts");
        checkingReverts = undefined;
      });
  };

  // Failed jobs whose work is already in the base branch, closed the same way; a GitHub pause only holds back asking about their pull requests.
  let resolvedAt = 0;
  let closingResolved: Promise<unknown> | undefined;
  const closeResolved = () => {
    if (closingResolved || !ctx.config.lines.length || Date.now() - resolvedAt < (opts.once ? 0 : INTAKE_MS)) return;
    resolvedAt = Date.now();
    const merges = githubPaused() ? undefined : (opts.merges ?? realMerges(ctx, meter, "resolved"));
    closingResolved = discardResolved(ctx, now(), merges)
      .catch((err) => log.warn("closing resolved jobs failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("resolved");
        closingResolved = undefined;
      });
  };

  // What held jobs wait for. A GitHub pause only holds back asking about pull requests.
  let dependenciesAt = 0;
  let following: Promise<void> | undefined;
  const followDependencies = () => {
    if (following || Date.now() - dependenciesAt < (opts.once ? 0 : INTAKE_MS)) return following;
    dependenciesAt = Date.now();
    const merges = githubPaused() ? undefined : (opts.merges ?? realMerges(ctx, meter, "dependencies"));
    following = dependencyPass(ctx, merges)
      .catch((err) => log.warn("dependency pass failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("dependencies");
        following = undefined;
      });
    return following;
  };

  // A distributed factory's heartbeat and machine list, through the meter, at most every heartbeatSeconds; a single-machine factory sends nothing.
  let coordAt = 0;
  let coordinating: Promise<unknown> | undefined;
  const coordinate = () => {
    const distributed = ctx.config.distributed;
    if (coordinating || !distributed || (opts.once && !opts.coord) || Date.now() - coordAt < (opts.once ? 0 : distributed.heartbeatSeconds * 1000)) return;
    const api = (opts.coord ?? realCoord(meter))(distributed.repository);
    if (!api) return;
    coordAt = Date.now();
    coordinating = coordPass(ctx, api, { ready: currentBox(ctx).availability.ready }, now())
      .catch((err) => log.warn("coordination pass failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("coord");
        coordinating = undefined;
      });
  };

  const coordinated = () => !(opts.once && !opts.coord) && coordReady(ctx);
  // The protocol the runner relies on to take, check and release jobs: only with `distributed` and a passed probe of its repository, and in `once` runs only when injected.
  const protocol = (): CoordApi | undefined => {
    const distributed = ctx.config.distributed;
    if (!distributed || !coordinated()) return undefined;
    return (opts.coord ?? realCoord(meter))(distributed.repository);
  };
  ctx.stationCoord = protocol;
  // The factory's lines, published and cloned in a pass of their own: a slow clone never holds up the heartbeat nor the start of jobs. A shutdown cuts it.
  let linesAt = 0;
  let sharingLines: Promise<unknown> | undefined;
  const shareLines = () => {
    if (sharingLines || Date.now() - linesAt < (opts.once ? 0 : (ctx.config.distributed?.heartbeatSeconds ?? 0) * 1000)) return;
    const api = protocol();
    if (!api) return;
    linesAt = Date.now();
    sharingLines = linesPass(ctx, api, { now, signal: researchStop.signal, clone: opts.cloneLine })
      .catch((err) => log.warn("shared lines pass failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("coord");
        sharingLines = undefined;
      });
  };
  // The remote session kept on for the owner: placement (and the lease with `failover`), then start or check it when due.
  let remoteAt = 0;
  let remoting: Promise<unknown> | undefined;
  const keepRemoteSession = () => {
    if (remoting || stopping || (opts.once && !opts.remoteClient) || Date.now() - remoteAt < (opts.once ? 0 : REMOTE_SESSION_MS)) return;
    if (!ctx.config.remoteSession && !ctx.store.getKv(REMOTE_STATE_KEY)) return;
    remoteAt = Date.now();
    remoting = remoteDaemonPass(ctx, { now: now(), api: protocol(), client: opts.remoteClient, defaultCwd: ctx.home.root }).finally(() => {
      remoting = undefined;
    });
  };
  // A job that ended is released with its status, and one cut short by a shutdown goes back to the shared queue; an andon or a quota stop keeps its claim.
  const releaseAtEnd = async (api: CoordApi, machine: MachineIdentity, end: Job, signal: AbortSignal) => {
    const ended = FINAL_STATUSES.includes(end.status) && end.reason !== LOST_TO_ANOTHER;
    const shutDown = end.status === "queued" && signal.aborted && signal.reason === ("shutdown" satisfies StopReason);
    if (!ended && !shutDown) return;
    await releaseJob(api, end.id, machine, end.status, now(), end.delivery).catch((err) => log.warn("releasing the job's claim failed", { job: end.id, error: String(err) }));
  };

  // What the lines' external services cost this month; the pass itself keeps each service to once a local day.
  let billingAt = 0;
  let readingBilling: Promise<void> | undefined;
  const readBilling = () => {
    if (readingBilling || (opts.once && !opts.billing) || !ctx.config.lines.some((l) => lineServices(l).length) || Date.now() - billingAt < (opts.once ? 0 : INTAKE_MS)) return;
    billingAt = Date.now();
    readingBilling = billingPass(ctx, opts.billing ?? realBilling(ctx), now())
      .catch((err) => log.warn("billing pass failed", { error: err instanceof Error ? err.name : "error" }))
      .finally(() => (readingBilling = undefined));
  };

  // Work copies a finished job could not remove (a locked folder on Windows), tried again in the background.
  let cleanupsAt = 0;
  let cleaning: Promise<void> | undefined;
  const retryCleanups = () => {
    if (cleaning || Date.now() - cleanupsAt < (opts.once ? 0 : INTAKE_MS)) return;
    cleanupsAt = Date.now();
    cleaning = cleanupPass(ctx)
      .catch((err) => log.warn("work copy cleanup failed", { error: String(err) }))
      .finally(() => (cleaning = undefined));
  };

  // How far the installed copy of zero is from what was merged; the pass itself keeps it to once an hour.
  let installAt = 0;
  let checkingInstall: Promise<unknown> | undefined;
  const lookAtInstall = () => {
    if (checkingInstall || (opts.once && !opts.install) || Date.now() - installAt < (opts.once ? 0 : INTAKE_MS)) return;
    installAt = Date.now();
    checkingInstall = checkInstall(store, now(), { ...opts.install, channel: ctx.config.selfUpdate.channel })
      .catch((err) => log.warn("installation check failed", { error: String(err) }))
      .finally(() => (checkingInstall = undefined));
  };

  // Requests refused for a missing capability, sent again once the job that adds it entered its base branch.
  let resendAt = 0;
  let resending: Promise<unknown> | undefined;
  const resendRefused = () => {
    if (resending || !ctx.config.lines.length || Date.now() - resendAt < (opts.once ? 0 : INTAKE_MS)) return;
    resendAt = Date.now();
    resending = resendAfterCapability(ctx, now())
      .catch((err) => log.warn("resending refused requests failed", { error: String(err) }))
      .finally(() => (resending = undefined));
  };

  // Finished jobs' traces sent to the owner's OpenTelemetry collector, when one is configured; a down collector never holds up the loop.
  let exportAt = 0;
  let exporting: Promise<void> | undefined;
  const exportTraces = () => {
    if (exporting || !ctx.config.telemetry?.otlp || Date.now() - exportAt < (opts.once ? 0 : EXPORT_MS)) return;
    exportAt = Date.now();
    exporting = exportPass(ctx).finally(() => (exporting = undefined));
  };

  // What the packages' remotes have now, for `zero package list`; the pass itself keeps it to once a day, and a slow remote never holds up the loop.
  let lookedAt = 0;
  let looking: Promise<void> | undefined;
  const lookForPackageUpdates = () => {
    if (looking || !(opts.packageUpdates ?? !opts.once) || Date.now() - lookedAt < (opts.once ? 0 : INTAKE_MS)) return;
    lookedAt = Date.now();
    looking = packageUpdatesPass(ctx, now())
      .catch((err) => log.warn("package update check failed", { error: String(err) }))
      .finally(() => (looking = undefined));
  };

  // zero's own new version, prepared off to the side when the person in charge turned it on, or only looked for when they chose a channel; the check itself keeps to when it is due. An update they asked for starts at once.
  let selfCheckedAt = 0;
  let selfChecking: Promise<void> | undefined;
  const checkSelfUpdate = () => {
    if (selfChecking || (opts.once && !opts.selfUpdate) || !selfUpdateWanted(ctx)) return;
    if (Date.now() - selfCheckedAt < (opts.once ? 0 : INTAKE_MS) && !readUpdateRequest(store)) return;
    selfCheckedAt = Date.now();
    selfChecking = selfUpdateCheck(ctx, opts.selfUpdate ?? realSelfUpdateDeps())
      .catch((err) => log.warn("self-update check failed", { error: String(err) }))
      .finally(() => (selfChecking = undefined));
  };

  // A prepared version of zero switches in once nothing runs: the switch process outlives this daemon, which stops as usual.
  let selfReadyLogged = false;
  let switchBusyLogged = false;
  const switchVersion = async () => {
    const { state } = readSelfUpdate(store);
    recordSelfUpdate(store, { state: { ...state, status: "switching", switchingAt: now().toISOString() } });
    try {
      await (opts.launchSwitch ?? launchSwitch)(ctx, state);
    } catch (err) {
      const why = `no pude iniciar el cambio a ${(state.to ?? "").slice(0, 12)}: ${String(err).slice(0, 300)}`;
      const machine = isMachineFailure(err);
      log.warn("self-update switch not started; staying on the current version", { error: why, machine });
      recordSelfUpdate(store, {
        state: { ...state, status: "idle", onDemand: undefined, problem: why, ...afterFailure(state, state.to ?? "", machine, now(), retriesAlone(ctx, state)) },
        entry: { from: state.from ?? "", to: state.to ?? "", at: now().toISOString(), outcome: "failed", reason: why },
      });
      return;
    }
    log.info("switching to the prepared version; stopping", { from: state.from, to: state.to });
    store.setKv(SHUTDOWN_KEY, now().toISOString());
  };

  // A package on the stable channel with a newer release on record is updated by a process of its own, which turns this daemon off and on again.
  const packageUpdating = () => {
    const run = readPackageRun(store);
    if (!run) return false;
    if (packageRunUnderWay(ctx, now())) return true;
    log.info("automatic package update ended", { package: run.package, version: run.version });
    store.deleteKv(PACKAGE_RUN_KEY);
    return false;
  };
  const updatePackage = async (): Promise<boolean> => {
    if (opts.once && !opts.launchPackageUpdate) return false;
    // What it would cut, or what would keep it waiting for this daemon to end.
    if (running.size || idle || urgent || unjamming || investigating || auditing || demanding || busyRunning || scheduling || looking || selfChecking) return false;
    const { status } = readSelfUpdate(store).state;
    if (status === "ready" || status === "switching") return false;
    const due = duePackageUpdate(ctx);
    if (!due || switchLockHeldAt(ctx.home.root) || packageUpdateLockHeld(ctx.home)) return false;
    log.info("updating a package to its new release: not starting new jobs until it ends", { package: due.name, version: due.version });
    try {
      await launchPackage(ctx, due, opts.launchPackageUpdate ?? launchPackageUpdate, now());
    } catch (err) {
      log.warn("package update not started; it is left to be applied by hand", { package: due.name, version: due.version, error: String(err) });
    }
    return packageUpdating();
  };

  // The initiative: while the factory is idle, scout proposes work, the unjam station diagnoses what holds the lines up, research reads the web (once a day per line), the recruiter looks for public agents for the catalog and the
  // packages' stations do their own work, one idle run at a time and never holding up the owner's jobs. They run one after the other because they share
  // limits.usdPerInitiative: each computes what is left only after the others' spans are recorded. The packages' stations go last. Shutdown cuts them all but scout short.
  let idle: Promise<void> | undefined;
  let packagesAt = 0;
  const researchStop = new AbortController();
  const idlePasses = () => {
    // Never two diagnoses at once: the daytime one, or the one asked for, may still be at work.
    if (idle || urgent || unjamming || running.size) return;
    const scouts = (opts.scout ?? !opts.once) && ctx.config.initiative !== "off";
    const unjams = (opts.unjam ?? !opts.once) && ctx.config.unjam !== "off" && ctx.config.initiative !== "off";
    const researches = (opts.research ?? !opts.once) && ctx.config.research !== "off";
    const recruits = (opts.recruit ?? !opts.once) && ctx.config.recruit !== "off" && ctx.config.initiative !== "off";
    // Each station decides on its own whether its period is over, so this only keeps the loop from asking on every wake-up.
    const stations = (opts.packages ?? !opts.once) && Boolean(ctx.config.loadedPackages?.stations.length) && Date.now() - packagesAt >= (opts.once ? 0 : INTAKE_MS);
    if (!scouts && !unjams && !researches && !recruits && !stations) return;
    if (stations) packagesAt = Date.now();
    idle = (async () => {
      if (scouts) {
        await scoutPass(ctx, passRunner(ctx.config), now(), opts.issues ?? realIssues(ctx, meter, "scout")).catch((err) => log.warn("initiative failed", { error: String(err) }));
        meter.endRun("scout");
      }
      // An unjam run asked for meanwhile goes before the next step, and never along with one.
      await startUnjamOnDemand();
      if (unjams && !researchStop.signal.aborted) {
        // The failed checks' logs are read through the meter, and not at all while GitHub holds a pause.
        const merges = githubPaused() ? undefined : (opts.merges ?? realMerges(ctx, meter, "unjam"));
        await unjamPass(ctx, passRunner(ctx.config), now(), researchStop.signal, merges).catch((err) => log.warn("unjam failed", { error: String(err) }));
        meter.endRun("unjam");
      }
      await startUnjamOnDemand();
      if (researches && !researchStop.signal.aborted)
        await researchPass(ctx, passRunner(ctx.config), now(), researchStop.signal).catch((err) => log.warn("research failed", { error: String(err) }));
      await startUnjamOnDemand();
      if (recruits && !researchStop.signal.aborted)
        await recruitPass(ctx, passRunner(ctx.config), now(), researchStop.signal).catch((err) => log.warn("recruiter failed", { error: String(err) }));
      await startUnjamOnDemand();
      if (stations && !researchStop.signal.aborted)
        await packagesPass(ctx, passRunner(ctx.config), now(), { signal: researchStop.signal }).catch((err) => log.warn("package stations failed", { error: String(err) }));
    })().finally(() => (idle = undefined));
  };

  // The stations' scheduled passes call no model, so they run in the background whatever the line is doing; scheduledPass itself respects the andon.
  let schedulesAt = 0;
  let scheduling: Promise<void> | undefined;
  const runSchedules = () => {
    if (scheduling || !(opts.packages ?? !opts.once) || !ctx.config.loadedPackages?.stations.some((s) => s.schedule.length) || Date.now() - schedulesAt < (opts.once ? 0 : INTAKE_MS)) return;
    schedulesAt = Date.now();
    scheduling = scheduledPass(ctx, now(), { signal: researchStop.signal })
      .catch((err) => log.warn("scheduled stations failed", { error: String(err) }))
      .finally(() => (scheduling = undefined));
  };

  // A run the person in charge asked for waits neither for the queue nor for scout or research: its own background pass,
  // which starts no job and takes no job's place. onDemandPass itself holds requests back for the andon, the budget and missing secrets.
  let onDemandAt = 0;
  let demanding: Promise<void> | undefined;
  const runOnDemand = () => {
    if (demanding || !(opts.packages ?? !opts.once) || !onDemandPending(ctx) || Date.now() - onDemandAt < (opts.once ? 0 : INTAKE_MS)) return;
    onDemandAt = Date.now();
    demanding = onDemandPass(ctx, passRunner(ctx.config), now(), { signal: researchStop.signal })
      .catch((err) => log.warn("on-demand stations failed", { error: String(err) }))
      .finally(() => (demanding = undefined));
  };

  // The stations that declare whenBusy run their regular turn in their period with jobs queued or running, or a self-update waiting to switch:
  // their own background pass, which takes no job slot and waits neither for the box nor for a line. busyPass itself respects the andon, the budget and missing secrets.
  let busyAt = 0;
  let busyRunning: Promise<void> | undefined;
  const runBusyStations = () => {
    if (busyRunning || !(opts.packages ?? !opts.once) || !whenBusyStations(ctx) || Date.now() - busyAt < (opts.once ? 0 : INTAKE_MS)) return;
    busyAt = Date.now();
    busyRunning = busyPass(ctx, passRunner(ctx.config), now(), { signal: researchStop.signal })
      .catch((err) => log.warn("busy-time stations failed", { error: String(err) }))
      .finally(() => (busyRunning = undefined));
  };

  // A pull request blocked for hours cannot wait for an idle factory: the unjam station looks at its line during the day, in the background
  // and one pass at a time. urgentUnjamPass itself keeps it off the owner's way (andon, budget, a free slot, nothing of the owner queued).
  let urgentAt = 0;
  let urgent: Promise<unknown> | undefined;
  const runUrgentUnjam = () => {
    if (urgent || idle || unjamming || !(opts.urgentUnjam ?? !opts.once) || ctx.config.unjam === "off" || !ctx.config.unjam.urgentAfterHours || Date.now() - urgentAt < (opts.once ? 0 : INTAKE_MS)) return;
    urgentAt = Date.now();
    const merges = githubPaused() ? undefined : (opts.merges ?? realMerges(ctx, meter, "unjam"));
    urgent = urgentUnjamPass(ctx, passRunner(ctx.config), now(), { running: running.size, signal: researchStop.signal, merges })
      .catch((err) => log.warn("daytime unjam failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("unjam");
        urgent = undefined;
      });
  };

  // A pull request out of automatic fixes waits for its one diagnosis, taking the daytime pass's place so two never run at once.
  let rescueAt = 0;
  const runRescue = () => {
    if (urgent || idle || unjamming || !(opts.rescue ?? !opts.once) || ctx.config.unjam === "off" || (opts.once ? rescueAt > 0 : Date.now() - rescueAt < INTAKE_MS) || githubPaused() || !rescuePending(store).length) return;
    rescueAt = Date.now();
    urgent = rescuePass(ctx, passRunner(ctx.config), now(), { running: running.size, signal: researchStop.signal, merges: opts.merges ?? realMerges(ctx, meter, "unjam") })
      .catch((err) => log.warn("rescue diagnosis failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("unjam");
        urgent = undefined;
      });
  };

  // An unjam run the person in charge asked for: its own background pass, which takes no job slot and waits for no job. Never two diagnoses at
  // once, and limits.usdPerInitiative is shared: it waits for the daytime pass to end and runs between the idle run's steps, never along with one.
  let unjamming: Promise<void> | undefined;
  const startUnjamOnDemand = () => {
    if (unjamming || stopping || researchStop.signal.aborted || !(opts.unjamOnDemand ?? !opts.once) || !unjamOnDemandReady(ctx, now())) return unjamming;
    const merges = githubPaused() ? undefined : (opts.merges ?? realMerges(ctx, meter, "unjam"));
    unjamming = unjamOnDemandPass(ctx, passRunner(ctx.config), now(), { signal: researchStop.signal, merges })
      .catch((err) => log.warn("on-demand unjam failed", { error: String(err) }))
      .finally(() => {
        meter.endRun("unjam");
        unjamming = undefined;
      });
    return unjamming;
  };
  const runUnjamOnDemand = () => {
    if (!idle && !urgent) void startUnjamOnDemand();
  };

  // A research run the person in charge asked for: its own background pass, which takes no job slot, has its own cap and so waits
  // neither for the idle run nor for the diagnoses. Unlike the other passes, the andon cuts it mid-call.
  let investigating: Promise<void> | undefined;
  let investigationStop = new AbortController();
  const runResearchOnDemand = () => {
    if (investigating || stopping || !(opts.researchOnDemand ?? !opts.once) || !researchOnDemandReady(ctx, now())) return;
    investigationStop = new AbortController();
    investigating = researchOnDemandPass(ctx, passRunner(ctx.config), now(), { signal: AbortSignal.any([investigationStop.signal, researchStop.signal]) })
      .catch((err) => log.warn("on-demand research failed", { error: String(err) }))
      .finally(() => (investigating = undefined));
  };

  // A performance audit the person in charge asked for: its own background pass, read-only, which takes no job slot and waits for no job.
  let auditing: Promise<void> | undefined;
  const runPerformanceAudit = () => {
    if (auditing || stopping || researchStop.signal.aborted || !(opts.performanceAudit ?? !opts.once) || !performanceAuditReady(ctx, now())) return;
    auditing = performanceAuditPass(ctx, passRunner(ctx.config), now(), { signal: researchStop.signal })
      .catch((err) => log.warn("performance audit failed", { error: String(err) }))
      .finally(() => (auditing = undefined));
  };

  // Set only when the loop ends because it was asked to; an error leaves the heartbeat behind, so the factory reads as crashed.
  let stopped: DaemonStopReason | undefined;
  try {
    while (!stopping) {
      beat();
      if (store.getKv(SHUTDOWN_KEY)) {
        shutdown();
        stopped = "shutdown";
        break;
      }
      if (investigating && store.getKv(ANDON_KEY) === "on") investigationStop.abort("andon" satisfies StopReason);
      try {
        ctx.config = await factoryConfig(ctx.home);
        followAutostart();
      } catch (err) {
        log.error("cannot load factory definition; not starting new jobs", { error: String(err) });
        await sleep(pollMs);
        continue;
      }

      holdAwake();
      if (Date.now() - boxCheckedAt > BOX_RECHECK_MS) refreshBox();
      readGate(ctx);
      tunnel.tick();
      if (!githubPaused()) {
        takeIssues();
        syncProposals();
        mergeReady();
        followMigrations();
        confirmDeploys();
        findReverts();
        readAlerts();
        coordinate();
        shareLines();
      }
      keepRemoteSession();
      takeLinear();
      takeJira();
      retryCleanups();
      readBilling();
      lookAtInstall();
      resendRefused();
      closeResolved();
      // A `once` run sees what it released before it decides there is nothing to start.
      const followed = followDependencies();
      if (opts.once) await followed;
      exportTraces();
      // A package update under way is about to turn this daemon off: what it would cut waits for the next one.
      let packageBusy = packageUpdating();
      if (!packageBusy) {
        runSchedules();
        runOnDemand();
        runBusyStations();
        runUnjamOnDemand();
        runRescue();
        runUrgentUnjam();
        runResearchOnDemand();
        runPerformanceAudit();
        lookForPackageUpdates();
        checkSelfUpdate();
      }
      await importSwitchResult(ctx);
      await expireQuestions(ctx, coordinated());
      await noticeQuestions(ctx, async (n) => {
        log.warn(n.text, { job: n.job.id, notice: n.kind });
        // The issue already hears of a new question from the intake pass: only the reminder is a new comment there.
        if (n.kind === "reminder") await commentOnJobIssue(ctx, opts.issues ?? realIssues(ctx, meter, "issues"), n.job.id, n.text).catch((err) => log.warn("reminder comment failed", { error: String(err) }));
      }).catch((err) => log.warn("question notices failed", { error: String(err) }));

      const andon = store.getKv(ANDON_KEY) === "on";
      for (const [id, r] of running) {
        if (andon) r.controller.abort("andon" satisfies StopReason);
        else if (store.getJob(id)?.stopRequested) r.controller.abort("stop" satisfies StopReason);
      }

      // In a container nobody can have meant local copies by accident: without the box, work waits and `zero status` says why.
      const boxWait = waitsForBox(ctx);
      if (boxWait && !boxWaitLogged) log.warn("waiting for the box: not starting jobs", { problems: currentBox(ctx).availability.problems.join("; ") });
      boxWaitLogged = boxWait;

      const { state: selfState } = readSelfUpdate(store);
      // A version prepared for another channel holds nothing up: the next check drops it.
      const selfReady = (ctx.config.selfUpdate.enabled || selfState.onDemand === true) && (!opts.once || Boolean(opts.launchSwitch)) && selfState.status === "ready" && ofChannel(selfState, ctx.config.selfUpdate.channel);
      if (selfReady && !selfReadyLogged) log.info("self-update ready: not starting new jobs until the switch", { running: running.size });
      selfReadyLogged = selfReady;
      // A switch still at work (an earlier one taken for dead) is never doubled: the ready version waits for it to end.
      const switchBusy = selfReady && !running.size && switchLockHeldAt(ctx.home.root);
      if (switchBusy && !switchBusyLogged) log.warn("self-update ready but another switch is still at work; waiting for it");
      switchBusyLogged = switchBusy;
      if (selfReady && !running.size && !switchBusy && !packageBusy) {
        await switchVersion();
        continue;
      }

      if (!selfReady && !packageBusy) packageBusy = await updatePackage();

      let startable = false;
      if (!selfReady && !packageBusy && !andon && !budgetState(store, ctx.config, now()).reached) {
        const at = now();
        const queued = ownerFirst(store.listJobs({ status: ["queued"] }), at);
        const held = migrationHolds(store);
        for (const job of queued) {
          if (job.stopRequested) {
            await finalizeJob(ctx, job, "stopped", { reason: STOPPED_BY_YOU });
            continue;
          }
          // Waiting for its migration's pull request: not startable, and nothing else waits for it.
          if (held.has(job.id)) continue;
          const runningJobs = [...running.keys()].map((id) => store.getJob(id)).filter((j): j is Job => j !== undefined);
          if (waitsItsTurn(job, runningJobs, activeJobs(store), at)) continue;
          const busy = [...running.values()].some((r) => r.line === job.line);
          if (busy) continue;
          const line = ctx.config.lines.find((l) => l.name === job.line);
          if (!line) {
            // A job from the shared queue whose line went away here is left for the machines that have it.
            if (readQueued(store, job.id)?.origin === "imported") continue;
            await finalizeJob(ctx, job, "failed", { reason: `La línea "${job.line}" ya no existe en la fábrica.` });
            continue;
          }
          // What it goes after is not in the base yet: it takes no turn and no slot.
          if (pendingDependencies(job).length) continue;
          if (boxWait) continue;
          // A paused line's jobs stay queued, as they are, until it is resumed.
          if (linePaused(store, line.name)) continue;
          // The read-only check there would take the job's branch and integration for the call's doing.
          if (beingGuarded(line.repo)) {
            startable = true;
            continue;
          }
          if (running.size >= ctx.config.concurrency) {
            startable = true;
            break;
          }
          // A distributed factory runs only what it took: a job another machine holds stays in the local queue, as it is.
          const coord = protocol();
          const machine = coord && machineIdentity(store, ctx.config);
          if (coord && machine) {
            // A job from another machine is taken only when this one has what it needs: the box, and its engines.
            const queuedHere = readQueued(store, job.id);
            if (queuedHere?.origin === "imported" && !canTake(queuedHere.needs, ctx.config, currentBox(ctx).availability.ready)) continue;
            const claim = githubPaused()
              ? undefined
              : await claimJob(coord, job.id, machine, now(), ctx.config.distributed!.leaseMinutes, { keepFinished: true }).catch((err) => {
                  log.warn("claiming the job failed; not starting it", { job: job.id, error: String(err) });
                  return undefined;
                });
            // Another machine already ended it: this copy ends the same way, telling its origin nothing.
            if (claim && !claim.claimed && finished(claim.holder) && store.getJob(job.id)?.status === "queued")
              await finalizeJob(ctx, store.getJob(job.id)!, claim.holder.status, { reason: endedOn(claim.holder.name) });
            if (!claim?.claimed) continue;
            // Another machine pushed this job's progress, or held it until its lease ran out: it goes on from that checkpoint.
            await resumeProgress({ api: coord, store, machine, repo: line.repo, remote: line.remote }, job.id, Boolean(claim.takenFrom)).catch((err) =>
              log.warn("resuming the job from its pushed progress failed; running it as it is", { job: job.id, error: String(err) }),
            );
          }
          startable = true;
          const controller = new AbortController();
          const { availability } = currentBox(ctx);
          const box = readyBox(ctx.config);
          // A check that cannot reach the coordination repository lets the job go on: only a claim read as another machine's stops it.
          const holds =
            coord && machine
              ? () =>
                  stillHolds(coord, job.id, machine.id).catch((err) => {
                    log.warn("checking the job's claim failed; going on", { job: job.id, error: String(err) });
                    return true;
                  })
              : undefined;
          const pushes = coord && machine ? { pushProgress: (j: Job, copy: WorkCopy) => pushProgress({ api: coord, store, machine, repo: line.repo, remote: line.remote, now }, j, copy) } : undefined;
          const mergeApi = opts.merges ?? realMerges(ctx, meter, "merges");
          const deps = { ...ctx, config: ctx.config, runAgent: agentRunner(ctx.config), mergeApi, box, boxAvailability: availability, ...(holds && { holds }), ...pushes };
          const done = runJob(job.id, deps, controller.signal)
            .then((end) => (coord && machine ? releaseAtEnd(coord, machine, end, controller.signal) : undefined))
            .catch((err) => log.error("job runner crashed", { job: job.id, error: String(err) }))
            .finally(() => running.delete(job.id));
          running.set(job.id, { line: job.line, controller, done });
        }
      }

      if (!selfReady && !packageBusy && !andon && !startable && !boxWait) {
        idlePasses();
      }

      // An express run keeps a `once` run alive, so the andon still cuts it.
      if (opts.once && !running.size && !startable && !investigating) {
        stopped = "once";
        break;
      }
      await Promise.race([sleep(pollMs), ...[...running.values()].map((r) => r.done)]);
    }
    stopped ??= "signal";
  } finally {
    // A shutdown cuts research and the packages' stations short, scheduled and on-demand passes included; a `once` run lets them finish.
    if (stopping) researchStop.abort();
    await Promise.allSettled([...running.values()].map((r) => r.done));
    await intake;
    await linearIntake;
    await jiraIntake;
    await publishing;
    await merging;
    await migrating;
    await confirming;
    await checkingReverts;
    await readingAlerts;
    await coordinating;
    await sharingLines;
    await remoting;
    if (stopping || (stopped !== undefined && stopped !== "once")) await remoteDaemonPark(ctx, opts.remoteClient);
    await cleaning;
    await readingBilling;
    await checkingInstall;
    await resending;
    await closingResolved;
    await following;
    await exporting;
    await scheduling;
    await demanding;
    await busyRunning;
    await urgent;
    await unjamming;
    await investigating;
    await auditing;
    await looking;
    await selfChecking;
    await idle;
    awake.release();
    store.deleteKv(KEEP_AWAKE_KEY);
    tunnel.stop();
    panel?.close();
    panel?.closeAllConnections();
    process.removeListener("SIGINT", shutdown);
    process.removeListener("SIGTERM", shutdown);
    const mine = daemonInfo(store, now());
    if (stopped && mine.pid === process.pid) {
      store.deleteKv(DAEMON_KEY);
      store.setKv(STOPPED_KEY, JSON.stringify({ at: now().toISOString(), reason: stopped } satisfies StopRecord));
    }
    log.info(stopped ? "factory stopped" : "factory ended by an error", { pid: process.pid });
  }
}

/**
 * Where a background pass runs an engine: on this machine, except one with no sandbox of its own
 * whenever the box is ready at the time of the call. Checked on this machine, it waits for the jobs
 * running in its folder, since the check would take what they do to the repository for the call's doing.
 */
export const passExecute = (box: () => BoxExecutor | undefined, jobsIn: (folder: string) => Promise<unknown>[]): EngineExecute => async (engine, req, trace, station) => {
  if (!engine.unsandboxed) return runHere(engine, req, trace, station);
  const boxed = box()?.execute;
  if (boxed) return boxed(engine, req, trace, station);
  for (let busy = jobsIn(req.cwd); busy.length; busy = jobsIn(req.cwd)) await Promise.all(busy);
  return runHere(engine, req, trace, station);
};

/** Whether a queued job must wait although its line is free: `running` are the daemon's running jobs, `active` every queued or running job in the store. */
export function waitsItsTurn(job: Job, running: Job[], active: Job[], now: Date = new Date()): boolean {
  const level = effectivePriority(job, now);
  // Low priority (by default the initiative's own jobs and the packages') never goes ahead of other work: one at a time, and only while nothing else is queued or running.
  if (level === "baja") return running.length > 0 || active.some((j) => j.status === "running" || priorityRank(effectivePriority(j, now)) > priorityRank(level));
  // At most one urgent job runs at a time; the next one waits without holding other lines back.
  if (level === "urgente") return running.some((j) => effectivePriority(j, now) === "urgente");
  return false;
}

/** Queued jobs in the order the daemon considers them: highest effective priority first, the oldest first within one (stable on ties). */
export function ownerFirst(jobs: Job[], now: Date = new Date()): Job[] {
  const created = (j: Job) => (j.createdAt ? Date.parse(j.createdAt) || 0 : 0);
  return jobs
    .map((job, i) => ({ job, i, rank: priorityRank(effectivePriority(job, now)) }))
    .sort((a, b) => b.rank - a.rank || created(a.job) - created(b.job) || a.i - b.i)
    .map((e) => e.job);
}

/** Expired questions held until the decisions are read: when the daemon first saw each one expired. */
export const OVERDUE_KEY = "coord:overdue";
const OVERDUE_MAX_MS = 60 * 60_000;

/**
 * Questions nobody answered in time get their default answer. With the
 * coordination in use, only after a pass begun past the expiry has read what
 * other machines decided, or 60 minutes after this daemon first saw it expired.
 */
async function expireQuestions(ctx: FactoryContext, coordinated: boolean) {
  const { store } = ctx;
  const now = (ctx.now ?? (() => new Date()))().getTime();
  const read = Date.parse(store.getKv(DECISIONS_READ_KEY) ?? "");
  const raw = store.getKv(OVERDUE_KEY);
  const seen = JSON.parse(raw ?? "{}") as Record<string, number>;
  const held: Record<string, number> = {};
  for (const job of store.listJobs({ status: ["waiting"] })) {
    const q = job.question;
    if (!q || Date.parse(q.expiresAt) > now) continue;
    if (coordinated && !(read > Date.parse(q.expiresAt))) {
      const key = `${job.id} ${q.askedAt}`;
      const since = seen[key] ?? now;
      if (now - since < OVERDUE_MAX_MS) {
        held[key] = since;
        continue;
      }
    }
    // A decision of another machine may have come in while an earlier one of the list was being settled.
    const current = store.getJob(job.id);
    if (current?.status !== "waiting" || current.question?.askedAt !== q.askedAt) continue;
    log.info("question expired", { job: job.id, kind: q.kind, default: q.onTimeout });
    await answerJob(ctx, current, q.onTimeout, "venció sin respuesta", { expired: true });
  }
  const next = Object.keys(held).length ? JSON.stringify(held) : undefined;
  if (next === raw) return;
  if (next) store.setKv(OVERDUE_KEY, next);
  else store.deleteKv(OVERDUE_KEY);
}
