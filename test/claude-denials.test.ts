import type { SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, describe, expect, it } from "vitest";
import { createAgentRunner } from "../src/agent.js";
import { requestWork } from "../src/app.js";
import { claudeResult } from "../src/engines/claude.js";
import type { EngineResult } from "../src/engines/index.js";
import { runJob } from "../src/line/runner.js";
import { AGENT_SPAN } from "../src/telemetry/metrics.js";
import { cleanup, fakeAgents, gitRepo, tempDir, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const sdkResult = (over: Record<string, unknown>) => ({ type: "result", session_id: "s1", total_cost_usd: 0.42, ...over }) as unknown as SDKResultMessage;
const success = (over: Record<string, unknown> = {}) => sdkResult({ subtype: "success", is_error: false, result: "done", ...over });
const denial = (tool_input: unknown, tool_name = "Bash") => ({ tool_name, tool_use_id: "t1", tool_input });

describe("Claude permission denials", () => {
  it("copies each denial into the neutral denied field", () => {
    expect(claudeResult(success({ permission_denials: [denial({ command: "npm test" })] })).denied).toEqual([{ tool: "Bash", input: '{"command":"npm test"}' }]);
  });

  it("redacts secrets in a denied input", () => {
    const [entry] = claudeResult(success({ permission_denials: [denial({ command: "curl -H token=abcdefghijklmnop" })] })).denied!;
    expect(entry!.input).toContain("[REDACTED]");
    expect(entry!.input).not.toContain("abcdefghijklmnop");
  });

  it("trims a long input to 200 characters", () => {
    const [entry] = claudeResult(success({ permission_denials: [denial({ command: "x".repeat(500) })] })).denied!;
    expect(entry!.input.length).toBeLessThanOrEqual(200);
  });

  it("keeps denials on an error subtype", () => {
    const result = claudeResult(sdkResult({ subtype: "error_during_execution", errors: ["boom"], permission_denials: [denial({ url: "https://example.com" }, "WebFetch")] }));
    expect(result.ok).toBe(false);
    expect(result.denied).toHaveLength(1);
  });

  it("leaves denied out when the field is missing, empty or not an array", () => {
    expect(claudeResult(success())).not.toHaveProperty("denied");
    expect(claudeResult(success({ permission_denials: [] }))).not.toHaveProperty("denied");
    expect(claudeResult(success({ permission_denials: "nope" }))).not.toHaveProperty("denied");
  });
});

describe("denials on the agent span", () => {
  const run = async (result: EngineResult) => {
    const ctx = testFactory({ engine: "claude", lines: [] });
    const r = await createAgentRunner(ctx.config, { execute: async () => result })({ station: "build", prompt: "p", cwd: tempDir(), trace: { tracer: ctx.tracer, jobId: "j1" } });
    return { run: r, attrs: ctx.store.spansForJob("j1").find((s) => s.name === AGENT_SPAN)!.attrs };
  };

  it("records the count and the distinct tool names, never the inputs", async () => {
    const out = await run({ ok: true, text: "ok", denied: [{ tool: "Bash", input: "a" }, { tool: "WebFetch", input: "b" }, { tool: "Bash", input: "c" }] });
    expect(out.attrs).toMatchObject({ "zero.engine.denied.count": 3, "zero.engine.denied.tools": "Bash, WebFetch" });
    expect(out.run.denied).toHaveLength(3);
    expect(JSON.stringify(out.attrs)).not.toContain('"a"');
  });

  it("adds nothing without denials", async () => {
    const out = await run({ ok: true, text: "ok" });
    expect(out.attrs).not.toHaveProperty("zero.engine.denied.count");
    expect(out.attrs).not.toHaveProperty("zero.engine.denied.tools");
    expect(out.run).not.toHaveProperty("denied");
  });

  it("keeps the outdated mark next to the denials", async () => {
    const out = await run({ ok: false, text: "old", outdated: "0.1.0", denied: [{ tool: "Bash", input: "a" }] });
    expect(out.run).toMatchObject({ outdated: "0.1.0", denied: [{ tool: "Bash", input: "a" }] });
    expect(out.attrs).toMatchObject({ "zero.engine.outdated": "0.1.0", "zero.engine.denied.count": 1 });
  });
});

describe("denials in the build retry feedback", () => {
  const LINE = "Se te negaron estas herramientas";

  async function retried(denied?: { tool: string; input: string }[]) {
    const repo = gitRepo();
    const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo, verify: [`node -e "process.exit(1)"`] }] });
    const agents = fakeAgents({ build: (req, n) => (writeTree(req.cwd, { [`src/a${n}.ts`]: `export const a = ${n};\n` }), denied ? { denied } : {}) });
    const { job } = requestWork(ctx, { text: "health" });
    await runJob(job.id, { ...ctx, runAgent: agents.runner });
    return agents.calls.filter((c) => c.station === "build");
  }

  it("tells the next build which tools it was refused", async () => {
    const builds = await retried([{ tool: "Bash", input: "x" }]);
    expect(builds.length).toBeGreaterThan(1);
    const feedback = builds[1]!.prompt.split("## Feedback from the previous attempt")[1] ?? "";
    expect(feedback).toContain(`${LINE}: Bash.`);
  });

  it("says nothing about denials when there were none", async () => {
    const builds = await retried();
    expect(builds.length).toBeGreaterThan(1);
    expect(builds[1]!.prompt).not.toContain(LINE);
  });
});
