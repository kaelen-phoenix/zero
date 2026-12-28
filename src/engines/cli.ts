import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { CustomEngine } from "../config.js";
import { killTree } from "../leftovers.js";
import { spawnTarget } from "../shell.js";
import { acpEngine } from "./acp.js";
import { CODEX_MIN_VERSION } from "./sign-in.js";
import { toStrictSchema, withoutOptionalNulls } from "./codex-schema.js";
import type { Engine, EngineRequest, EngineResult, QuotaReport, QuotaWindow } from "./types.js";

export interface Invocation {
  bin: string;
  args: string[];
  /** Sent on stdin when the CLI reads the prompt from there. */
  stdin?: string;
  /** Variables for this call alone, over the request's `env`. */
  env?: Record<string, string>;
}

interface ProcessResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  cancelled: boolean;
}

export function runProcess({ bin, args, stdin }: Invocation, cwd: string, timeoutMs: number, signal?: AbortSignal, env?: Record<string, string>): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const target = spawnTarget(bin, cwd);
    // A process group of its own outside Windows: a cut call takes down what the engine started too.
    const child = spawn(target.bin, args, { cwd: target.cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, detached: process.platform !== "win32", ...(env && { env: { ...process.env, ...env } }) });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let cancelled = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, timeoutMs);
    const cancel = () => {
      cancelled = true;
      killTree(child);
    };
    if (signal?.aborted) cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (err) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      reject(new Error(`cannot start "${bin}": ${err.message}. Is it installed and on PATH?`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      resolve({ code, stdout, stderr, timedOut, cancelled });
    });
    // A process that exits without reading breaks the pipe: its `close` or `error` decides the result.
    child.stdin.on("error", () => {});
    child.stdin.end(stdin ?? "");
  });
}

/** The prompt as seen by CLIs without a separate system prompt. */
export const fullPrompt = (req: EngineRequest) => `${req.instructions}\n\n---\n\n${req.prompt}`;

/** Final text from a CLI's stdout: JSON envelopes are unwrapped, plain text is passed through. */
export function finalText(stdout: string): string {
  const trimmed = stdout.trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed === "object" && parsed) {
      for (const key of ["result", "response", "text", "output", "message"]) {
        if (typeof parsed[key] === "string") return parsed[key];
      }
    }
  } catch {
    // not a JSON envelope
  }
  return trimmed;
}

/** A clean exit without text is an engine failure, not an empty answer. */
function fromText(name: string, text: string, stderr: string): EngineResult {
  if (text.trim()) return { ok: true, text };
  const tail = stderr.trim().slice(-2000);
  return { ok: false, text: `${name} devolvió salida vacía${tail ? `: ${tail}` : ""}` };
}

/** How an engine differs from one that answers on stdout and reports no plan. */
interface ExecuteHooks {
  output?: (r: ProcessResult) => string | Promise<string>;
  /** What explains a failed exit. */
  failure?: (r: ProcessResult) => string;
  /** The plan reading of a call that was not cancelled. */
  quota?: (r: ProcessResult, ok: boolean) => Promise<QuotaReport | undefined>;
  /** Whether a failed exit says the engine's session expired or was never started; only asked on a non-zero exit that was not cut by time. */
  signedOut?: (r: ProcessResult) => boolean;
}

async function execute(name: string, inv: Invocation, req: EngineRequest, hooks: ExecuteHooks = {}): Promise<EngineResult> {
  const env = inv.env ? { ...req.env, ...inv.env } : req.env;
  const r = await runProcess(inv, req.cwd, req.timeoutMs, req.signal, env);
  if (r.cancelled) return { ok: false, text: `${name} cancelled` };
  const result = await outcome(name, r, req, hooks);
  const quota = await hooks.quota?.(r, result.ok);
  return quota ? { ...result, quota } : result;
}

async function outcome(name: string, r: ProcessResult, req: EngineRequest, { output = (p) => finalText(p.stdout), failure = (p) => p.stderr || p.stdout, signedOut }: ExecuteHooks): Promise<EngineResult> {
  if (r.timedOut) return { ok: false, text: `${name} timed out after ${req.timeoutMs / 60_000} min`, timedOut: true };
  if (r.code !== 0) return { ok: false, text: `${name} exited with ${r.code}: ${failure(r).slice(-2000)}`, ...(signedOut?.(r) && { signedOut: true }) };
  return fromText(name, await output(r), r.stderr);
}

// ── OpenAI Codex ─────────────────────────────────────────────────────────────

/** `codex login status` is only a courtesy: it never holds a finished call for longer than this. */
const CODEX_LOGIN_TIMEOUT_MS = 10_000;
const CODEX_API_KEYS = ["CODEX_API_KEY", "OPENAI_API_KEY"];
/** How deep an event is searched for `rate_limits`. */
const RATE_LIMITS_MAX_DEPTH = 16;

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject => typeof value === "object" && value !== null;

/** The JSON objects among the lines of `codex exec --json`; other lines are skipped. */
export function codexEvents(stdout: string): JsonObject[] {
  return stdout.split(/\r?\n/).flatMap((line) => {
    if (!line.trimStart().startsWith("{")) return [];
    try {
      return [JSON.parse(line) as JsonObject];
    } catch {
      return [];
    }
  });
}

/** The answer when the last-message file cannot be read: raw events are never an answer. */
export function codexAnswer(stdout: string): string {
  const events = codexEvents(stdout);
  if (!events.length) return stdout;
  const messages = events.flatMap((e) => (e.type === "item.completed" && isObject(e.item) && e.item.type === "agent_message" && typeof e.item.text === "string" ? [e.item.text] : []));
  return messages.at(-1) ?? "";
}

/** What the last `error` or `turn.failed` event says. */
export function codexError(stdout: string): string | undefined {
  const messages = codexEvents(stdout).flatMap((e) => {
    if (e.type !== "error" && e.type !== "turn.failed") return [];
    const message = isObject(e.error) ? e.error.message : e.message;
    return typeof message === "string" && message.trim() ? [message] : [];
  });
  return messages.at(-1);
}

/** How a `codex login status` output says the session is billed; undefined when it does not say. */
export function codexLoginBilling(output: string): QuotaReport["billing"] | undefined {
  if (/not logged in/i.test(output)) return undefined;
  if (/chatgpt/i.test(output)) return "subscription";
  return /api[ -]?key/i.test(output) ? "api" : undefined;
}

function windowLabel(name: string, minutes: unknown): string {
  if (typeof minutes !== "number" || !(minutes > 0)) return name;
  if (minutes === 10_080) return "semana";
  if (minutes % 60 !== 0) return `${minutes} minutos`;
  return minutes === 60 ? "1 hora" : `${minutes / 60} horas`;
}

function isoTime(ms: number): string | undefined {
  const at = new Date(ms);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
}

/** A window's renewal: `resets_at` (Unix seconds), else `resets_in_seconds` from `now`. */
function windowReset(raw: JsonObject, now: Date): string | undefined {
  const at = typeof raw.resets_at === "number" ? isoTime(raw.resets_at * 1000) : undefined;
  if (at) return at;
  return typeof raw.resets_in_seconds === "number" ? isoTime(now.getTime() + raw.resets_in_seconds * 1000) : undefined;
}

function rateLimitWindows(limits: unknown, now: Date): QuotaWindow[] {
  if (!isObject(limits)) return [];
  return (["primary", "secondary"] as const).flatMap((name): QuotaWindow[] => {
    const raw = limits[name];
    if (!isObject(raw) || typeof raw.used_percent !== "number" || !Number.isFinite(raw.used_percent)) return [];
    const utilization = Math.max(0, Math.min(1, raw.used_percent / 100));
    const resetsAt = windowReset(raw, now);
    return [{ name, label: windowLabel(name, raw.window_minutes), utilization, status: utilization >= 1 ? "exhausted" : "ok", ...(resetsAt && { resetsAt }) }];
  });
}

/** The last valid `rate_limits` at any level of a value. */
function nestedWindows(value: unknown, now: Date, depth = 0): QuotaWindow[] {
  if (!isObject(value) || depth > RATE_LIMITS_MAX_DEPTH) return [];
  let found: QuotaWindow[] = [];
  for (const [key, child] of Object.entries(value)) {
    const windows = key === "rate_limits" ? rateLimitWindows(child, now) : nestedWindows(child, now, depth + 1);
    if (windows.length) found = windows;
  }
  return found;
}

/** The plan's windows from the last valid `rate_limits` of the events. */
export function codexWindows(stdout: string, now = new Date()): QuotaWindow[] {
  let found: QuotaWindow[] = [];
  for (const event of codexEvents(stdout)) {
    const windows = nestedWindows(event, now);
    if (windows.length) found = windows;
  }
  return found;
}

/** What OpenAI answers when an API key has no credit left. */
export const CODEX_OUT_OF_CREDIT = /insufficient_quota|you exceeded your current quota/i;

/** Whether a failed call was refused for lack of credit: its stderr or its last error event says so. */
export function codexOutOfCredit(stdout: string, stderr: string): boolean {
  return CODEX_OUT_OF_CREDIT.test(stderr) || CODEX_OUT_OF_CREDIT.test(codexError(stdout) ?? "");
}

/** What Codex says when its session expired or was never started. */
export const CODEX_SIGNED_OUT = /not logged in|\b401 unauthorized\b|\btoken (?:has )?expired\b|\brefresh token\b/i;

/** Whether a failed call was refused for lack of a session: its stderr or its last error event says so. */
export function codexSignedOut(stdout: string, stderr: string): boolean {
  return CODEX_SIGNED_OUT.test(stderr) || CODEX_SIGNED_OUT.test(codexError(stdout) ?? "");
}

/**
 * What a run tells about the plan. Only plans report usage windows, so windows
 * without any word on the session still mean a subscription; a failed call with
 * a window used up counts as refused by the plan, and a failed call refused for
 * lack of credit, outside a known subscription, as an API key that ran out.
 */
export function codexQuota(session: QuotaReport["billing"] | undefined, windows: QuotaWindow[], ok: boolean, outOfCredit = false): QuotaReport | undefined {
  if (!ok && outOfCredit && session !== "subscription") return { billing: "api", windows: [], limited: true };
  const billing = session ?? (windows.length ? "subscription" : undefined);
  if (!billing) return undefined;
  if (billing === "api") return { billing, windows: [] };
  return { billing, windows, ...(!ok && windows.some((w) => w.status === "exhausted") && { limited: true }) };
}

/** How this call's session is billed: a key in its environment decides; otherwise `codex login status`, and any failure of it means no answer. */
async function codexSession(req: EngineRequest, cwd: string): Promise<QuotaReport["billing"] | undefined> {
  const env: Record<string, string | undefined> = { ...process.env, ...req.env };
  if (CODEX_API_KEYS.some((key) => env[key])) return "api";
  if (req.signal?.aborted) return undefined;
  try {
    const r = await runProcess({ bin: "codex", args: ["login", "status"] }, cwd, CODEX_LOGIN_TIMEOUT_MS, req.signal, req.env);
    return r.code === 0 ? codexLoginBilling(`${r.stdout}\n${r.stderr}`) : undefined;
  } catch {
    return undefined;
  }
}

/** The reasoning effort of every call: without the user's config, Codex would otherwise pick its own. */
export const CODEX_REASONING_EFFORT = "medium";
const CODEX_AUTH_STORES = new Set(["file", "keyring", "auto"]);

/** The top-level `cli_auth_credentials_store` of a Codex config.toml, only when it is file, keyring or auto. */
export function codexAuthStore(toml: string): string | undefined {
  for (const line of toml.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) return undefined;
    const match = /^\s*cli_auth_credentials_store\s*=\s*(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/.exec(line);
    if (match) {
      const value = match[1] ?? match[2] ?? "";
      return CODEX_AUTH_STORES.has(value) ? value : undefined;
    }
  }
  return undefined;
}

/** Where the sign-in is stored, read from `<CODEX_HOME>/config.toml`; any failure means no answer. */
async function codexAuthStoreOf(req: EngineRequest): Promise<string | undefined> {
  const home = req.env?.CODEX_HOME || process.env.CODEX_HOME || join(homedir(), ".codex");
  try {
    return codexAuthStore(await readFile(join(home, "config.toml"), "utf8"));
  } catch {
    return undefined;
  }
}

export function codexInvocation(req: EngineRequest, files: { lastMessage: string; schema?: string }, sandbox: "on" | "off" = "on", { authStore }: { authStore?: string } = {}): Invocation {
  return {
    bin: "codex",
    args: [
      "exec",
      "--json",
      "--skip-git-repo-check",
      "--ephemeral",
      // Neither the user's config.toml nor any execpolicy rules change a station; `--trust` is never passed.
      "--ignore-user-config",
      "--ignore-rules",
      ...(sandbox === "off" ? ["--sandbox", "danger-full-access", "-c", "approval_policy=\"never\""] : ["--sandbox", req.access === "write" ? "workspace-write" : "read-only"]),
      // None of the user's MCP servers (zero's own chat server included) reaches a factory agent.
      "-c", "mcp_servers={}",
      "-c", `model_reasoning_effort="${CODEX_REASONING_EFFORT}"`,
      // The only setting of the user's config that is forwarded: without it a keyring sign-in looks signed out.
      ...(authStore ? ["-c", `cli_auth_credentials_store="${authStore}"`] : []),
      "--output-last-message", files.lastMessage,
      ...(files.schema ? ["--output-schema", files.schema] : []),
      ...(req.model ? ["--model", req.model] : []),
      "-",
    ],
    stdin: fullPrompt(req),
  };
}

/** `codex --version` never holds a call for longer than this. */
const CODEX_VERSION_TIMEOUT_MS = 10_000;

/** The first X.Y.Z of `codex --version` (pre-release suffixes dropped), or undefined. */
export function codexVersion(output: string): string | undefined {
  return /\b(\d+)\.(\d+)\.(\d+)/.exec(output)?.slice(1, 4).map(Number).join(".");
}

/** Whether a version is CODEX_MIN_VERSION or newer, compared part by part as numbers. */
export function codexVersionOk(version: string): boolean {
  const have = version.split(".").map(Number);
  const need = CODEX_MIN_VERSION.split(".").map(Number);
  for (let i = 0; i < need.length; i++) {
    if ((have[i] ?? 0) !== need[i]) return (have[i] ?? 0) > need[i]!;
  }
  return true;
}

/** Undefined when the installed codex is new enough; otherwise the refusal, with the version found. */
async function codexOutdated(req: EngineRequest): Promise<EngineResult | undefined> {
  // A codex that cannot start throws here the same error `codex exec` would.
  const r = await runProcess({ bin: "codex", args: ["--version"] }, req.cwd, CODEX_VERSION_TIMEOUT_MS, req.signal, req.env);
  if (r.cancelled) return { ok: false, text: "codex cancelled" };
  const version = r.code === 0 ? codexVersion(r.stdout) : undefined;
  if (version && codexVersionOk(version)) return undefined;
  const found = version ?? "desconocida";
  return { ok: false, text: `codex ${found} is older than ${CODEX_MIN_VERSION}, the version zero needs: update it`, outdated: found };
}

/** An answer that is not JSON stays as text, for the runner's validation to judge. */
function withStructuredOutput(schema: Record<string, unknown>, result: EngineResult): EngineResult {
  let answer: unknown;
  try {
    answer = JSON.parse(result.text);
  } catch {
    return result;
  }
  return { ...result, output: withoutOptionalNulls(schema, answer) };
}

async function runCodex(req: EngineRequest, sandbox: "on" | "off"): Promise<EngineResult> {
  // Codex only takes OpenAI's strict schemas; one with no strict form fails before codex starts.
  let strict: Record<string, unknown> | undefined;
  try {
    strict = req.schema && toStrictSchema(req.schema);
  } catch (err) {
    return { ok: false, text: (err as Error).message };
  }
  const outdated = await codexOutdated(req);
  if (outdated) return outdated;
  const dir = await mkdtemp(join(tmpdir(), "zero-codex-"));
  try {
    const files = { lastMessage: join(dir, "last.txt"), schema: strict && join(dir, "schema.json") };
    if (files.schema) await writeFile(files.schema, JSON.stringify(strict));
    const result = await execute("codex", codexInvocation(req, files, sandbox, { authStore: await codexAuthStoreOf(req) }), req, {
      // The answer is the last message; stdout is only the fallback when that file cannot be read.
      output: async (r) => (await readFile(files.lastMessage, "utf8").catch(() => codexAnswer(r.stdout))).trim(),
      failure: (r) => (r.stderr.trim() ? r.stderr : (codexError(r.stdout) ?? r.stdout)),
      quota: async (r, ok) => codexQuota(await codexSession(req, dir), codexWindows(r.stdout), ok, !ok && codexOutOfCredit(r.stdout, r.stderr)),
      signedOut: (r) => codexSignedOut(r.stdout, r.stderr),
    });
    return req.schema && result.ok ? withStructuredOutput(req.schema, result) : result;
  } finally {
    // A leftover temporary folder never changes the call's result.
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** `codex exec`, on a ChatGPT sign-in or with CODEX_API_KEY or OPENAI_API_KEY. Sandboxing is enforced by Codex; schemas go in OpenAI's strict form. */
export const codexEngine: Engine = {
  name: "codex",
  nativeSchema: true,
  // API keys use api.openai.com; a ChatGPT sign-in uses chatgpt.com.
  hosts: ["api.openai.com", "chatgpt.com"],
  run: (req) => runCodex(req, "on"),
};

/** Codex without its own sandbox (`codex.sandbox: off`). Only the host starts it this way: the box resolves plain `codexEngine`. */
export const unsandboxedCodexEngine: Engine = { ...codexEngine, unsandboxed: true, run: (req) => runCodex(req, "off") };

// ── Google Antigravity ───────────────────────────────────────────────────────

/** Longest prompt passed as an argument: the Windows command line stops at about 32K characters. */
const AGY_MAX_ARG_PROMPT = 30_000;
const AGY_STDIN_INSTRUCTION = "Follow the instructions received on stdin.";

export function antigravityInvocation(req: EngineRequest): Invocation {
  const prompt = fullPrompt(req);
  const onStdin = prompt.length > AGY_MAX_ARG_PROMPT;
  return {
    bin: "agy",
    args: [
      "-p", onStdin ? AGY_STDIN_INSTRUCTION : prompt,
      "--output-format", "json",
      ...(req.access === "write" ? ["--dangerously-skip-permissions"] : []),
      ...(req.model ? ["--model", req.model] : []),
    ],
    stdin: onStdin ? prompt : undefined,
  };
}

/** Antigravity CLI `agy -p` (needs ANTIGRAVITY_API_KEY). Read-only access is enforced by zero's workspace guard. */
export const antigravityEngine: Engine = {
  name: "antigravity",
  nativeSchema: false,
  run: (req) => execute("antigravity", antigravityInvocation(req), req),
};

// ── OpenCode ─────────────────────────────────────────────────────────────────

const OPENCODE_STDIN_INSTRUCTION = AGY_STDIN_INSTRUCTION;
/** How deep an event is searched for `providerID` and `modelID`. */
const OPENCODE_MODEL_MAX_DEPTH = 16;

/** OpenCode's permissions for a call: nothing is allowed on read-only access, and the web stays with zero's own stations. */
export function opencodePermissions(access: EngineRequest["access"]): Record<string, string> {
  return access === "write" ? { edit: "allow", bash: "allow", webfetch: "deny" } : { edit: "deny", bash: "deny", webfetch: "deny" };
}

export function opencodeInvocation(req: EngineRequest): Invocation {
  const prompt = fullPrompt(req);
  const onStdin = prompt.length > AGY_MAX_ARG_PROMPT;
  return {
    bin: "opencode",
    args: ["run", "--format", "json", ...(req.model ? ["--model", req.model] : []), onStdin ? OPENCODE_STDIN_INSTRUCTION : prompt],
    stdin: onStdin ? prompt : undefined,
    // Inline configuration: no file of the workspace or the owner's is touched.
    env: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: opencodePermissions(req.access) }) },
  };
}

const partOf = (e: JsonObject): JsonObject | undefined => (isObject(e.part) ? e.part : undefined);

/** The text of the last step: earlier steps are the agent's work in progress. */
export function opencodeAnswer(stdout: string): string {
  const events = codexEvents(stdout);
  const lastStep = events.findLastIndex((e) => e.type === "step_start");
  return events
    .slice(lastStep + 1)
    .flatMap((e) => {
      const text = e.type === "text" ? partOf(e)?.text : undefined;
      return typeof text === "string" ? [text] : [];
    })
    .join("");
}

export function opencodeCost(stdout: string): number | undefined {
  const costs = codexEvents(stdout).flatMap((e) => {
    const cost = e.type === "step_finish" ? partOf(e)?.cost : undefined;
    return typeof cost === "number" && Number.isFinite(cost) ? [cost] : [];
  });
  return costs.length ? costs.reduce((a, b) => a + b, 0) : undefined;
}

function nestedModel(value: unknown, depth = 0): string | undefined {
  if (!isObject(value) || depth > OPENCODE_MODEL_MAX_DEPTH) return undefined;
  let found = typeof value.providerID === "string" && typeof value.modelID === "string" ? `${value.providerID}/${value.modelID}` : undefined;
  for (const child of Object.values(value)) found = nestedModel(child, depth + 1) ?? found;
  return found;
}

/** `<providerID>/<modelID>` from the last event that names both. */
export function opencodeModel(stdout: string): string | undefined {
  let found: string | undefined;
  for (const event of codexEvents(stdout)) found = nestedModel(event) ?? found;
  return found;
}

/** What the last `error` event says. */
export function opencodeError(stdout: string): string | undefined {
  const messages = codexEvents(stdout).flatMap((e) => {
    if (e.type !== "error") return [];
    const error = isObject(e.error) ? e.error : undefined;
    const data = error && isObject(error.data) ? error.data : undefined;
    const message = data?.message ?? error?.message ?? e.message;
    return typeof message === "string" && message.trim() ? [message] : [];
  });
  return messages.at(-1);
}

async function runOpencode(req: EngineRequest): Promise<EngineResult> {
  let stdout = "";
  const result = await execute("opencode", opencodeInvocation(req), req, {
    output: (r) => ((stdout = r.stdout), opencodeAnswer(r.stdout)),
    failure: (r) => ((stdout = r.stdout), r.stderr.trim() ? r.stderr : (opencodeError(r.stdout) ?? r.stdout)),
  });
  const costUsd = opencodeCost(stdout);
  const model = opencodeModel(stdout);
  return { ...result, ...(costUsd !== undefined && { costUsd }), ...(model && { model }) };
}

/** `opencode run`, on whatever provider OpenCode is signed in to. It reports no plan windows; read-only access is enforced by zero's workspace guard. */
export const opencodeEngine: Engine = {
  name: "opencode",
  nativeSchema: false,
  unsandboxed: true,
  run: runOpencode,
};

// ── Any other CLI, declared in zero.config.json ──────────────────────────────

export function customInvocation(def: CustomEngine, req: EngineRequest): Invocation {
  const prompt = fullPrompt(req);
  const fill = (args: string[]) =>
    args.map((a) => a.replaceAll("{prompt}", prompt).replaceAll("{model}", req.model ?? ""));
  const [bin, ...base] = fill(def.command);
  if (!bin) throw new Error("custom engine has an empty command");
  return {
    bin,
    args: [
      ...base,
      ...fill(req.access === "write" ? def.writeArgs : def.readArgs),
      ...(req.model ? fill(def.modelArgs) : []),
    ],
    stdin: def.command.some((a) => a.includes("{prompt}")) ? undefined : prompt,
  };
}

export function customEngine(name: string, def: CustomEngine): Engine {
  if (def.protocol === "acp") return acpEngine(name, def);
  return {
    name,
    nativeSchema: false,
    hosts: def.hosts,
    run: (req) => execute(name, customInvocation(def, req), req),
  };
}
