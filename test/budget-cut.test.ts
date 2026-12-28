import type { SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createAgentRunner, quotaAttrs, type EngineExecute } from "../src/agent.js";
import { answer, requestWork, type FactoryContext } from "../src/app.js";
import { budgetState } from "../src/budget.js";
import { claudeResult, claudeThrown } from "../src/engines/claude.js";
import { signInHint, type EngineResult, type QuotaReport } from "../src/engines/index.js";
import { runJob, type RunnerDeps } from "../src/line/runner.js";
import { log } from "../src/log.js";
import type { Store } from "../src/state/store.js";
import { AGENT_SPAN } from "../src/telemetry/metrics.js";
import { Tracer } from "../src/telemetry/tracer.js";
import { cleanup, fakeAgents, gitIn, gitRepo, simulatedBox, tempDir, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const passes = `node -e "process.exit(0)"`;
const cut = { ok: false, text: "Reached maximum budget", budgetLimited: true };
const write = (req: { cwd: string }) => writeTree(req.cwd, { "src/health.ts": "export const status = 'ok';\n" });
const deps = (ctx: FactoryContext, runner: RunnerDeps["runAgent"]): RunnerDeps => ({ ...ctx, runAgent: runner });
const builds = (calls: { station: string; prompt: string; maxBudgetUsd?: number }[]) => calls.filter((c) => c.station === "build");

function factory(over: Record<string, unknown> = {}, now?: () => Date) {
  const repo = gitRepo();
  const ctx = testFactory({ level: "L2", isolation: "worktree", limits: { usdPerJob: 1 }, lines: [{ name: "demo", repo, verify: [passes] }], ...over }, now);
  return { ctx, repo };
}

const sdkResult = (over: Record<string, unknown>) => ({ type: "result", session_id: "s1", total_cost_usd: 0.42, ...over }) as unknown as SDKResultMessage;

describe("Claude result mapping", () => {
  const noCredit = { billing: "api", windows: [], limited: true };
  const plan: QuotaReport = { billing: "subscription", windows: [] };

  it("marks an API key out of credit as a refused call, whatever quota came in", () => {
    expect(claudeResult(sdkResult({ subtype: "success", is_error: true, result: "Credit balance is too low" }), plan)).toMatchObject({ ok: false, quota: noCredit });
    expect(claudeResult(sdkResult({ subtype: "error_during_execution", errors: ["Credit balance is too low · Add funds"] }))).toMatchObject({ ok: false, quota: noCredit });
    expect(claudeResult(sdkResult({ subtype: "success", is_error: true, result: "something else broke" })).quota?.limited).not.toBe(true);
  });

  it("marks a thrown out-of-credit error the same way", () => {
    const thrown = claudeThrown(new Error("Credit balance is too low"));
    expect(thrown).toMatchObject({ ok: false, text: expect.stringContaining("Credit balance is too low"), quota: noCredit });
    const other = claudeThrown(new Error("socket hang up"));
    expect(other).toMatchObject({ ok: false, text: "socket hang up" });
    expect(other.quota?.limited).not.toBe(true);
  });

  it("marks a call the plan refused in its text alone, so the job waits instead of failing", () => {
    const refused = { billing: "subscription", limited: true };
    const thrown = claudeThrown(new Error("Claude Code returned an error result: You've hit your session limit · resets 5am (America/Argentina/Buenos_Aires)"));
    expect(thrown).toMatchObject({ ok: false, quota: { ...refused, windows: [] } });
    expect(claudeThrown(new Error("You've hit your limit · resets 3pm")).quota).toMatchObject(refused);
    expect(claudeThrown(new Error("You've hit your 5-hour limit · resets 5am")).quota).toMatchObject(refused);
    expect(claudeThrown(new Error("Claude AI usage limit reached|1794300000")).quota).toMatchObject(refused);
    const windows = [{ name: "five_hour", label: "5 horas", utilization: 0.12, status: "ok" as const }];
    expect(claudeResult(sdkResult({ subtype: "success", is_error: true, result: "You've hit your session limit · resets 5am" }), { billing: "subscription", windows })).toMatchObject({ ok: false, quota: { ...refused, windows } });
    expect(claudeResult(sdkResult({ subtype: "error_during_execution", errors: ["You've hit your weekly limit · resets sat"] })).quota).toMatchObject(refused);
    // Only failed calls are read: an answer that says the same words is an answer.
    expect(claudeResult(sdkResult({ subtype: "success", is_error: false, result: "You've hit your session limit" }), plan).quota?.limited).not.toBe(true);
    expect(claudeThrown(new Error("the request hit a limit of 5 retries")).quota?.limited).not.toBe(true);
  });

  it("marks an expired session in a failed call, never in an answer", () => {
    const thrown = claudeThrown(new Error("Failed to authenticate: OAuth session expired and could not be refreshed"));
    expect(thrown).toMatchObject({ ok: false, signedOut: true });
    expect(thrown.quota?.limited).not.toBe(true);
    expect(claudeResult(sdkResult({ subtype: "success", is_error: true, result: "Failed to authenticate. API Error: 401" }))).toMatchObject({ ok: false, signedOut: true });
    expect(claudeResult(sdkResult({ subtype: "error_during_execution", errors: ["OAuth session expired"] }))).toMatchObject({ ok: false, signedOut: true });
    expect(claudeThrown(new Error("OAuth token has expired")).signedOut).toBe(true);
    const answer = claudeResult(sdkResult({ subtype: "success", is_error: false, result: "the log said Failed to authenticate: OAuth session expired" }));
    expect(answer.ok).toBe(true);
    expect(answer.signedOut).not.toBe(true);
    expect(claudeThrown(new Error("socket hang up")).signedOut).not.toBe(true);
  });

  it("marks the other forms of a refused session, but not a bare 401", () => {
    expect(claudeThrown(new Error("Your session could not be refreshed"))).toMatchObject({ ok: false, signedOut: true });
    expect(claudeResult(sdkResult({ subtype: "error_during_execution", errors: ["invalid_grant: refresh token revoked"] }))).toMatchObject({ ok: false, signedOut: true });
    expect(claudeResult(sdkResult({ subtype: "success", is_error: true, result: 'API Error: 401 {"type":"authentication_error"}' }))).toMatchObject({ ok: false, signedOut: true });
    expect(claudeThrown(new Error("401 Unauthorized"))).toMatchObject({ ok: false, signedOut: true });
    expect(claudeThrown(new Error("wrote 401 lines then socket hang up")).signedOut).not.toBe(true);
    const answer = claudeResult(sdkResult({ subtype: "success", is_error: false, result: "the log said invalid_grant and API Error: 401" }));
    expect(answer.ok).toBe(true);
    expect(answer.signedOut).not.toBe(true);
  });

  it("says how to sign in again to the engines it knows", () => {
    expect(signInHint("claude")).toContain("`claude`");
    expect(signInHint("claude")).toContain("/login");
    expect(signInHint("codex")).toContain("codex login");
    expect(signInHint("opencode")).toBeUndefined();
    expect(signInHint("my-custom")).toBeUndefined();
    expect(signInHint("toString")).toBeUndefined();
  });

  it("marks a call stopped by its dollar cap", () => {
    expect(claudeResult(sdkResult({ subtype: "error_max_budget_usd", errors: [] }))).toMatchObject({ ok: false, budgetLimited: true, costUsd: 0.42 });
  });

  it("recognizes the budget text in the errors or the result", () => {
    expect(claudeResult(sdkResult({ subtype: "error_during_execution", errors: ["Reached maximum budget ($0.01)"] })).budgetLimited).toBe(true);
    expect(claudeResult(sdkResult({ subtype: "success", is_error: true, result: "Reached maximum budget ($0.01)" }))).toMatchObject({ ok: false, budgetLimited: true });
  });

  it("does not mark other errors or a success", () => {
    expect(claudeResult(sdkResult({ subtype: "error_max_turns", errors: [] })).budgetLimited).not.toBe(true);
    const ok = claudeResult(sdkResult({ subtype: "success", is_error: false, result: "done", structured_output: { a: 1 } }));
    expect(ok).toMatchObject({ ok: true, text: "done", output: { a: 1 }, costUsd: 0.42, sessionId: "s1" });
    expect(ok.budgetLimited).not.toBe(true);
  });

  it("reports the only model of a success or an error", () => {
    const success = claudeResult(sdkResult({ subtype: "success", is_error: false, result: "done", modelUsage: { "claude-opus-5-5": { costUSD: 0.4 } } }));
    expect(success).toMatchObject({ ok: true, model: "claude-opus-5-5" });
    const error = claudeResult(sdkResult({ subtype: "error_max_turns", errors: [], modelUsage: { "claude-sonnet-5-5": { costUSD: 0.1 } } }));
    expect(error).toMatchObject({ ok: false, model: "claude-sonnet-5-5" });
  });

  it("reports the model that cost the most, the first one on a tie", () => {
    const modelUsage = { "claude-haiku-5-5": { costUSD: 0.01 }, "claude-opus-5-5": { costUSD: 0.9 }, "claude-sonnet-5-5": { costUSD: 0.2 } };
    expect(claudeResult(sdkResult({ subtype: "success", is_error: false, result: "done", modelUsage })).model).toBe("claude-opus-5-5");
    const tie = { "claude-sonnet-5-5": { costUSD: 0.2 }, "claude-opus-5-5": { costUSD: 0.2 } };
    expect(claudeResult(sdkResult({ subtype: "success", is_error: false, result: "done", modelUsage: tie })).model).toBe("claude-sonnet-5-5");
  });

  it("reports no model without modelUsage or with an empty one", () => {
    const missing = claudeResult(sdkResult({ subtype: "success", is_error: false, result: "done" }));
    expect(missing.ok).toBe(true);
    expect(missing.model).toBeUndefined();
    const empty = claudeResult(sdkResult({ subtype: "success", is_error: false, result: "done", modelUsage: {} }));
    expect(empty.ok).toBe(true);
    expect(empty.model).toBeUndefined();
  });

  it("keeps the tokens the result reports", () => {
    const usage = { input_tokens: 120, output_tokens: 30 };
    expect(claudeResult(sdkResult({ subtype: "success", is_error: false, result: "done", usage })).tokens).toEqual({ input: 120, output: 30 });
    expect(claudeResult(sdkResult({ subtype: "error_max_turns", errors: [], usage })).tokens).toEqual({ input: 120, output: 30 });
    expect(claudeResult(sdkResult({ subtype: "success", is_error: false, result: "done" }))).not.toHaveProperty("tokens");
  });
});

describe("agent runner", () => {
  it("passes the budget mark on", async () => {
    const ctx = testFactory({ engine: "claude", lines: [] });
    const execute: EngineExecute = async () => cut;
    const run = await createAgentRunner(ctx.config, { execute })({ station: "build", prompt: "p", cwd: tempDir(), trace: { tracer: ctx.tracer, jobId: "j1" } });
    expect(run).toMatchObject({ ok: false, budgetLimited: true });
    expect(ctx.store.spansForJob("j1").find((s) => s.name === AGENT_SPAN)!.attrs).toMatchObject({ "zero.budget.limited": true });
  });

  it("passes the signed-out mark on to the run and its span, and nothing otherwise", async () => {
    const run = async (result: EngineResult) => {
      const ctx = testFactory({ engine: "claude", lines: [] });
      const r = await createAgentRunner(ctx.config, { execute: async () => result })({ station: "build", prompt: "p", cwd: tempDir(), trace: { tracer: ctx.tracer, jobId: "j1" } });
      return { run: r, attrs: ctx.store.spansForJob("j1").find((s) => s.name === AGENT_SPAN)!.attrs };
    };
    const out = await run({ ok: false, text: "Failed to authenticate", signedOut: true });
    expect(out.run.signedOut).toBe(true);
    expect(out.attrs).toMatchObject({ "zero.engine.signed_out": true });
    const fine = await run({ ok: true, text: "done" });
    expect(fine.run).not.toHaveProperty("signedOut");
    expect(fine.attrs).not.toHaveProperty("zero.engine.signed_out");
  });

  it("records compactions on the agent span only when the engine reports them", async () => {
    const attrs = async (result: EngineResult) => {
      const ctx = testFactory({ engine: "claude", lines: [] });
      await createAgentRunner(ctx.config, { execute: async () => result })({ station: "build", prompt: "p", cwd: tempDir(), trace: { tracer: ctx.tracer, jobId: "j1" } });
      return ctx.store.spansForJob("j1").find((s) => s.name === AGENT_SPAN)!.attrs;
    };
    expect(await attrs({ ok: true, text: "done", compactions: { count: 1, preTokens: 400_000, trigger: "auto" } })).toMatchObject({ "zero.compactions": 1, "zero.compaction.pre_tokens": 400_000 });
    const none = await attrs({ ok: true, text: "done" });
    expect(none).not.toHaveProperty("zero.compactions");
    expect(none).not.toHaveProperty("zero.compaction.pre_tokens");
  });

  it("records the tokens on the agent span only when the engine reports them", async () => {
    const span = async (result: EngineResult) => {
      const ctx = testFactory({ engine: "claude", lines: [] });
      await createAgentRunner(ctx.config, { execute: async () => result })({ station: "build", prompt: "p", cwd: tempDir(), trace: { tracer: ctx.tracer, jobId: "j1" } });
      return ctx.store.spansForJob("j1").find((s) => s.name === AGENT_SPAN)!.attrs;
    };
    expect(await span({ ok: true, text: "ok", tokens: { input: 10, output: 5 } })).toMatchObject({ "gen_ai.usage.input_tokens": 10, "gen_ai.usage.output_tokens": 5 });
    const without = await span({ ok: true, text: "ok" });
    expect(Object.keys(without).filter((k) => k.startsWith("gen_ai.usage."))).toEqual([]);
  });
});

describe("the model that answered", () => {
  afterEach(() => vi.restoreAllMocks());

  /** One review call: the model the station asks for and what the engine answers. */
  async function answered(requested: string | undefined, result: EngineResult, opts: { schema?: z.ZodType; traced?: boolean } = {}) {
    const ctx = testFactory({ engine: "claude", lines: [], ...(requested && { stations: { review: { model: requested } } }) });
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    const execute: EngineExecute = async () => result;
    const run = await createAgentRunner(ctx.config, { execute })({
      station: "review",
      prompt: "p",
      cwd: tempDir(),
      ...(opts.schema && { schema: opts.schema }),
      ...(opts.traced !== false && { trace: { tracer: ctx.tracer, jobId: "j1" } }),
    });
    const notices = info.mock.calls.filter(([, fields]) => fields && "responded" in fields);
    return { run, notices, span: ctx.store.spansForJob("j1").find((s) => s.name === AGENT_SPAN) };
  }

  it("records it next to the requested model and logs the difference", async () => {
    const { span, notices } = await answered("claude-sonnet-5-5", { ok: true, text: "ok", model: "claude-opus-5-5" });
    expect(span!.attrs).toMatchObject({ "gen_ai.request.model": "claude-sonnet-5-5", "gen_ai.response.model": "claude-opus-5-5" });
    expect(notices).toHaveLength(1);
    expect(notices[0]![1]).toMatchObject({ requested: "claude-sonnet-5-5", responded: "claude-opus-5-5" });
  });

  it("leaves the attribute and the notice out when the engine does not report it", async () => {
    const { span, notices } = await answered("claude-sonnet-5-5", { ok: true, text: "ok" });
    expect(span!.status).toBe("ok");
    expect(span!.attrs).not.toHaveProperty("gen_ai.response.model");
    expect(notices).toEqual([]);
  });

  it("records it on a failed call", async () => {
    const { span } = await answered("claude-sonnet-5-5", { ok: false, text: "error_max_turns", model: "claude-opus-5-5" });
    expect(span!.status).toBe("error");
    expect(span!.attrs).toMatchObject({ "gen_ai.response.model": "claude-opus-5-5" });
  });

  it("records it when the answer fails the schema", async () => {
    const { run, span } = await answered(undefined, { ok: true, text: "ok", output: { a: "no" }, model: "claude-opus-5-5" }, { schema: z.object({ a: z.number() }) });
    expect(run.ok).toBe(false);
    expect(span!.status).toBe("error");
    expect(span!.attrs).toMatchObject({ "gen_ai.response.model": "claude-opus-5-5" });
  });

  it("logs nothing when both models match", async () => {
    const { span, notices } = await answered("claude-opus-5-5", { ok: true, text: "ok", model: "claude-opus-5-5" });
    expect(span!.attrs).toMatchObject({ "gen_ai.response.model": "claude-opus-5-5" });
    expect(notices).toEqual([]);
  });

  it("logs nothing when no model was requested, and still records it", async () => {
    const { span, notices } = await answered(undefined, { ok: true, text: "ok", model: "claude-opus-5-5" });
    expect(span!.attrs).toMatchObject({ "gen_ai.response.model": "claude-opus-5-5" });
    expect(notices).toEqual([]);
  });

  it("logs the difference without a trace", async () => {
    const { span, notices } = await answered("claude-sonnet-5-5", { ok: true, text: "ok", model: "claude-opus-5-5" }, { traced: false });
    expect(span).toBeUndefined();
    expect(notices).toHaveLength(1);
  });
});

describe("a build cut short by the job budget", () => {
  it("asks the owner at L2 without counting the attempt", async () => {
    const { ctx } = factory();
    const agents = fakeAgents({ build: (req) => (writeTree(req.cwd, { "half.ts": "half\n" }), cut) });
    const { job } = requestWork(ctx, { text: "health" });
    const waiting = await runJob(job.id, deps(ctx, agents.runner));
    expect(waiting).toMatchObject({ status: "waiting", checkpoint: "spec", attempt: 0, question: { kind: "budget-exceeded", data: { extraUsd: 1 } } });
    expect(waiting.feedback ?? "").not.toContain("más chicos");
    expect(agents.count.build).toBe(1);
  });

  it("fails by budget at L3 without burning the attempts", async () => {
    const { ctx } = factory({ level: "L3", isolation: "container" });
    const agents = fakeAgents({ build: () => cut });
    const { job } = requestWork(ctx, { text: "health" });
    const failed = await runJob(job.id, { ...deps(ctx, agents.runner), box: simulatedBox(agents.runner).box });
    expect(failed).toMatchObject({ status: "failed", reason: expect.stringMatching(/presupuesto/) });
    expect(failed.reason).not.toContain("Se agotaron los 3 intentos");
    expect(agents.count.build).toBe(1);
  });

  it("resumes from the spec once the owner approves more budget", async () => {
    const { ctx, repo } = factory();
    const agents = fakeAgents({ build: (req, n) => (n === 1 ? (writeTree(req.cwd, { "half.ts": "half\n" }), cut) : (write(req), {})) });
    const { job } = requestWork(ctx, { text: "health" });
    await runJob(job.id, deps(ctx, agents.runner));
    expect((await answer(ctx, job.id, "approve")).status).toBe("queued");
    const done = await runJob(job.id, deps(ctx, agents.runner));
    expect(done).toMatchObject({ status: "delivered", attempt: 1 });
    expect(agents.count).toMatchObject({ spec: 1, build: 2 });
    expect(builds(agents.calls)[1]!.prompt).not.toContain("Feedback from the previous attempt");
    expect(gitIn(repo, "ls-tree", "-r", "--name-only", "main")).not.toContain("half.ts");
  });
});

describe("an engine out of quota or credit", () => {
  afterEach(() => vi.restoreAllMocks());

  const NEUTRAL = "engine quota or credit used up";
  const plan: QuotaReport = { billing: "subscription", limited: true, windows: [{ name: "five_hour", label: "5 horas", utilization: 1, status: "exhausted", resetsAt: "2099-01-01T00:00:00Z" }] };

  it.each([
    ["the API credit", { billing: "api", windows: [], limited: true } as QuotaReport],
    ["the subscription plan", plan],
  ])("sends the job back to the queue with a neutral text when %s runs out", async (_what, quota) => {
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    const { ctx } = factory({ engine: "claude" });
    const agents = fakeAgents({ build: () => ({ ok: false, text: "refused", quota }) });
    const { job } = requestWork(ctx, { text: "health" });
    expect((await runJob(job.id, deps(ctx, agents.runner))).status).toBe("queued");
    const attempt = ctx.store.spansForJob(job.id).find((s) => s.name === "zero.attempt")!;
    expect(attempt.status).toBe("error");
    expect(attempt.attrs["error.message"]).toBe(NEUTRAL);
    const texts = info.mock.calls.map(([text]) => String(text));
    expect(texts).toContain(`${NEUTRAL}; job back in the queue until it renews`);
    expect(texts.join("\n")).not.toContain("subscription plan used up");
  });

  it("logs a neutral text when it goes on with a replacement", async () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    const { ctx } = factory({ engine: "claude", fallback: ["codex"] });
    const agents = fakeAgents({ build: (req, n) => (n === 1 ? { ok: false, text: "refused", quota: { billing: "api", windows: [], limited: true } } : (write(req), {})) });
    const { job } = requestWork(ctx, { text: "health" });
    expect((await runJob(job.id, deps(ctx, agents.runner))).status).toBe("delivered");
    expect(info.mock.calls.map(([text]) => text)).toContain(`${NEUTRAL}; going on with a replacement`);
  });

  it("leaves no text about the subscription plan alone in the runner", () => {
    const source = readFileSync(new URL("../src/line/runner.ts", import.meta.url), "utf8");
    expect(source).not.toContain("subscription plan used up");
    expect(source.split(NEUTRAL).length - 1).toBeGreaterThanOrEqual(5);
  });
});

describe("an engine whose session expired", () => {
  const expired = { ok: false, text: "Failed to authenticate: OAuth session expired", signedOut: true };

  it("goes on with a replacement in the same try", async () => {
    const { ctx } = factory({ engine: "claude", fallback: ["codex"] });
    const agents = fakeAgents({ spec: (_req, n) => (n === 1 ? expired : {}), build: (req) => (write(req), {}) });
    const { job } = requestWork(ctx, { text: "health" });
    expect((await runJob(job.id, deps(ctx, agents.runner))).status).toBe("delivered");
    const specs = agents.calls.filter((c) => c.station === "spec");
    expect(specs).toHaveLength(2);
    expect(specs[1]!.engine).toMatchObject({ name: "codex", replaces: "claude" });
  });

  it("sends the job back to the queue from spec without spending tries, and resumes after the wait", async () => {
    let clock = new Date("2026-10-29T15:00:00Z");
    const { ctx } = factory({ engine: "claude" }, () => clock);
    let signedIn = false;
    const agents = fakeAgents({ spec: () => (signedIn ? {} : expired), build: (req) => (write(req), {}) });
    const { job } = requestWork(ctx, { text: "health" });
    const queued = await runJob(job.id, deps(ctx, agents.runner));
    expect(queued.status).toBe("queued");
    expect(queued.reason ?? "").not.toMatch(/^La estación spec no produjo/);
    expect(agents.count.spec).toBe(1);
    const b = budgetState(ctx.store, ctx.config, clock);
    expect(b.reached).toBe(true);
    expect(b.reason).toContain("iniciar sesión");

    clock = new Date("2026-10-29T15:16:00Z");
    signedIn = true;
    const done = await runJob(job.id, deps(ctx, agents.runner));
    expect(done.status).toBe("delivered");
    expect(done.spec).toBeTruthy();
    expect(agents.count.spec).toBe(2);
  });

  it("does not spend a build attempt", async () => {
    const { ctx } = factory({ engine: "claude" });
    const agents = fakeAgents({ build: (req, n) => (n === 1 ? (writeTree(req.cwd, { "half.ts": "half\n" }), expired) : (write(req), {})) });
    const { job } = requestWork(ctx, { text: "health" });
    const queued = await runJob(job.id, deps(ctx, agents.runner));
    expect(queued).toMatchObject({ status: "queued", attempt: 0 });
    const attempt = ctx.store.spansForJob(job.id).find((s) => s.name === "zero.attempt")!;
    expect(attempt.status).toBe("error");
    expect(agents.count.build).toBe(1);
  });

  it("parks a spec refused with invalid_grant and resumes it once the engine answers", async () => {
    let clock = new Date("2026-10-29T15:00:00Z");
    const { ctx } = factory({ engine: "claude" }, () => clock);
    let signedIn = false;
    const agents = fakeAgents({ spec: () => (signedIn ? {} : { ok: false, text: "invalid_grant", signedOut: true }), build: (req) => (write(req), {}) });
    const { job } = requestWork(ctx, { text: "health" });
    const queued = await runJob(job.id, deps(ctx, agents.runner));
    expect(queued.status).toBe("queued");
    expect(queued.reason ?? "").not.toMatch(/^La estación spec no produjo/);
    expect(budgetState(ctx.store, ctx.config, clock).reason).toContain("/login");

    clock = new Date("2026-10-29T15:16:00Z");
    signedIn = true;
    const done = await runJob(job.id, deps(ctx, agents.runner));
    expect(done.status).toBe("delivered");
    expect(done.spec).toBeTruthy();
  });
});

describe("an engine older than zero needs", () => {
  it("goes on with a replacement in the same build attempt", async () => {
    const { ctx } = factory({ engine: "codex", fallback: ["claude"] });
    const agents = fakeAgents({ build: (req, n) => (n === 1 ? { ok: false, text: "codex 0.168.0 is older than 0.169.0", outdated: "0.168.0" } : (write(req), {})) });
    const { job } = requestWork(ctx, { text: "health" });
    expect((await runJob(job.id, deps(ctx, agents.runner))).status).toBe("delivered");
    const runs = agents.calls.filter((c) => c.station === "build");
    expect(runs).toHaveLength(2);
    expect(runs[1]!.engine).toMatchObject({ name: "claude", replaces: "codex" });
    expect(ctx.store.spansForJob(job.id).filter((s) => s.name === "zero.attempt")).toHaveLength(1);
  });

  it("passes the mark on to the run and its span", async () => {
    const ctx = testFactory({ engine: "codex", lines: [] });
    const run = await createAgentRunner(ctx.config, { execute: async () => ({ ok: false, text: "old", outdated: "0.168.0" }) })({ station: "build", prompt: "p", cwd: tempDir(), trace: { tracer: ctx.tracer, jobId: "j1" } });
    expect(run.outdated).toBe("0.168.0");
    expect(ctx.store.spansForJob("j1").find((s) => s.name === AGENT_SPAN)!.attrs).toMatchObject({ "zero.engine.outdated": "0.168.0" });
  });
});

describe("minimum budget to start an attempt", () => {
  it("does not start an attempt with less than the minimum left", async () => {
    const { ctx } = factory();
    const agents = fakeAgents({ spec: () => ({ costUsd: 0.95 }), build: write });
    const { job } = requestWork(ctx, { text: "health" });
    const waiting = await runJob(job.id, deps(ctx, agents.runner));
    expect(waiting).toMatchObject({ status: "waiting", question: { kind: "budget-exceeded" } });
    expect(agents.count.build).toBeUndefined();
  });

  it("starts it when enough is left, capped at what remains", async () => {
    const { ctx } = factory();
    const agents = fakeAgents({ spec: () => ({ costUsd: 0.5 }), build: write }, 0);
    const { job } = requestWork(ctx, { text: "health" });
    expect((await runJob(job.id, deps(ctx, agents.runner))).status).toBe("delivered");
    expect(builds(agents.calls)[0]!.maxBudgetUsd).toBeCloseTo(0.5);
  });

  it("does not stop a build on a subscription", async () => {
    const NOW = new Date(2026, 9, 29, 15, 0);
    const fine: QuotaReport = { billing: "subscription", windows: [{ name: "five_hour", label: "5 horas", utilization: 0.2, status: "ok", resetsAt: new Date(2026, 9, 29, 23, 20).toISOString() }] };
    const call = (store: Store, engine: string, quota: QuotaReport) =>
      new Tracer(store, () => NOW).start(AGENT_SPAN, { attrs: { "zero.engine": engine } }).end("ok", { "zero.cost.usd": 0, ...quotaAttrs(quota) });
    const { ctx } = factory({ engine: "claude", stations: { spec: { engine: "codex" } } }, () => NOW);
    call(ctx.store, "claude", fine);
    call(ctx.store, "codex", { billing: "api", windows: [] });
    const agents = fakeAgents({ spec: () => ({ costUsd: 5 }), build: write });
    const { job } = requestWork(ctx, { text: "health" });
    await runJob(job.id, deps(ctx, agents.runner));
    expect(builds(agents.calls)).toHaveLength(1);
    expect(builds(agents.calls)[0]).toMatchObject({ engine: { name: "claude" }, maxBudgetUsd: undefined });
  });
});
