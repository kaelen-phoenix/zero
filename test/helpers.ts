import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll } from "vitest";
import { stringify } from "yaml";
import { agentName, quotaAttrs, type AgentRequest, type AgentRun, type AgentRunner, type AgentStation } from "../src/agent.js";
import { openTownhall, type FactoryContext } from "../src/app.js";
import { parseFactory } from "../src/config.js";
import { factoryHome } from "../src/home.js";
import type { Spec } from "../src/line/spec.js";
import type { Review } from "../src/line/review.js";
import { Store } from "../src/state/store.js";
import { AGENT_SPAN } from "../src/telemetry/metrics.js";
import { Tracer } from "../src/telemetry/tracer.js";
import type { BoxExecutor } from "../src/box/executor.js";
import { sh } from "../src/shell.js";
import { memoryKeyring, SecretStore } from "../src/keychain.js";

const dirs: string[] = [];
const stores: Store[] = [];

/** False where the temp folder is mounted noexec (the box): tests that run a script or a hook placed there cannot work. */
export const tmpRunsPrograms = (() => {
  const dir = mkdtempSync(join(tmpdir(), "zero-exec-"));
  try {
    writeFileSync(join(dir, "probe"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    return spawnSync(join(dir, "probe")).status === 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})();

export function tempDir(prefix = "zero-test-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

export function cleanup() {
  for (const store of stores.splice(0)) {
    try {
      store.close();
    } catch {
      // already closed by the test
    }
  }
  removeTempDirs(dirs.splice(0));
}

/** Codes of a folder still held by another process (on Windows, often a git process of a test that timed out). */
const BUSY = new Set(["EBUSY", "EPERM", "ENOTEMPTY"]);

/**
 * Removes a temp folder, retrying while it is busy. A folder that is still busy after the retries only
 * gets a warning, so it does not break the next test; any other error is thrown.
 */
export function removeTempDir(dir: string, rm: typeof rmSync = rmSync) {
  try {
    rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (!code || !BUSY.has(code)) throw err;
    console.warn(`could not remove the temp folder ${dir} (${code})`);
  }
}

export function removeTempDirs(list: string[], rm: typeof rmSync = rmSync) {
  for (const dir of list) removeTempDir(dir, rm);
}

type RunResult = Pick<SpawnSyncReturns<string>, "status" | "signal" | "error"> & { stderr?: string | null };

/**
 * Why a command of `run` failed: the spawn error (its code, or its message), the exit status and the signal,
 * then stderr when there is any. A process that could not start has no stderr, so the cause is in the rest.
 */
export function runFailure(cmd: string, args: string[], r: RunResult): string {
  const parts: string[] = [];
  if (r.error) {
    const code = (r.error as NodeJS.ErrnoException).code;
    parts.push(code && !r.error.message.includes(code) ? `${code} ${r.error.message}` : r.error.message);
  }
  parts.push(`exit ${r.status ?? "none"}`);
  if (r.signal) parts.push(`signal ${r.signal}`);
  const stderr = r.stderr?.trim();
  if (stderr) parts.push(stderr);
  return `${[cmd, ...args].join(" ")}: ${parts.join(", ")}`;
}

export function run(cmd: string, args: string[], cwd: string): string {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  if (r.error || r.status !== 0) throw new Error(runFailure(cmd, args, r));
  return r.stdout.trim();
}

export const gitIn = (cwd: string, ...args: string[]) => run("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd);

export function writeTree(root: string, files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

/**
 * Template repositories by file set. cleanup() never removes them: they go after the test file (each file
 * loads its own helpers), or when the worker exits, since a worker that is terminated skips afterAll.
 */
const templates = new Map<string, string>();
const stats = { built: 0, copied: 0 };
const TEMPLATES = Symbol.for("zero.test.gitRepoTemplates");

afterAll(() => {
  for (const dir of templates.values()) {
    removeTempDir(dir);
    templateDirs().delete(dir);
  }
  templates.clear();
});

function templateDirs(): Set<string> {
  const scope = globalThis as { [TEMPLATES]?: Set<string> };
  if (!scope[TEMPLATES]) {
    const all = new Set<string>();
    scope[TEMPLATES] = all;
    process.once("exit", () => {
      for (const dir of all) {
        try {
          rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        } catch {
          // the OS temp folder gets it eventually
        }
      }
    });
  }
  return scope[TEMPLATES];
}

function buildTemplate(files: Record<string, string>): string {
  const repo = mkdtempSync(join(tmpdir(), "zero-repo-template-"));
  templateDirs().add(repo);
  run("git", ["init", "-q", "-b", "main"], repo);
  appendFileSync(join(repo, ".git", "config"), "[core]\n\tautocrlf = false\n");
  writeTree(repo, files);
  gitIn(repo, "add", "-A");
  // Without this, commit leaves a detached `git maintenance` whose lock in .git/objects can vanish while the template is copied.
  gitIn(repo, "-c", "maintenance.auto=false", "commit", "-q", "-m", "init");
  return repo;
}

/**
 * A git repository on `main` with one commit. Each distinct file set is built with git once per loaded
 * helpers module and every call gets a fresh copy of it, because spawning git is most of a test's setup time.
 */
export function gitRepo(files: Record<string, string> = { "README.md": "# demo\n" }): string {
  const key = JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  let template = templates.get(key);
  if (template) stats.copied++;
  else {
    template = buildTemplate(files);
    templates.set(key, template);
    stats.built++;
  }
  const repo = tempDir("zero-repo-");
  cpSync(template, repo, { recursive: true });
  return repo;
}

/** How many gitRepo calls built a template with git and how many copied an existing one. */
export const gitRepoStats = () => ({ ...stats });

/** A state store in a temporary directory, closed after the test. */
export function testStore(name = "state.db"): Store {
  const store = new Store(join(tempDir(), name));
  stores.push(store);
  return store;
}

/** A factory in a temporary ZERO_HOME, with the given definition. */
export function testFactory(definition: Record<string, unknown>, now?: () => Date): FactoryContext {
  const home = factoryHome(tempDir("zero-home-"));
  const yaml = stringify(definition);
  mkdirSync(home.root, { recursive: true });
  writeFileSync(home.config, yaml);
  const store = new Store(home.db, now);
  stores.push(store);
  return { home, config: parseFactory(yaml), store, tracer: new Tracer(store, now), townhall: openTownhall(home, now), secrets: new SecretStore(home, memoryKeyring(), {}), now };
}

export const validSpec = (over: Partial<Spec> = {}): Spec => ({
  feasible: true,
  reason: "",
  title: "Health endpoint",
  summary: "Vas a tener una dirección /health que confirma que el servicio está vivo.",
  capability: "health-check",
  requirements: [
    {
      name: "Health check",
      text: "The service SHALL answer GET /health with status 200.",
      scenarios: [{ name: "Alive", when: "a client requests GET /health", then: "the response status is 200" }],
    },
  ],
  tasks: ["Add the route", "Add a test"],
  risks: [],
  learnings: [],
  followUps: [],
  ...over,
});

export const cleanReview = (over: Partial<Review> = {}): Review => ({ summary: "LGTM", findings: [], learnings: [], ...over });

type Handler = (req: AgentRequest<any>, call: number) => Partial<AgentRun<any>> | void | Promise<Partial<AgentRun<any>> | void>;

/**
 * An agent runner that never calls a model: each station (or custom agent, by
 * its name) runs a handler that can write files in `req.cwd` and return
 * structured output. Records an agent span like the real runner does.
 */
export function fakeAgents(handlers: Partial<Record<AgentStation | (string & {}), Handler>>, costPerCall = 0.1) {
  const calls: AgentRequest<any>[] = [];
  const count: Record<string, number> = {};
  const runner: AgentRunner = async <T>(req: AgentRequest<T>): Promise<AgentRun<T>> => {
    calls.push(req);
    const name = agentName(req);
    count[name] = (count[name] ?? 0) + 1;
    const engine = req.engine?.name ?? "fake";
    const span = req.trace?.tracer.start(AGENT_SPAN, { jobId: req.trace.jobId, parentId: req.trace.parentId, attrs: { ...req.trace.attrs, "gen_ai.agent.name": name, "gen_ai.request.model": req.engine?.model, "zero.engine": engine, "zero.engine.replaces": req.engine?.replaces, "zero.engine.reason": req.engine?.reason } });
    const fallback: Partial<AgentRun<any>> =
      req.station === "spec" ? { output: validSpec() } : req.station === "review" || req.station === "security" ? { output: cleanReview() } : {};
    const result = { ok: true, text: "done", costUsd: costPerCall, costSource: "reported" as const, engine, ...fallback, ...((await handlers[name]?.(req, count[name]!)) ?? {}) };
    span?.end(result.ok ? "ok" : "error", { "zero.cost.usd": result.costUsd, "zero.cost.source": result.costSource, ...quotaAttrs(result.quota), ...(result.signedOut && { "zero.engine.signed_out": true }), ...(result.outdated && { "zero.engine.outdated": result.outdated }) });
    return result as AgentRun<T>;
  };
  return { runner, calls, count };
}

/**
 * A box that runs everything on this machine, recording what would have run
 * inside the container. Exercises the box code path (clone copy, shell routed
 * through the box, publish before integrating) without a container runtime.
 */
export function simulatedBox(agentRunner: AgentRunner) {
  const calls: { command: string; mount: string; cwd: string }[] = [];
  const box: BoxExecutor = {
    runtime: "simulated",
    image: "zero-box:test",
    async shell(command, o) {
      calls.push({ command, mount: o.mount, cwd: o.cwd });
      return sh(command, o.cwd, { timeoutMs: o.timeoutMs ?? 60_000, signal: o.signal });
    },
    execute: (engine, req) => engine.run(req),
    agentRunner: () => agentRunner,
  };
  return { box, calls };
}
