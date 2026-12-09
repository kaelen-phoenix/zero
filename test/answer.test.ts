import { afterEach, describe, expect, it } from "vitest";
import { answerJob, approveJob } from "../src/line/answer.js";
import { askOwner } from "../src/line/finish.js";
import type { Job, Question } from "../src/state/store.js";
import { cleanup, gitRepo, testFactory } from "./helpers.js";

afterEach(cleanup);

type Kind = Question["kind"];

function setup() {
  const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo: gitRepo() }] });
  let tick = 0;
  const now = () => new Date(Date.UTC(2026, 0, 1) + ++tick * 1000);
  const deps = { config: ctx.config, store: ctx.store, tracer: ctx.tracer, townhall: ctx.townhall, now };
  let n = 0;
  const waiting = (kind: Kind, data?: Record<string, unknown>, over: { branch?: string; source?: Job["source"] } = {}): Job => {
    const created = ctx.store.createJob({ line: "demo", kind: "request", request: `pedido ${++n}`, budgetUsd: 3, source: over.source });
    const withBranch = over.branch ? ctx.store.updateJob(created.id, { branch: over.branch }) : created;
    return askOwner(deps, withBranch, { kind, text: "¿Seguimos?", data } as Parameters<typeof askOwner>[2]);
  };
  return { ctx, deps, waiting };
}

describe("approving", () => {
  it.each([
    ["spec-ready", { spec: true }],
    ["before-integrate", { integrate: true }],
    ["integration-blocked", { retryIntegration: true }],
  ] as const)("a %s question queues the job with its permission", (kind, expected) => {
    const { deps, waiting } = setup();
    const job = approveJob(deps, waiting(kind));
    expect(job.status).toBe("queued");
    expect(job.question ?? null).toBeNull();
    expect(job.approvals).toMatchObject(expected);
  });

  it("accumulates protected paths across approvals", () => {
    const { deps, waiting } = setup();
    const first = approveJob(deps, waiting("protected-path", { paths: ["a"] }));
    const again = askOwner(deps, first, { kind: "protected-path", text: "¿Seguimos?", data: { paths: ["b"] } } as Parameters<typeof askOwner>[2]);
    expect(approveJob(deps, again).approvals?.protectedPaths).toEqual(["a", "b"]);
  });

  it("adds up extra budget across approvals", () => {
    const { deps, waiting } = setup();
    const first = approveJob(deps, waiting("budget-exceeded", { extraUsd: 1 }));
    const again = askOwner(deps, first, { kind: "budget-exceeded", text: "¿Seguimos?", data: { extraUsd: 2.5 } } as Parameters<typeof askOwner>[2]);
    expect(approveJob(deps, again).approvals?.extraBudgetUsd).toBe(3.5);
  });

  it("keeps the highest egress sequence", () => {
    const { deps, waiting } = setup();
    const first = approveJob(deps, waiting("egress-suspicious", { seq: 9 }));
    const again = askOwner(deps, first, { kind: "egress-suspicious", text: "¿Seguimos?", data: { seq: 4 } } as Parameters<typeof askOwner>[2]);
    expect(approveJob(deps, again).approvals?.egressSeq).toBe(9);
  });

  it("answerJob approve behaves like approveJob", async () => {
    const { deps, waiting } = setup();
    const job = await answerJob(deps, waiting("spec-ready"), "approve");
    expect(job.status).toBe("queued");
    expect(job.approvals?.spec).toBe(true);
  });
});

describe("rejecting", () => {
  it("says the branch stays available for integration-blocked with a branch", async () => {
    const { deps, waiting } = setup();
    const job = await answerJob(deps, waiting("integration-blocked", undefined, { branch: "zero/x" }), "reject");
    expect(job.status).toBe("stopped");
    expect(job.reason).toContain("La rama zero/x queda disponible.");
  });

  it("does not say it without a branch", async () => {
    const { deps, waiting } = setup();
    const job = await answerJob(deps, waiting("integration-blocked"), "reject");
    expect(job.status).toBe("stopped");
    expect(job.reason).not.toContain("queda disponible");
  });

  it("does not say it for other kinds from other sources", async () => {
    const { deps, waiting } = setup();
    const job = await answerJob(deps, waiting("spec-ready", undefined, { branch: "zero/x" }), "reject");
    expect(job.reason).not.toContain("queda disponible");
  });

  it("says it for a night-shift job with a branch", async () => {
    const { deps, waiting } = setup();
    const source: Job["source"] = { kind: "night-shift", proposal: "p1" };
    const job = await answerJob(deps, waiting("before-integrate", undefined, { branch: "zero/x", source }), "reject");
    expect(job.reason).toContain("queda disponible");
  });

  it("says an expired rejection was automatic", async () => {
    const { deps, waiting } = setup();
    const job = await answerJob(deps, waiting("spec-ready"), "reject", "venció sin respuesta", { expired: true });
    expect(job.reason?.startsWith("Se rechazó solo: venció sin respuesta.")).toBe(true);
    expect(job.reason).not.toContain("Lo rechazaste vos");
  });
});

describe("a job that is not waiting", () => {
  it("cannot be answered", async () => {
    const { ctx, deps } = setup();
    const job = ctx.store.createJob({ line: "demo", kind: "request", request: "x", budgetUsd: 1 });
    const message = new RegExp(`${job.id}.*no está esperando una respuesta|no está esperando una respuesta`);
    await expect(answerJob(deps, job, "approve")).rejects.toThrow(message);
    await expect(answerJob(deps, job, "reject")).rejects.toThrow(message);
    expect(() => approveJob(deps, job)).toThrow(message);
    expect(() => approveJob(deps, job)).toThrow(job.id);
  });
});
