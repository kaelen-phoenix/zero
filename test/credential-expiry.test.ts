import type { SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { quotaAttrs } from "../src/agent.js";
import { factoryStatus } from "../src/app.js";
import { budgetState } from "../src/budget.js";
import { claudeResult } from "../src/engines/claude.js";
import type { QuotaReport } from "../src/engines/index.js";
import { formatStatus } from "../src/format.js";
import { overviewPage } from "../src/panel/html.js";
import { AGENT_SPAN } from "../src/telemetry/metrics.js";
import { Tracer } from "../src/telemetry/tracer.js";
import { cleanup, testFactory } from "./helpers.js";

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const NOW = new Date("2026-12-27T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();
const success = (over: Record<string, unknown> = {}) => ({ type: "result", subtype: "success", is_error: false, result: "ok", session_id: "s1", total_cost_usd: 0.1, ...over }) as unknown as SDKResultMessage;
const plan: QuotaReport = { billing: "subscription", windows: [] };

describe("claudeResult and credential_expires_at", () => {
  it("copies a valid expiry into the quota as ISO", () => {
    const r = claudeResult(success({ credential_expires_at: "2027-01-05T10:00:00Z" }), { billing: "subscription", windows: [], limited: false });
    expect(r.quota?.credentialExpiresAt).toBe("2027-01-05T10:00:00.000Z");
    expect(claudeResult(success({ credential_expires_at: Date.parse("2027-01-05T10:00:00Z") })).quota?.credentialExpiresAt).toBe("2027-01-05T10:00:00.000Z");
  });

  it("reports it without rate-limit data as a subscription with no windows", () => {
    expect(claudeResult(success({ credential_expires_at: "2027-01-05T10:00:00Z" })).quota).toEqual({ billing: "subscription", windows: [], credentialExpiresAt: "2027-01-05T10:00:00.000Z" });
  });

  it("leaves results without it unchanged", () => {
    const r = claudeResult(success());
    expect(r).not.toHaveProperty("quota");
    expect(JSON.stringify(claudeResult(success(), plan))).not.toContain("credentialExpiresAt");
  });

  it("omits an invalid value", () => {
    expect(claudeResult(success({ credential_expires_at: "not a date" }))).not.toHaveProperty("quota");
    expect(claudeResult(success({ credential_expires_at: {} }), plan).quota).toEqual(plan);
  });
});

describe("the expiry in the budget and in the status", () => {
  // The panel page reads the system clock, so it is pinned: otherwise these dates expire for real.
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }));
  afterEach(() => void vi.useRealTimers());

  function factoryWith(...calls: { quota?: QuotaReport; at?: string }[]) {
    const ctx = testFactory({ engine: "claude" }, () => NOW);
    const tracer = new Tracer(ctx.store, () => NOW);
    for (const c of calls) tracer.start(AGENT_SPAN, { attrs: { "zero.engine": "claude" } }).end("ok", { "zero.cost.usd": 0, ...quotaAttrs(c.quota) });
    return ctx;
  }
  const expiring = (at: string): QuotaReport => ({ ...plan, credentialExpiresAt: at });

  it("quotaAttrs records it and budgetState lists it; the latest wins", () => {
    expect(quotaAttrs(expiring(day(3)))["zero.credential.expires_at"]).toBe(day(3));
    expect(quotaAttrs(plan)).not.toHaveProperty("zero.credential.expires_at");
    const ctx = factoryWith({ quota: expiring(day(3)) }, { quota: expiring(day(30)) });
    expect(budgetState(ctx.store, ctx.config, NOW).credentialExpiries).toEqual([{ engine: "claude", expiresAt: day(30) }]);
  });

  it("a later call without the field keeps it for a subscription and drops it for an API key", () => {
    const kept = factoryWith({ quota: expiring(day(3)) }, { quota: plan });
    expect(budgetState(kept.store, kept.config, NOW).credentialExpiries).toEqual([{ engine: "claude", expiresAt: day(3) }]);
    const dropped = factoryWith({ quota: expiring(day(3)) }, { quota: { billing: "api", windows: [] } });
    expect(budgetState(dropped.store, dropped.config, NOW).credentialExpiries).toEqual([]);
  });

  it("warns under 10 days in zero status and in the panel", () => {
    const ctx = factoryWith({ quota: expiring(day(5)) });
    const status = factoryStatus(ctx);
    expect(formatStatus(status, NOW)).toMatch(/sesión de claude\.ai .*claude.* vence el .*\/login/);
    // The page reads the real clock.
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    expect(overviewPage(status, [], "n")).toContain("vence el");
  });

  it("says it already expired when the date passed", () => {
    const ctx = factoryWith({ quota: expiring(day(-1)) });
    expect(formatStatus(factoryStatus(ctx), NOW)).toContain("ya venció");
  });

  it("shows nothing at 20 days or without data", () => {
    for (const quota of [expiring(day(20)), plan]) {
      const ctx = factoryWith({ quota });
      const status = factoryStatus(ctx);
      expect(formatStatus(status, NOW)).not.toMatch(/sesión de claude\.ai/);
      expect(overviewPage(status, [], "n")).not.toMatch(/sesión de claude\.ai/);
    }
  });
});
