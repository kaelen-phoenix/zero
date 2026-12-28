import type { StagedSkills } from "../skills.js";

/** `web` is `read` plus searching the web; it never allows writing. */
export type Access = "read" | "write" | "web";

export interface EngineRequest {
  /** Role instructions (agents/<role>.md). Engines with a system prompt use it there; others prepend it. */
  instructions: string;
  prompt: string;
  cwd: string;
  /** read = the agent must not modify the workspace; write = it may edit files and run commands; web = read plus web search. */
  access: Access;
  /** JSON Schema the final answer must match, when the role needs structured output. */
  schema?: Record<string, unknown>;
  model?: string;
  maxTurns?: number;
  maxBudgetUsd?: number;
  timeoutMs: number;
  /** Aborted when the owner pulls the andon cord or the daemon shuts down. */
  signal?: AbortSignal;
  /** Skills zero staged for this run (a local plugin directory); only engines with `nativeSkills` read it. */
  skills?: StagedSkills;
  /** Credentials for this engine's process alone, on top of the factory's environment. */
  env?: Record<string, string>;
}

export interface EngineResult {
  ok: boolean;
  /** Final message of the agent, or an error description when `ok` is false. */
  text: string;
  /** Structured output when the engine enforces the schema natively. */
  output?: unknown;
  /** Estimated cost, when the engine reports it. */
  costUsd?: number;
  /** The model that answered according to the engine, when it reports one; it may differ from the requested model. */
  model?: string;
  /** Tokens the call used, when the engine reports them. */
  tokens?: { input: number; output: number };
  /** The engine's own session id, when it reports one (for transcript and cost lookups). */
  sessionId?: string;
  /** How the engine's account is billed and how much of its plan is used, when it reports it. */
  quota?: QuotaReport;
  /** True when the engine stopped the call because it reached the request's `maxBudgetUsd`. */
  budgetLimited?: boolean;
  /** True when the engine stopped the call because it reached the request's `timeoutMs`. */
  timedOut?: boolean;
  /** True when the engine refused the call because its session expired or it is not signed in. */
  signedOut?: boolean;
  /** The version found when the engine is older than the one zero needs (or "desconocida" when it cannot be read); the call never started. */
  outdated?: string;
  /** Tools the engine refused to run in this call (permission denials), each with its input redacted and trimmed; absent when there were none. */
  denied?: { tool: string; input: string }[];
  /** When the engine summarized the conversation during the call: how many times, tokens before the last one and what triggered it. Absent when it never did. */
  compactions?: { count: number; preTokens: number; trigger: string };
}

/**
 * A usage window of a subscription plan (for example five hours or a week).
 * `utilization` is the used fraction, 0 to 1.
 */
export interface QuotaWindow {
  name: string;
  /** Spanish label for the owner ("5 horas", "semana"). */
  label: string;
  utilization?: number;
  status: "ok" | "warning" | "exhausted";
  /** ISO time when the window renews. */
  resetsAt?: string;
}

/**
 * `subscription`: a flat-rate plan whose real limit is its usage windows, so
 * reported costs are only estimates. `api`: pay per use, costs are real.
 */
export interface QuotaReport {
  billing: "subscription" | "api";
  windows: QuotaWindow[];
  /** True when the plan refused this call because a window is used up. */
  limited?: boolean;
  /** ISO time when the stored claude.ai session expires, when the engine says. */
  credentialExpiresAt?: string;
}

/** A coding agent zero can drive headlessly: Claude Code, Codex, Antigravity, or any CLI. */
export interface Engine {
  name: string;
  /** True when the engine enforces `schema` itself; otherwise zero asks for JSON in the prompt and parses it. */
  nativeSchema: boolean;
  /** True when the engine loads `skills` itself; otherwise zero appends each SKILL.md to the instructions. */
  nativeSkills?: boolean;
  /** Sites the engine must reach to talk to its model; allowed by the egress gate in every mode. */
  hosts?: string[];
  /** True when the engine runs without any sandbox of its own: outside the box, zero itself must keep read-only calls read-only. */
  unsandboxed?: boolean;
  run(req: EngineRequest): Promise<EngineResult>;
}
