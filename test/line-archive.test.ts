import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, sep } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addPackageLine, addSharedLine, factoryStatus, monthlyReport, requestAnywhere, requestWork, type FactoryContext } from "../src/app.js";
import { parseFactory } from "../src/config.js";
import { formatArchive, formatRemove } from "../src/format.js";
import { archiveLine, archivedReason, archiveRefusal, removeLine, restoreLine } from "../src/line/archive.js";
import { finalizeJob } from "../src/line/finish.js";
import { reportMarkdown } from "../src/report.js";
import type { Job } from "../src/state/store.js";
import { cleanup, gitRepo, tempDir, testFactory, validSpec } from "./helpers.js";

afterEach(cleanup);

function factory(extra: Record<string, unknown> = {}) {
  const clock = { at: new Date(2026, 10, 15, 12) };
  const web = gitRepo();
  const api = gitRepo();
  const ctx = testFactory(
    {
      level: "L2",
      isolation: "worktree",
      lines: [
        { name: "web", repo: web, baseBranch: "dev", verify: ["npm test"], ...extra },
        { name: "api", repo: api },
      ],
    },
    () => clock.at,
  );
  return { ctx, clock, web, api };
}

const job = (ctx: FactoryContext, line = "web"): Job => requestWork(ctx, { text: "pedido", line }).job;
const fileOf = (ctx: FactoryContext) => readFileSync(ctx.home.config, "utf8");
const idea = (line = "web") => ({ line, title: "Idea", why: "porque", change: "algo", estimatedUsd: 1, paths: [] });

describe("archiving a line", () => {
  it("moves its entry to archivedLines with every key", async () => {
    const { ctx, web } = factory();
    const r = await archiveLine(ctx, "web");
    expect(r).toEqual({ line: "web", stopped: [], rejected: [] });
    const cfg = parseFactory(fileOf(ctx));
    expect(cfg.lines.map((l) => l.name)).toEqual(["api"]);
    expect(cfg.archivedLines).toEqual([{ name: "web", repo: web, baseBranch: "dev", verify: ["npm test"] }]);
    expect(ctx.config.lines.map((l) => l.name)).toEqual(["api"]);
    expect(formatArchive(r)).toContain("zero line restore web");
  });

  it("throws on a name that is neither active nor archived, writing nothing", async () => {
    const { ctx } = factory();
    const before = fileOf(ctx);
    await expect(archiveLine(ctx, "nada")).rejects.toThrow(/"nada"/);
    expect(fileOf(ctx)).toBe(before);
  });

  it("stops queued and waiting jobs and closes pending proposals, leaving finished jobs alone", async () => {
    const { ctx } = factory();
    const queued = job(ctx);
    const waiting = ctx.store.updateJob(job(ctx).id, { status: "waiting" });
    const failed = await finalizeJob(ctx, job(ctx), "failed", { reason: "no" });
    const other = job(ctx, "api");
    const proposal = ctx.store.createProposal(idea());
    const otherProposal = ctx.store.createProposal(idea("api"));

    const r = await archiveLine(ctx, "web");
    expect(r.stopped.sort()).toEqual([queued.id, waiting.id].sort());
    expect(r.rejected).toEqual([proposal.id]);
    for (const id of [queued.id, waiting.id]) expect(ctx.store.getJob(id)).toMatchObject({ status: "stopped", reason: archivedReason("web") });
    expect(archivedReason("web")).toMatch(/archiv/);
    expect(ctx.store.getJob(failed.id)!.status).toBe("failed");
    expect(ctx.store.getJob(other.id)!.status).toBe("queued");
    expect(ctx.store.getProposal(proposal.id)).toMatchObject({ status: "rejected", decidedBy: "owner", note: archivedReason("web") });
    expect(ctx.store.getProposal(otherProposal.id)!.status).toBe("pending");
  });

  it("leaves no lesson in the townhall for the proposals it closes", async () => {
    const { ctx } = factory();
    ctx.store.createProposal(idea());
    await archiveLine(ctx, "web");
    const lessons = (await ctx.townhall.recall({ line: "web" })).filter((x) => x.kind === "lesson" && x.topic === "propuesta rechazada");
    expect(lessons).toEqual([]);
  });

  it("refuses while the line has a job running, writing nothing", async () => {
    const { ctx } = factory();
    const queued = job(ctx);
    const running = ctx.store.updateJob(job(ctx).id, { status: "running" });
    const before = fileOf(ctx);
    expect(archiveRefusal(ctx, "web")).toContain(`zero stop ${running.id}`);
    await expect(archiveLine(ctx, "web")).rejects.toThrow(new RegExp(`zero stop ${running.id}`));
    expect(fileOf(ctx)).toBe(before);
    expect(parseFactory(fileOf(ctx)).lines.map((l) => l.name)).toContain("web");
    expect(ctx.store.getJob(queued.id)!.status).toBe("queued");
  });

  it("refuses a package's line, writing nothing", async () => {
    const { ctx } = factory({ package: "tienda" });
    const before = fileOf(ctx);
    await expect(archiveLine(ctx, "web")).rejects.toThrow(/paquete/);
    expect(fileOf(ctx)).toBe(before);
  });

  it("refuses a line that is already archived", async () => {
    const { ctx } = factory();
    await archiveLine(ctx, "web");
    await expect(archiveLine(ctx, "web")).rejects.toThrow(/ya está archivada/);
  });
});

describe("restoring a line", () => {
  it("puts it back as it was, leaving its stopped jobs stopped", async () => {
    const { ctx, web } = factory();
    const queued = job(ctx);
    await archiveLine(ctx, "web");
    expect(await restoreLine(ctx, "web")).toEqual({ line: "web" });
    const cfg = parseFactory(fileOf(ctx));
    expect(cfg.archivedLines).toEqual([]);
    expect(cfg.lines.find((l) => l.name === "web")).toMatchObject({ repo: web, baseBranch: "dev", verify: ["npm test"] });
    expect(ctx.config.lines.map((l) => l.name).sort()).toEqual(["api", "web"]);
    expect(ctx.store.getJob(queued.id)!.status).toBe("stopped");
  });

  it("throws on a name that is not archived, writing nothing", async () => {
    const { ctx } = factory();
    const before = fileOf(ctx);
    await expect(restoreLine(ctx, "web")).rejects.toThrow(/no está archivada/);
    await expect(restoreLine(ctx, "nada")).rejects.toThrow(/"nada"/);
    expect(fileOf(ctx)).toBe(before);
  });

  it("writes nothing when the entry would make the file invalid", async () => {
    const { ctx } = factory();
    await archiveLine(ctx, "web");
    // An archived entry edited by hand into one the factory would refuse as a line.
    const text = fileOf(ctx).replace("archivedLines:", "archivedLines:\n  - name: web2\n    autoMerge: true\n    repo: /x");
    writeFileSync(ctx.home.config, text);
    ctx.config = { ...ctx.config, archivedLines: parseFactory(text).archivedLines };
    await expect(restoreLine(ctx, "web2")).rejects.toThrow(/autoMerge/);
    expect(fileOf(ctx)).toBe(text);
  });
});

describe("archived names", () => {
  it("are refused for new lines from packages and other machines", async () => {
    const { ctx, web } = factory();
    await archiveLine(ctx, "web");
    await expect(addPackageLine(ctx, { name: "web", repo: web, package: "p", setup: [], verify: [] })).rejects.toThrow(/zero line restore web/);
    const record = { name: "web", baseBranch: "main", setup: [], verify: [], integrate: "merge", needs: { platforms: [] } } as unknown as Parameters<typeof addSharedLine>[1];
    await expect(addSharedLine(ctx, record, web)).rejects.toThrow(/archivada/);
    expect(parseFactory(fileOf(ctx)).lines.map((l) => l.name)).toEqual(["api"]);
  });

  it("refuse requests, creating no job", async () => {
    const { ctx } = factory();
    await archiveLine(ctx, "web");
    expect(() => requestAnywhere(ctx, { text: "algo", line: "web" })).toThrow(/archivada.*zero line restore web/);
    expect(() => requestWork(ctx, { text: "algo", line: "web" })).toThrow(/archivada/);
    expect(ctx.store.listJobs({ line: "web" })).toEqual([]);
  });
});

describe("status and reports", () => {
  it("leave the archived line's jobs out of the recent list", async () => {
    const { ctx, clock } = factory();
    const delivered = await finalizeJob(ctx, job(ctx), "delivered", { delivery: { mode: "branch", branch: "zero/x" } });
    const kept = await finalizeJob(ctx, job(ctx, "api"), "delivered", { delivery: { mode: "branch", branch: "zero/y" } });
    clock.at = new Date(clock.at.getTime() + 86_400_000);
    expect(factoryStatus(ctx).recent.map((j) => j.id)).toContain(delivered.id);
    await archiveLine(ctx, "web");
    const recent = factoryStatus(ctx).recent;
    expect(recent.filter((j) => j.line === "web")).toEqual([]);
    expect(recent.map((j) => j.id)).toContain(kept.id);
  });

  it("leave the archived line out of the default monthly report", async () => {
    const { ctx, clock } = factory();
    clock.at = new Date(2026, 9, 10, 12);
    await finalizeJob(ctx, job(ctx), "delivered", { delivery: { mode: "branch", branch: "zero/x" } });
    await finalizeJob(ctx, job(ctx, "api"), "delivered", { delivery: { mode: "branch", branch: "zero/y" } });
    clock.at = new Date(2026, 10, 15, 12);
    await archiveLine(ctx, "web");
    const names = monthlyReport(ctx, { month: "2026-10" }).lines.map((l) => l.line);
    expect(names).toContain("api");
    expect(names).not.toContain("web");
    expect(monthlyReport(ctx, { line: "web", month: "2026-10" }).lines[0]!.line).toBe("web");
  });

  it("still remove an archived line's repository from other lines' reports", async () => {
    const other = join(tempDir(), "mi proyecto b");
    const clock = { at: new Date(2026, 9, 10, 12) };
    const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "a", repo: gitRepo() }, { name: "b", repo: other }] }, () => clock.at);
    const done = job(ctx, "a");
    ctx.store.updateJob(done.id, { spec: validSpec({ summary: `Mira ${other}${sep}src${sep}x.ts ahora.` }) });
    await finalizeJob(ctx, ctx.store.getJob(done.id)!, "delivered", { delivery: { mode: "branch", branch: "zero/x" } });
    clock.at = new Date(2026, 10, 15, 12);
    await archiveLine(ctx, "b");
    const md = reportMarkdown(monthlyReport(ctx, { line: "a", month: "2026-10" }).lines[0]!);
    for (const text of ["mi proyecto", "proyecto b", "x.ts"]) expect(md).not.toContain(text);
  });
});

describe("removing a line", () => {
  /** Two finished jobs with spans and kv entries, a rejected proposal and a research note on `line`. */
  async function history(ctx: FactoryContext, line: string) {
    const jobs = [await finalizeJob(ctx, job(ctx, line), "failed", { reason: "no" }), await finalizeJob(ctx, job(ctx, line), "stopped", { reason: "no" })];
    for (const j of jobs) {
      ctx.store.insertSpan({ id: `span-${j.id}`, jobId: j.id, name: "prueba", start: "2026-11-15T10:00:00.000Z", attrs: {} });
      ctx.store.setKv(`seen:${j.id}`, "1");
      ctx.store.setKv(`merge.${j.id}`, "1");
    }
    const proposal = ctx.store.createProposal(idea(line));
    ctx.store.updateProposal(proposal.id, { status: "rejected", decidedBy: "owner" });
    ctx.store.createResearchNote({ line, topic: "Tema", findings: "algo", sources: [], serves: "verify", maturity: "estable" });
    return { jobs, proposal };
  }
  const yes = async () => true;

  it("deletes an archived line's entry and history once confirmed, leaving other lines and the repo folder alone", async () => {
    const { ctx, web } = factory();
    const { jobs, proposal } = await history(ctx, "web");
    const other = await history(ctx, "api");
    ctx.store.setKv("andon", "1");
    await archiveLine(ctx, "web");
    const said: string[] = [];
    const questions: string[] = [];
    const r = await removeLine(ctx, "web", { confirm: async (q) => (questions.push(q), true), say: (t) => said.push(t) });

    expect(r).toEqual({ line: "web", removed: true, jobs: 2, proposals: 1, notes: 1 });
    expect(said.join("\n")).toMatch(/2 trabajo\(s\)[\s\S]*1 propuesta\(s\)[\s\S]*1 nota\(s\)/);
    expect(questions).toEqual(["¿Elimino la línea web?"]);
    const cfg = parseFactory(fileOf(ctx));
    expect(cfg.lines.map((l) => l.name)).toEqual(["api"]);
    expect(cfg.archivedLines).toEqual([]);
    expect(ctx.config.archivedLines).toEqual([]);
    expect(ctx.store.listJobs({ line: "web" })).toEqual([]);
    expect(ctx.store.listProposals({ line: "web" })).toEqual([]);
    expect(ctx.store.getProposal(proposal.id)).toBeUndefined();
    expect(ctx.store.listResearchNotes({ line: "web" })).toEqual([]);
    for (const j of jobs) {
      expect(ctx.store.spansForJob(j.id)).toEqual([]);
      expect(ctx.store.getKv(`seen:${j.id}`)).toBeUndefined();
      expect(ctx.store.getKv(`merge.${j.id}`)).toBeUndefined();
    }
    expect(ctx.store.listJobs({ line: "api" })).toHaveLength(2);
    expect(ctx.store.listProposals({ line: "api" })).toHaveLength(1);
    expect(ctx.store.listResearchNotes({ line: "api" })).toHaveLength(1);
    for (const j of other.jobs) {
      expect(ctx.store.spansForJob(j.id).length).toBeGreaterThan(0);
      expect(ctx.store.getKv(`seen:${j.id}`)).toBe("1");
    }
    expect(ctx.store.getKv("andon")).toBe("1");
    expect(existsSync(web)).toBe(true);
    expect(formatRemove(r)).toContain("eliminada");
  });

  it("changes nothing when declined", async () => {
    const { ctx } = factory();
    const { jobs } = await history(ctx, "web");
    const before = fileOf(ctx);
    const r = await removeLine(ctx, "web", { confirm: async () => false });
    expect(r.removed).toBe(false);
    expect(formatRemove(r)).toBe("No eliminé nada.");
    expect(fileOf(ctx)).toBe(before);
    expect(ctx.store.listJobs({ line: "web" })).toHaveLength(2);
    expect(ctx.store.spansForJob(jobs[0]!.id).length).toBeGreaterThan(0);
    expect(ctx.store.listProposals({ line: "web" })).toHaveLength(1);
  });

  it("changes nothing without a way to confirm", async () => {
    const { ctx } = factory();
    const before = fileOf(ctx);
    expect((await removeLine(ctx, "web")).removed).toBe(false);
    expect(fileOf(ctx)).toBe(before);
  });

  it("archives an active line first and then deletes it with its queued jobs", async () => {
    const { ctx, web } = factory();
    const queued = job(ctx);
    const r = await removeLine(ctx, "web", { confirm: yes });
    expect(r).toMatchObject({ removed: true, jobs: 1 });
    const cfg = parseFactory(fileOf(ctx));
    expect(cfg.lines.map((l) => l.name)).toEqual(["api"]);
    expect(cfg.archivedLines).toEqual([]);
    expect(ctx.store.getJob(queued.id)).toBeUndefined();
    expect(existsSync(web)).toBe(true);
  });

  it("refuses an active line with running work before asking or writing", async () => {
    const { ctx } = factory();
    const running = ctx.store.updateJob(job(ctx).id, { status: "running" });
    const before = fileOf(ctx);
    let asked = false;
    await expect(removeLine(ctx, "web", { confirm: async () => (asked = true) })).rejects.toThrow(new RegExp(`zero stop ${running.id}`));
    expect(asked).toBe(false);
    expect(fileOf(ctx)).toBe(before);
    expect(ctx.store.getJob(running.id)!.status).toBe("running");
  });

  it("throws on an unknown name", async () => {
    const { ctx } = factory();
    await expect(removeLine(ctx, "nada", { confirm: yes })).rejects.toThrow(/"nada"/);
  });
});
