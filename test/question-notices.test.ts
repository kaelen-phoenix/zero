import { afterEach, describe, expect, it } from "vitest";
import { factoryStatus } from "../src/app.js";
import { formatStatus } from "../src/format.js";
import { answerJob } from "../src/line/answer.js";
import { askOwner } from "../src/line/finish.js";
import { noticeQuestions, type QuestionNotice } from "../src/line/question-notices.js";
import { cleanup, gitRepo, testFactory } from "./helpers.js";

afterEach(cleanup);

const START = Date.UTC(2026, 11, 30, 8);
const H = 3_600_000;

function setup(timeoutHours = 24) {
  let clock = START;
  const now = () => new Date(clock);
  const ctx = testFactory({ level: "L2", isolation: "worktree", approvals: { timeoutHours }, lines: [{ name: "demo", repo: gitRepo() }] }, now);
  const deps = { config: ctx.config, store: ctx.store, tracer: ctx.tracer, townhall: ctx.townhall, now };
  const job = ctx.store.createJob({ line: "demo", kind: "request", request: "pedido", budgetUsd: 3 });
  const waiting = askOwner(deps, job, { kind: "protected-path", text: "¿Tocar .env?", data: { paths: [".env"] } });
  const sent: QuestionNotice[] = [];
  const pass = () => noticeQuestions(ctx, (n) => void sent.push(n));
  return { ctx, waiting, sent, pass, at: (hours: number) => (clock = START + hours * H) };
}

describe("question notices", () => {
  it("notifies once when the question appears, with job id and expiry", async () => {
    const { sent, pass, waiting } = setup();
    await pass();
    await pass();
    expect(sent.map((n) => n.kind)).toEqual(["notice"]);
    expect(sent[0]!.text).toContain(waiting.id);
    expect(sent[0]!.text).toContain("2026-12-31 08:00");
  });

  it("does not remind with more than 12 hours left, and reminds once after", async () => {
    const { sent, pass, at } = setup();
    await pass();
    at(10);
    await pass();
    expect(sent.map((n) => n.kind)).toEqual(["notice"]);
    at(12.01);
    await pass();
    await pass();
    expect(sent.map((n) => n.kind)).toEqual(["notice", "reminder"]);
  });

  it("with a 6 hour timeout the reminder comes at half of it", async () => {
    const { sent, pass, at } = setup(6);
    at(2.9);
    await pass();
    expect(sent.map((n) => n.kind)).toEqual(["notice"]);
    at(3);
    await pass();
    expect(sent.map((n) => n.kind)).toEqual(["notice", "reminder"]);
  });

  it("says nothing of an answered or expired question", async () => {
    const a = setup();
    await answerJob(a.ctx, a.waiting, "reject", "no");
    a.at(13);
    await a.pass();
    expect(a.sent).toEqual([]);
    const b = setup();
    b.at(25);
    await b.pass();
    expect(b.sent).toEqual([]);
  });

  it("the status lists the pending question with job id and expiry", () => {
    const { ctx, waiting } = setup();
    const text = formatStatus(factoryStatus(ctx));
    expect(text).toContain(`${waiting.id} pregunta: ¿Tocar .env?`);
    expect(text).toContain("vence 2026-12-31 08:00 UTC");
  });
});
