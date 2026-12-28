import { query, type Options, type SDKRateLimitInfo, type SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { redact } from "../secrets.js";
import type { Access, Engine, EngineRequest, EngineResult, QuotaReport, QuotaWindow } from "./types.js";

/**
 * Tools auto-approved per access level. `allowedTools` only approves: it does
 * not restrict, so a tool left out is not necessarily denied. `dontAsk` keeps a
 * run from blocking waiting for a human; DENIED_TOOLS is what takes tools away.
 */
const READ_TOOLS = ["Read", "Glob", "Grep", "Bash(git diff:*)", "Bash(git log:*)", "Bash(git show:*)", "Bash(ls:*)"];
const TOOLS: Record<Access, string[]> = {
  read: READ_TOOLS,
  // WebSearch runs on the provider's side; WebFetch is denied so nothing leaves this machine unrecorded.
  web: [...READ_TOOLS, "WebSearch"],
  write: ["Read", "Glob", "Grep", "Edit", "Write", "Bash"],
};

/**
 * Tools removed from a read-only session's context (`disallowedTools`): delegated
 * work a subagent could write with and zero's single span would not see, the web
 * fetch, and remote or scheduled work. A deny list and not the closed `tools`
 * option, because without a model we cannot confirm how `tools` would affect
 * `StructuredOutput` and `Skill`, and a mistake there would break every station.
 */
const READ_DENIED = ["Agent", "Workflow", "WebFetch", "RemoteTrigger", "CronCreate", "ScheduleWakeup", "SendMessage", "PushNotification"];
const DENIED_TOOLS: Record<Access, string[] | undefined> = {
  read: READ_DENIED,
  web: READ_DENIED,
  write: undefined,
};

/** Tokens of conversation before Claude Code summarizes it: an integer without suffix, which the engine caps at the model's limit. */
const AUTO_COMPACT_WINDOW = "1000000";

/**
 * The Agent SDK options for one run. Only the assigned skills are enabled
 * (none when there are none), loaded from zero's staged copy; skills never
 * change the tools of the access level.
 */
export function claudeOptions(req: EngineRequest, abort: AbortController): Options {
  return {
    cwd: req.cwd,
    model: req.model,
    maxTurns: req.maxTurns,
    maxBudgetUsd: req.maxBudgetUsd,
    abortController: abort,
    systemPrompt: { type: "preset", preset: "claude_code", append: req.instructions },
    // Load the target repo's CLAUDE.md/AGENTS.md and project settings, never the runner's user settings.
    settingSources: ["project"],
    // Never run hooks (a build may have written them into the repo) nor load the host's memory or claude.ai connectors.
    // Nor run a skill's !`command` lines, which reach the shell before the model and outside allowedTools, permissions and hooks.
    // Nor sign commits or pull requests as Claude: the factory's work is attributed to no AI (src/attribution.ts).
    settings: {
      disableAllHooks: true,
      autoMemoryEnabled: false,
      disableSkillShellExecution: true,
      attribution: { commit: "", pr: "", sessionUrl: false },
    },
    strictMcpConfig: true,
    // Remote feature flags stay off too, so behaviour depends only on the installed version: CLAUDE_CODE_DISABLE_FEATURE_FLAGS
    // since Claude Code 2.1.319, DISABLE_GROWTHBOOK before it. The fixed values go last so nothing turns them back on.
    env: {
      ...process.env,
      ...req.env,
      CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
      ENABLE_CLAUDEAI_MCP_SERVERS: "false",
      CLAUDE_CODE_DISABLE_FEATURE_FLAGS: "1",
      DISABLE_GROWTHBOOK: "1",
      // Claude Code 2.1.334 lowered the default auto-compaction window from 1M to 400K tokens, and the repository's
      // `autoCompactWindow` setting could change it too: the window is pinned so a long run is not summarized midway.
      CLAUDE_CODE_AUTO_COMPACT_WINDOW: AUTO_COMPACT_WINDOW,
    },
    allowedTools: TOOLS[req.access],
    ...(DENIED_TOOLS[req.access] && { disallowedTools: DENIED_TOOLS[req.access] }),
    permissionMode: "dontAsk",
    skills: req.skills?.skills.map((s) => s.id) ?? [],
    ...(req.skills?.skills.length && { plugins: [{ type: "local" as const, path: req.skills.dir }] }),
    ...(req.schema && { outputFormat: { type: "json_schema", schema: req.schema } }),
  };
}

const WINDOW_LABELS: Record<string, string> = {
  five_hour: "5 horas",
  seven_day: "semana",
  seven_day_opus: "semana (Opus)",
  seven_day_sonnet: "semana (Sonnet)",
};

/** Auth sources that are a claude.ai subscription login rather than a pay-per-use key. */
const SUBSCRIPTION_SOURCES = new Set(["none", "oauth"]);

type RawWindow = { utilization?: number | null; resetsAt?: number; status?: SDKRateLimitInfo["status"] };

const windowStatus = (status: SDKRateLimitInfo["status"] | undefined, utilization: number | undefined): QuotaWindow["status"] =>
  status === "rejected" || (utilization ?? 0) >= 1 ? "exhausted" : status === "allowed_warning" ? "warning" : "ok";

/**
 * What a run tells about the plan. The SDK reports plan limits only for
 * claude.ai subscriptions; its `unifiedWindows` (not in the typings yet) holds
 * every window with the used fraction, otherwise only the binding window is known.
 */
export function claudeQuota(apiKeySource: string | undefined, info: SDKRateLimitInfo | undefined): QuotaReport | undefined {
  if (!info && apiKeySource === undefined) return undefined;
  const billing = info || SUBSCRIPTION_SOURCES.has(apiKeySource ?? "") ? "subscription" : "api";
  if (!info) return { billing, windows: [] };
  const unified = (info as { unifiedWindows?: Record<string, RawWindow> }).unifiedWindows;
  const raw: Record<string, RawWindow> = unified ?? (info.rateLimitType ? { [info.rateLimitType]: { utilization: info.utilization, resetsAt: info.resetsAt, status: info.status } } : {});
  const windows = Object.entries(raw).map(([name, w]): QuotaWindow => {
    // `unifiedWindows` reports fractions; other plan endpoints report percentages.
    const utilization = typeof w.utilization === "number" ? (w.utilization > 1 ? w.utilization / 100 : w.utilization) : undefined;
    return {
      name,
      label: WINDOW_LABELS[name] ?? name,
      utilization,
      status: windowStatus(w.status, utilization),
      ...(w.resetsAt && { resetsAt: new Date(w.resetsAt * 1000).toISOString() }),
    };
  });
  return { billing, windows, ...(info.status === "rejected" && { limited: true }) };
}

/** Claude Code through the Agent SDK (bundles its own runtime): a claude.ai login or ANTHROPIC_API_KEY. */
export const claudeEngine: Engine = {
  name: "claude",
  nativeSchema: true,
  nativeSkills: true,
  hosts: ["api.anthropic.com"],
  async run(req) {
    const abort = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, req.timeoutMs);
    const cancel = () => abort.abort();
    req.signal?.addEventListener("abort", cancel, { once: true });
    const options = claudeOptions(req, abort);
    // One controller stops the SDK for both reasons, so which one it was is kept apart.
    const cut = (): EngineResult | undefined => {
      if (req.signal?.aborted) return { ok: false, text: "cancelled" };
      if (timedOut) return { ok: false, text: `timed out after ${req.timeoutMs / 60_000} min`, timedOut: true };
      return undefined;
    };

    let result: SDKResultMessage | undefined;
    let apiKeySource: string | undefined;
    let rateLimit: SDKRateLimitInfo | undefined;
    let compactions: EngineResult["compactions"];
    const withCompactions = (r: EngineResult): EngineResult => (compactions ? { ...r, compactions } : r);
    try {
      for await (const message of query({ prompt: req.prompt, options })) {
        if (message.type === "result") result = message;
        else if (message.type === "system" && message.subtype === "init") apiKeySource = message.apiKeySource;
        else if (message.type === "system" && message.subtype === "compact_boundary") {
          compactions = { count: (compactions?.count ?? 0) + 1, preTokens: message.compact_metadata.pre_tokens, trigger: message.compact_metadata.trigger };
        } else if (message.type === "rate_limit_event") rateLimit = message.rate_limit_info;
      }
    } catch (err) {
      return withCompactions(cut() ?? claudeThrown(err));
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener("abort", cancel);
    }

    const quota = claudeQuota(apiKeySource, rateLimit);
    if (!result) return withCompactions({ ...(cut() ?? { ok: false, text: "ended without a result message" }), ...(quota && { quota }) });
    const answer = claudeResult(result, quota);
    // A cut call may still end with an error message of its own: the cut is what explains it.
    return withCompactions(answer.ok ? answer : { ...answer, ...cut() });
  },
};

const BUDGET_TEXT = "Reached maximum budget";
/** How much of a denied tool's input is kept. */
const DENIED_INPUT_CHARS = 200;
const CREDIT_TEXT = "Credit balance is too low";
/** An API key out of credit: the engine waits instead of failing the work. */
const NO_CREDIT: QuotaReport = { billing: "api", windows: [], limited: true };

/**
 * The plan refused the call and says so only in its text (`You've hit your session limit · resets 5am`): it
 * comes without a rejected rate-limit event when the plan was used up outside the factory (the person in
 * charge's own sessions), so nothing else tells zero. Read only from failed calls, never from an answer.
 */
const PLAN_LIMIT = /\bhit your (?:[\w-]+ )?limit\b|\busage limit reached\b/i;

/** The quota of a failed call whose text says the plan or the credit ran out; otherwise the one it came with. */
export function refusedQuota(text: string, quota?: QuotaReport): QuotaReport | undefined {
  if (text.includes(CREDIT_TEXT)) return NO_CREDIT;
  if (PLAN_LIMIT.test(text)) return { billing: "subscription", windows: quota?.windows ?? [], limited: true };
  return quota;
}

/**
 * The session of Claude Code expired or was never started (`Failed to authenticate: OAuth session expired and
 * could not be refreshed`, `invalid_grant`, `API Error: 401`, `401 Unauthorized`): the engine waits for the person in
 * charge to sign in again instead of failing the work. A bare 401 is not enough. Read only from failed calls, never
 * from an answer.
 */
const SIGNED_OUT = /failed to authenticate|oauth session expired|oauth token has expired|could not be refreshed|\binvalid_grant\b|api error: 401\b|\b401 unauthorized\b/i;

/** True when a failed call's text says the session expired. */
export function signedOutText(text: string): boolean {
  return SIGNED_OUT.test(text);
}

/** What a thrown SDK error (neither cancelled nor timed out) means for zero. */
export function claudeThrown(err: unknown): EngineResult {
  const text = err instanceof Error ? err.message : String(err);
  const quota = refusedQuota(text);
  return { ok: false, text, ...(quota && { quota }), ...(signedOutText(text) && { signedOut: true }) };
}

/** The model that cost the most in a result's `modelUsage` (the first one on a tie); undefined when there is none. */
function answeringModel(usage: SDKResultMessage["modelUsage"] | undefined): string | undefined {
  let top: { model: string; cost: number } | undefined;
  for (const [model, { costUSD }] of Object.entries(usage ?? {})) {
    if (!top || costUSD > top.cost) top = { model, cost: costUSD };
  }
  return top?.model;
}

/** The tools the SDK refused to run, inputs redacted and trimmed; undefined when it reports none. */
function deniedTools(result: SDKResultMessage): EngineResult["denied"] {
  const denials = (result as { permission_denials?: unknown }).permission_denials;
  if (!Array.isArray(denials) || !denials.length) return undefined;
  return denials.map((d: { tool_name?: unknown; tool_input?: unknown }) => ({
    tool: String(d?.tool_name ?? ""),
    input: redact(JSON.stringify(d?.tool_input ?? {})).slice(0, DENIED_INPUT_CHARS),
  }));
}

/** The expiry of the stored claude.ai session a result reports (`credential_expires_at`), as an ISO string; undefined when absent or not a date. */
function credentialExpiry(result: SDKResultMessage): string | undefined {
  const raw = (result as { credential_expires_at?: unknown }).credential_expires_at;
  if (typeof raw !== "string" && typeof raw !== "number") return undefined;
  // A number is epoch seconds or milliseconds.
  const at = new Date(typeof raw === "number" && raw < 1e11 ? raw * 1000 : raw);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
}

/** The quota with the session expiry the result reports; with no rate-limit data it is a subscription reading with no windows. */
function withExpiry(quota: QuotaReport | undefined, result: SDKResultMessage): QuotaReport | undefined {
  const credentialExpiresAt = credentialExpiry(result);
  if (!credentialExpiresAt) return quota;
  return { ...(quota ?? { billing: "subscription", windows: [] }), credentialExpiresAt };
}

/** What an SDK result message means for zero; a call stopped at `maxBudgetUsd` is marked `budgetLimited`. */
export function claudeResult(result: SDKResultMessage, quota?: QuotaReport): EngineResult {
  const sessionId = result.session_id;
  const model = answeringModel(result.modelUsage);
  const usage = result.usage as { input_tokens?: unknown; output_tokens?: unknown } | undefined;
  const tokens = typeof usage?.input_tokens === "number" && typeof usage.output_tokens === "number" ? { input: usage.input_tokens, output: usage.output_tokens } : undefined;
  const denied = deniedTools(result);
  if (result.subtype !== "success") {
    const errors = "errors" in result && Array.isArray(result.errors) ? result.errors : [];
    const budgetLimited = result.subtype === "error_max_budget_usd" || errors.some((e) => String(e).includes(BUDGET_TEXT));
    const errorText = errors.map(String).join("\n");
    quota = withExpiry(refusedQuota(errorText, quota), result);
    const signedOut = signedOutText(errorText);
    return { ok: false, text: result.subtype, costUsd: result.total_cost_usd, sessionId, ...(model && { model }), ...(tokens && { tokens }), ...(quota && { quota }), ...(budgetLimited && { budgetLimited: true }), ...(signedOut && { signedOut: true }), ...(denied && { denied }) };
  }
  const budgetLimited = result.is_error && typeof result.result === "string" && result.result.includes(BUDGET_TEXT);
  if (result.is_error && typeof result.result === "string") quota = refusedQuota(result.result, quota);
  quota = withExpiry(quota, result);
  const signedOut = result.is_error && typeof result.result === "string" && signedOutText(result.result);
  return { ok: !result.is_error, text: result.result, output: result.structured_output, costUsd: result.total_cost_usd, sessionId, ...(model && { model }), ...(tokens && { tokens }), ...(quota && { quota }), ...(budgetLimited && { budgetLimited: true }), ...(signedOut && { signedOut: true }), ...(denied && { denied }) };
}
