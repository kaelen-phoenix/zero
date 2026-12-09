import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { approveProposal, rejectProposal } from "../src/app.js";
import { mergeKey } from "../src/line/automerge.js";
import { scoutLine } from "../src/line/scout.js";
import { unjamPass } from "../src/line/unjam.js";
import { cleanup, fakeAgents, gitRepo, testFactory } from "./helpers.js";

afterEach(cleanup);

const at = (h: number, m = 0, day = 29) => new Date(2026, 9, day, h, m);
const idea = (title: string) => ({ title, why: "falla seguido", change: "agregar tests", estimatedUsd: 0.5, paths: ["test/x.test.ts"], needsNewCredentials: false });
const scouting = () => fakeAgents({ scout: () => ({ output: { proposals: [idea("Una idea nueva")] } }) });

function factory(lineShift?: Record<string, unknown>, initiative: Record<string, unknown> = { autonomy: "propose" }) {
  const ctx = testFactory({ isolation: "worktree", initiative, lines: [{ name: "tienda", repo: gitRepo(), ...(lineShift && { initiative: lineShift }) }] }, () => at(3));
  return ctx;
}
type Ctx = ReturnType<typeof factory>;

const propose = (ctx: Ctx, n: number, origin?: "unjam") =>
  Array.from({ length: n }, (_, i) => ctx.store.createProposal({ line: "tienda", title: `Propuesta ${origin ?? "scout"} ${i}`, why: "x", change: "y", estimatedUsd: 0, paths: [], origin }));
const scout = (ctx: Ctx, agents: ReturnType<typeof scouting>) => scoutLine(ctx, ctx.config.lines[0]!, agents.runner, at(3));
const proposals = (ctx: Ctx) => ctx.store.listProposals({ line: "tienda" });

describe("scout's pending-proposal cap", () => {
  it("at the cap, never calls the model and stores nothing", async () => {
    const ctx = factory({ maxPendingProposals: 2 });
    propose(ctx, 2);
    const agents = scouting();
    expect(await scout(ctx, agents)).toBe(0);
    expect(agents.calls).toHaveLength(0);
    expect(proposals(ctx)).toHaveLength(2);
  });

  it("below the cap, calls the model and stores what it accepts", async () => {
    const ctx = factory({ maxPendingProposals: 2 });
    propose(ctx, 1);
    const agents = scouting();
    expect(await scout(ctx, agents)).toBe(1);
    expect(agents.calls.map((c) => c.station)).toEqual(["scout"]);
    expect(proposals(ctx).map((p) => p.title)).toContain("Una idea nueva");
  });

  it("takes the global cap when the line has none", async () => {
    const ctx = factory(undefined, { autonomy: "propose", maxPendingProposals: 1 });
    propose(ctx, 1);
    const agents = scouting();
    expect(await scout(ctx, agents)).toBe(0);
    expect(agents.calls).toHaveLength(0);
  });

  it("does not count decided proposals", async () => {
    const ctx = factory({ maxPendingProposals: 2 });
    const [a, b] = propose(ctx, 2);
    await rejectProposal(ctx, a!.id, "no");
    approveProposal(ctx, b!.id);
    const agents = scouting();
    await scout(ctx, agents);
    expect(agents.calls).toHaveLength(1);
  });

  it("does not count pending unjam proposals", async () => {
    const ctx = factory({ maxPendingProposals: 2 });
    propose(ctx, 2, "unjam");
    const agents = scouting();
    await scout(ctx, agents);
    expect(agents.calls).toHaveLength(1);
  });

  it("resumes once the owner decides enough of them", async () => {
    const ctx = factory({ maxPendingProposals: 2 });
    const [a] = propose(ctx, 2);
    const held = scouting();
    await scout(ctx, held);
    expect(held.calls).toHaveLength(0);
    await rejectProposal(ctx, a!.id, "no");
    const agents = scouting();
    await scout(ctx, agents);
    expect(agents.calls).toHaveLength(1);
  });

  it("with a cap of 0, never calls the model", async () => {
    const ctx = factory({ maxPendingProposals: 0 });
    const agents = scouting();
    expect(await scout(ctx, agents)).toBe(0);
    expect(agents.calls).toHaveLength(0);
  });

  it("does not hold back unjam proposals", async () => {
    const ctx = factory({ maxPendingProposals: 1 });
    propose(ctx, 3);
    const job = ctx.store.createJob({ line: "tienda", kind: "request", request: "pedido 1", budgetUsd: 1 });
    ctx.store.updateJob(job.id, { status: "delivered", delivery: { mode: "pull-request", branch: `zero/${job.id}`, url: "https://github.com/acme/tienda/pull/1", autoMerge: true } });
    ctx.store.setKv(mergeKey(job.id), JSON.stringify({ status: "blocked", why: "fallaron los checks: android" }));
    const fix = { title: "Actualizar el workflow de android", kind: "ci", jams: [`pr:${job.id}`], diagnosis: "El workflow de android falla", action: "fix", todo: null, request: "Arreglá el workflow de android", paths: ["android/app/build.gradle"], estimatedUsd: 0.5, needsNewCredentials: false };
    await unjamPass(ctx, fakeAgents({ unjam: () => ({ output: { causes: [fix] } }) }).runner, at(3));
    expect(proposals(ctx).filter((p) => p.origin === "unjam")).toMatchObject([{ status: "pending", title: "Actualizar el workflow de android" }]);
  });
});

describe("the pending-proposal cap's documentation", () => {
  it("is in both READMEs", () => {
    for (const file of ["README.md", "README.es.md"]) expect(readFileSync(new URL(`../${file}`, import.meta.url), "utf8")).toContain("maxPendingProposals");
  });
});
