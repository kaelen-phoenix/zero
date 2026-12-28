import { describe, expect, it } from "vitest";
import { extractJson } from "../src/agent.js";
import { FactorySchema } from "../src/config.js";
import { antigravityEngine, antigravityInvocation, codexAnswer, codexAuthStore, codexEvents, codexInvocation, codexLoginBilling, codexOutOfCredit, codexQuota, codexWindows, customEngine, customInvocation, finalText, fullPrompt } from "../src/engines/cli.js";
import { resolveEngine, type EngineRequest } from "../src/engines/index.js";

const req = (over: Partial<EngineRequest> = {}): EngineRequest => ({
  instructions: "You are the coder.",
  prompt: "Fix bug",
  cwd: "/repo",
  access: "write",
  timeoutMs: 1000,
  ...over,
});

describe("codex", () => {
  it("maps access to the sandbox and passes the prompt on stdin", () => {
    const inv = codexInvocation(req({ access: "read", model: "gpt-5-codex" }), { lastMessage: "/t/last", schema: "/t/s.json" });
    expect(inv.bin).toBe("codex");
    expect(inv.args).toEqual(expect.arrayContaining(["exec", "read-only", "--output-schema", "/t/s.json", "--model", "gpt-5-codex"]));
    expect(inv.args.at(-1)).toBe("-");
    expect(inv.stdin).toContain("You are the coder.");
    expect(codexInvocation(req(), { lastMessage: "/t/last" }).args).toContain("workspace-write");
  });

  it("asks for events, with the prompt still last", () => {
    for (const r of [req(), req({ access: "read", model: "m" })]) {
      const { args } = codexInvocation(r, { lastMessage: "/t/last", schema: "/t/s.json" });
      expect(args).toContain("--json");
      expect(args.at(-1)).toBe("-");
    }
  });

  it("loads none of the user's MCP servers, with the sandbox on or off", () => {
    const hasPair = (args: string[]) => args.some((a, i) => a === "-c" && args[i + 1] === "mcp_servers={}");
    for (const [access, mode] of [["read", "read-only"], ["web", "read-only"], ["write", "workspace-write"]] as const) {
      const on = codexInvocation(req({ access }), { lastMessage: "/t/last" }).args;
      expect(hasPair(on)).toBe(true);
      expect(on[on.indexOf("--sandbox") + 1]).toBe(mode);
      const off = codexInvocation(req({ access, model: "m" }), { lastMessage: "/t/last", schema: "/t/s.json" }, "off").args;
      expect(hasPair(off)).toBe(true);
      expect(off.some((a, i) => a === "-c" && off[i + 1] === 'approval_policy="never"')).toBe(true);
      expect(off[off.indexOf("--sandbox") + 1]).toBe("danger-full-access");
      for (const args of [on, off]) {
        expect(args).toContain("--json");
        expect(args.at(-1)).toBe("-");
      }
    }
  });

  const pairWith = (args: string[], value: string) => args.some((a, i) => a === "-c" && args[i + 1] === value);

  it("ignores the user's config and rules and never trusts the folder, with the sandbox on or off", () => {
    for (const access of ["read", "web", "write"] as const) {
      const on = codexInvocation(req({ access }), { lastMessage: "/t/last" }).args;
      const off = codexInvocation(req({ access }), { lastMessage: "/t/last" }, "off").args;
      for (const args of [on, off]) {
        expect(args).toEqual(expect.arrayContaining(["--ignore-user-config", "--ignore-rules"]));
        expect(args).not.toContain("--trust");
        expect(args.at(-1)).toBe("-");
      }
      expect(off).toContain("danger-full-access");
      expect(pairWith(off, 'approval_policy="never"')).toBe(true);
    }
  });

  it("passes the reasoning effort with and without a model", () => {
    for (const r of [req({ model: "m" }), req()]) {
      const { args } = codexInvocation(r, { lastMessage: "/t/last" });
      expect(pairWith(args, 'model_reasoning_effort="medium"')).toBe(true);
    }
  });

  it("forwards only the given sign-in store", () => {
    const withStore = codexInvocation(req(), { lastMessage: "/t/last" }, "on", { authStore: "keyring" }).args;
    expect(pairWith(withStore, 'cli_auth_credentials_store="keyring"')).toBe(true);
    expect(withStore.at(-1)).toBe("-");
    expect(codexInvocation(req(), { lastMessage: "/t/last" }).args.join(" ")).not.toContain("cli_auth_credentials_store");
  });
});

describe("codexAuthStore", () => {
  it.each([
    ['cli_auth_credentials_store = "keyring"', "keyring"],
    ["cli_auth_credentials_store='file'", "file"],
    ['  cli_auth_credentials_store = "auto" # the system decides', "auto"],
    ['model = "x"\ncli_auth_credentials_store = "keyring"\n[profiles.x]\nmodel = "y"', "keyring"],
  ])("reads a top-level value: %s", (toml, value) => {
    expect(codexAuthStore(toml)).toBe(value);
  });

  it.each([
    ["inside a table", '[section]\ncli_auth_credentials_store = "keyring"'],
    ["an unknown value", 'cli_auth_credentials_store = "vault"'],
    ["no key", 'model_reasoning_effort = "low"'],
    ["a commented key", '# cli_auth_credentials_store = "keyring"'],
    ["an empty file", ""],
  ])("gives nothing for %s", (_, toml) => {
    expect(codexAuthStore(toml)).toBeUndefined();
  });
});

describe("codex events", () => {
  it("skip what is not a JSON object, with any line ending", () => {
    expect(codexEvents('{"type":"a"}\r\nnada\n[1]\n42\n{roto\n\n  {"type":"b"}\n')).toEqual([{ type: "a" }, { type: "b" }]);
  });

  it("plain text is the answer when there are no events", () => {
    expect(codexAnswer("hola")).toBe("hola");
    expect(codexAnswer('{"type":"turn.started"}')).toBe("");
  });

  it("the session's words decide its billing", () => {
    expect(codexLoginBilling("Logged in using ChatGPT")).toBe("subscription");
    expect(codexLoginBilling("Logged in using an API key - sk-***")).toBe("api");
    expect(codexLoginBilling("Not logged in")).toBeUndefined();
    expect(codexLoginBilling("algo distinto")).toBeUndefined();
  });

  it("a very deep event does not break the reading", () => {
    let event = '{"rate_limits":{"primary":{"used_percent":10}}}';
    for (let i = 0; i < 50_000; i++) event = `{"a":${event}}`;
    expect(codexWindows(event)).toEqual([]);
    expect(codexWindows('{"a":{"rate_limits":{"primary":{"used_percent":10}}}}')).toMatchObject([{ name: "primary", label: "primary" }]);
  });
});

describe("codex quota", () => {
  // What the engine's quota hook decides from a finished call.
  const quota = (session: "api" | "subscription" | undefined, ok: boolean, stdout: string, stderr = "", windows = codexWindows(stdout)) =>
    codexQuota(session, windows, ok, !ok && codexOutOfCredit(stdout, stderr));
  const failed = (message: string) => `{"type":"turn.started"}\n${JSON.stringify({ type: "turn.failed", error: { message } })}\n`;
  const noCredit = { billing: "api", windows: [], limited: true };

  it("an API key out of credit is limited, from the last error event or stderr", () => {
    expect(quota("api", false, failed("stream error: insufficient_quota: You exceeded your current quota, please check your plan and billing details"))).toEqual(noCredit);
    expect(quota("api", false, "sin eventos", "ERROR: You exceeded your current quota, please check your plan and billing details.")).toEqual(noCredit);
    expect(quota(undefined, false, '{"type":"error","message":"insufficient_quota"}\n')).toEqual(noCredit);
    expect(quota("api", false, failed("INSUFFICIENT_QUOTA"))).toEqual(noCredit);
  });

  it("other results report as before", () => {
    expect(quota("api", false, failed("stream disconnected before completion"))).toEqual({ billing: "api", windows: [] });
    const answer = JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "el error insufficient_quota se maneja así" } });
    expect(quota("api", true, `${answer}\n`)).toEqual({ billing: "api", windows: [] });
    const exhausted = [{ name: "primary", label: "5 horas", utilization: 1, status: "exhausted" as const }];
    expect(quota("subscription", false, failed("usage limit reached"), "", exhausted)).toEqual({ billing: "subscription", windows: exhausted, limited: true });
    expect(quota("subscription", false, failed("insufficient_quota"), "", [])).toEqual({ billing: "subscription", windows: [] });
    expect(quota(undefined, false, failed("stream disconnected before completion"), "", [])).toBeUndefined();
  });
});

describe("antigravity", () => {
  it("only skips permissions for write access", () => {
    expect(antigravityInvocation(req()).args).toContain("--dangerously-skip-permissions");
    expect(antigravityInvocation(req({ access: "read" })).args).not.toContain("--dangerously-skip-permissions");
  });

  const STDIN_INSTRUCTION = "Follow the instructions received on stdin.";

  /** A request whose fullPrompt measures exactly `length` characters. */
  const sized = (length: number, over: Partial<EngineRequest> = {}) => {
    const base = fullPrompt(req({ prompt: "" })).length;
    return req({ prompt: "x".repeat(length - base), ...over });
  };

  it("sends a prompt one character over the threshold on stdin", () => {
    const r = sized(30_001);
    expect(fullPrompt(r)).toHaveLength(30_001);
    const inv = antigravityInvocation(r);
    expect(inv.stdin).toBe(fullPrompt(r));
    expect(inv.args[inv.args.indexOf("-p") + 1]).toBe(STDIN_INSTRUCTION);
    expect(inv.args.some((a) => a.includes("xxx") || a.includes("You are the coder."))).toBe(false);
  });

  it("keeps a prompt of exactly the threshold in -p", () => {
    const r = sized(30_000);
    expect(fullPrompt(r)).toHaveLength(30_000);
    const inv = antigravityInvocation(r);
    expect(inv.args[inv.args.indexOf("-p") + 1]).toBe(fullPrompt(r));
    expect(inv.stdin).toBeUndefined();
  });

  it("does not change a short prompt", () => {
    const r = req({ model: "m" });
    const inv = antigravityInvocation(r);
    expect(inv.args).toEqual(["-p", fullPrompt(r), "--output-format", "json", "--dangerously-skip-permissions", "--model", "m"]);
    expect(inv.stdin).toBeUndefined();
  });

  it("keeps the other flags with a long prompt", () => {
    expect(antigravityInvocation(sized(30_001, { model: "m" })).args).toEqual(["-p", STDIN_INSTRUCTION, "--output-format", "json", "--dangerously-skip-permissions", "--model", "m"]);
    expect(antigravityInvocation(sized(30_001, { access: "read" })).args).toEqual(["-p", STDIN_INSTRUCTION, "--output-format", "json"]);
  });

  it("has no native schema", () => {
    expect(antigravityEngine.nativeSchema).toBe(false);
  });
});

describe("custom engine", () => {
  const def = { command: ["gemini", "-p", "{prompt}"], readArgs: [], writeArgs: ["--yolo"], modelArgs: ["-m", "{model}"], secrets: [], hosts: [] };

  it("substitutes placeholders and appends access/model args", () => {
    const inv = customInvocation(def, req({ model: "gemini-3-pro" }));
    expect(inv.bin).toBe("gemini");
    expect(inv.args).toEqual(["-p", "You are the coder.\n\n---\n\nFix bug", "--yolo", "-m", "gemini-3-pro"]);
    expect(inv.stdin).toBeUndefined();
  });

  it("uses stdin when the command has no {prompt}", () => {
    const inv = customInvocation({ ...def, command: ["aider", "--message-file", "/dev/stdin"] }, req({ access: "read" }));
    expect(inv.stdin).toContain("Fix bug");
    expect(inv.args).toEqual(["--message-file", "/dev/stdin"]);
  });

  it("keeps a long prompt in its {prompt} argument", () => {
    const long = req({ prompt: "x".repeat(30_001) });
    const inv = customInvocation(def, long);
    expect(inv.args).toContain(fullPrompt(long));
    expect(inv.stdin).toBeUndefined();
  });

  it("overrides built-ins when declared in config", () => {
    const config = FactorySchema.parse({ engines: { codex: { command: ["my-codex"] } } });
    expect(resolveEngine("codex", config).nativeSchema).toBe(false);
    expect(() => resolveEngine("nope", config)).toThrow(/Known engines: claude, codex, antigravity/);
  });
});

describe("output parsing", () => {
  it("unwraps JSON envelopes from CLIs", () => {
    expect(finalText('{"response":"hola"}')).toBe("hola");
    expect(finalText("plain answer\n")).toBe("plain answer");
  });

  it("extracts the last JSON object from free text", () => {
    expect(extractJson('Plan:\n```json\n{"approved": true}\n```')).toEqual({ approved: true });
    expect(extractJson('I think {not json}. Final: {"a": {"b": 1}}')).toEqual({ a: { b: 1 } });
    expect(extractJson("no json here")).toBeUndefined();
  });
});

describe("cancellation", () => {
  it("kills a CLI engine when the andon cord is pulled", async () => {
    const engine = customEngine("sleeper", { command: [process.execPath, "-e", "setTimeout(() => {}, 60000)"], readArgs: [], writeArgs: [], modelArgs: [], secrets: [], hosts: [] });
    const controller = new AbortController();
    const started = Date.now();
    setTimeout(() => controller.abort("andon"), 200);
    const result = await engine.run({ ...req({ cwd: process.cwd() }), timeoutMs: 60_000, signal: controller.signal });
    expect(result).toEqual({ ok: false, text: "sleeper cancelled" });
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
