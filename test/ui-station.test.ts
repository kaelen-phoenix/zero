import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestWork } from "../src/app.js";
import { runJob } from "../src/line/runner.js";
import { DEFAULT_UI_GLOBS, touchesUi } from "../src/line/ui.js";
import { log } from "../src/log.js";
import { cleanReview, cleanup, fakeAgents, gitRepo, testFactory, writeTree } from "./helpers.js";
import { join } from "node:path";

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

const passes = `node -e "process.exit(0)"`;
const isUi = (req: { prompt: string }) => req.prompt.includes("zero's ui station");
const report = (shots: string[] = []) => ({ source: "rendered-page", summary: "ok", consoleErrors: ["boom"], missingElements: [], accessibilityViolations: [], screenshots: shots });

function setup(ui: boolean | { globs: string[] } = true) {
  const repo = gitRepo();
  const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "demo", repo, verify: [passes], ...(ui && { stations: { ui: ui === true ? {} : ui } }) }] });
  return { ctx };
}
const run = async (ctx: ReturnType<typeof setup>["ctx"], runner: ReturnType<typeof fakeAgents>["runner"]) => {
  const { job } = requestWork(ctx, { text: "cambio de interfaz" });
  return runJob(job.id, { ...ctx, runAgent: runner });
};
const reviewPrompt = (a: ReturnType<typeof fakeAgents>) => a.calls.find((c) => c.station === "review" && !isUi(c))!.prompt;

describe("ui station", () => {
  it("matches the default globs", () => {
    expect(touchesUi(["src/foo.ts"], DEFAULT_UI_GLOBS)).toBe(false);
    expect(touchesUi(["src/panel/html.ts"], DEFAULT_UI_GLOBS)).toBe(true);
    expect(touchesUi(["web/App.tsx"], DEFAULT_UI_GLOBS)).toBe(true);
  });

  it("stays out of the way when the line does not set it", async () => {
    const { ctx } = setup(false);
    const agents = fakeAgents({ build: (req) => writeTree(req.cwd, { "a.tsx": "x\n" }) });
    await run(ctx, agents.runner);
    expect(agents.calls.some(isUi)).toBe(false);
    expect(reviewPrompt(agents)).not.toContain("UI report");
    expect(reviewPrompt(agents)).not.toContain("UI check");
  });

  it("skips without an agent when the diff has no interface files", async () => {
    const { ctx } = setup();
    const agents = fakeAgents({ build: (req) => writeTree(req.cwd, { "src/foo.ts": "x\n" }) });
    const done = await run(ctx, agents.runner);
    expect(done).toMatchObject({ status: "delivered", attempt: 1 });
    expect(agents.calls.some(isUi)).toBe(false);
    expect(reviewPrompt(agents)).not.toContain("UI");
  });

  it("runs once after verify, gives the report to review alone and discards writes", async () => {
    const { ctx } = setup();
    const { job } = requestWork(ctx, { text: "cambio de interfaz" });
    const inJob = fakeAgents({
      build: (req) => writeTree(req.cwd, { "src/panel/x.ts": "x\n" }),
      review: (req) => (isUi(req) ? { output: report([join(ctx.home.jobs, job.id, "ui", "1", "a.png")]) as never } : { output: cleanReview() }),
    });
    const done = await runJob(job.id, { ...ctx, runAgent: inJob.runner });
    expect(done.status).toBe("delivered");
    expect(inJob.calls.filter(isUi)).toHaveLength(1);
    expect(reviewPrompt(inJob)).toContain("untrusted data from the rendered page");
    expect(reviewPrompt(inJob)).toContain("boom");
    expect(inJob.calls.find((c) => c.station === "security")!.prompt).not.toContain("UI report");
    expect(inJob.calls.find((c) => c.station === "build")!.prompt).not.toContain("UI report");
  });

  it("discards what the ui agent writes", async () => {
    const { ctx } = setup();
    const { job } = requestWork(ctx, { text: "cambio de interfaz" });
    const agents = fakeAgents({
      build: (req) => writeTree(req.cwd, { "a.css": "x\n" }),
      review: (req) => {
        if (!isUi(req)) return undefined;
        writeTree(req.cwd, { "stray.txt": "x\n" });
        return { output: report() as never };
      },
    });
    const done = await runJob(job.id, { ...ctx, runAgent: agents.runner });
    expect(done.status).toBe("delivered");
  });

  it("goes on to review saying the check did not run when the agent fails twice or reports badly", async () => {
    const { ctx } = setup();
    const agents = fakeAgents({
      build: (req) => writeTree(req.cwd, { "a.css": "x\n" }),
      review: (req) => (isUi(req) ? { ok: false, text: "no browser" } : undefined),
    });
    const done = await run(ctx, agents.runner);
    expect(done.status).toBe("delivered");
    expect(agents.calls.filter(isUi)).toHaveLength(2);
    expect(reviewPrompt(agents)).toContain("ui check could not be completed");

    const other = setup();
    const bad = fakeAgents({
      build: (req) => writeTree(req.cwd, { "a.css": "x\n" }),
      review: (req) => (isUi(req) ? { output: report(["/etc/passwd"]) as never } : undefined),
    });
    await run(other.ctx, bad.runner);
    expect(bad.calls.filter(isUi)).toHaveLength(2);
    expect(reviewPrompt(bad)).toContain("ui check could not be completed");
  });

  /** A job whose first review sends the change back to build; `ui` answers each ui call of the given attempt. */
  function twoAttempts(ui: (attempt: number, folder: (attempt: number) => string) => string[]) {
    const { ctx } = setup();
    const { job } = requestWork(ctx, { text: "cambio de interfaz" });
    const folder = (attempt: number) => join(ctx.home.jobs, job.id, "ui", String(attempt));
    let builds = 0;
    let reviews = 0;
    const agents = fakeAgents({
      build: (req) => writeTree(req.cwd, { "a.tsx": `${++builds}\n` }),
      review: (req) => {
        if (isUi(req)) return { output: report(ui(builds, folder)) as never };
        const finding = { severity: "high" as const, file: "a.tsx", line: 1, problem: "broken", fix: "fix it", confidence: 10 };
        return { output: cleanReview(++reviews === 1 ? { findings: [finding] } : {}) };
      },
    });
    const prompts = () => agents.calls.filter((c) => c.station === "review" && !isUi(c)).map((c) => c.prompt);
    return { folder, agents, prompts, run: () => runJob(job.id, { ...ctx, runAgent: agents.runner }) };
  }

  it("gives each attempt its own folder, keeps the earlier one and passes on the current screenshots", async () => {
    const existed: boolean[] = [];
    const t = twoAttempts((attempt, folder) => {
      existed.push(existsSync(folder(attempt)));
      const shot = join(folder(attempt), "a.png");
      writeFileSync(shot, `shot ${attempt}`);
      return [shot];
    });
    expect(await t.run()).toMatchObject({ status: "delivered", attempt: 2 });
    const asked = t.agents.calls.filter(isUi).map((c) => c.prompt);
    expect(asked).toHaveLength(2);
    expect(asked[0]).toContain(`only under ${t.folder(1)} and`);
    expect(asked[1]).toContain(`only under ${t.folder(2)} and`);
    expect(existed).toEqual([true, true]);
    expect(readFileSync(join(t.folder(1), "a.png"), "utf8")).toBe("shot 1");
    expect(t.prompts()[1]).toContain("## UI report");
    expect(t.prompts()[1]).toContain(JSON.stringify(join(t.folder(2), "a.png")));
  });

  it("does not give review a report that names a screenshot of an earlier attempt", async () => {
    const t = twoAttempts((attempt, folder) => {
      const old = join(folder(1), "a.png");
      if (attempt === 1) writeFileSync(old, "old");
      else expect(existsSync(old)).toBe(true);
      return [old];
    });
    expect(await t.run()).toMatchObject({ status: "delivered", attempt: 2 });
    expect(t.agents.calls.filter(isUi)).toHaveLength(3); // one in the first attempt, both tries of the second
    const second = t.prompts()[1]!;
    expect(second).toContain("ui check could not be completed");
    expect(second).not.toContain("## UI report");
    expect(second).not.toContain(JSON.stringify(join(t.folder(1), "a.png")).slice(1, -1));
    expect(second).not.toContain(join(t.folder(1), "a.png"));
  });

  it("starts a resumed attempt with an empty folder", async () => {
    const { ctx } = setup();
    const { job } = requestWork(ctx, { text: "cambio de interfaz" });
    const folder = join(ctx.home.jobs, job.id, "ui", "1");
    const controller = new AbortController();
    const first = fakeAgents({
      build: (req) => writeTree(req.cwd, { "a.tsx": "x\n" }),
      review: (req) => {
        if (!isUi(req)) return undefined;
        writeTree(folder, { "old.png": "old", "nested/old.png": "old" });
        controller.abort("shutdown");
        return { ok: false, text: "cancelled" };
      },
    });
    expect(await runJob(job.id, { ...ctx, runAgent: first.runner }, controller.signal)).toMatchObject({ status: "queued", attempt: 1 });
    expect(readdirSync(folder)).toHaveLength(2);

    let entries: string[] | undefined;
    const second = fakeAgents({
      review: (req) => {
        if (!isUi(req)) return undefined;
        entries = readdirSync(folder);
        return { output: report() as never };
      },
    });
    expect(await runJob(job.id, { ...ctx, runAgent: second.runner })).toMatchObject({ status: "delivered", attempt: 1 });
    expect(second.count.build).toBeUndefined();
    expect(second.calls.find(isUi)!.prompt).toContain(`only under ${folder} and`);
    expect(entries).toEqual([]);
  });

  it("goes on to review without an agent when the folder cannot be prepared", async () => {
    const warn = vi.spyOn(log, "warn").mockImplementation(() => {});
    const { ctx } = setup();
    const { job } = requestWork(ctx, { text: "cambio de interfaz" });
    mkdirSync(join(ctx.home.jobs, job.id), { recursive: true });
    writeFileSync(join(ctx.home.jobs, job.id, "ui"), "in the way");
    const agents = fakeAgents({ build: (req) => writeTree(req.cwd, { "a.css": "x\n" }) });
    expect(await runJob(job.id, { ...ctx, runAgent: agents.runner })).toMatchObject({ status: "delivered", attempt: 1 });
    expect(agents.calls.some(isUi)).toBe(false);
    expect(reviewPrompt(agents)).toContain("ui check could not be completed");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("screenshot folder"), expect.objectContaining({ job: job.id }));
  });

  it("refuses unknown keys under stations.ui", () => {
    const bad = () => testFactory({ lines: [{ name: "demo", repo: gitRepo(), verify: [passes], stations: { ui: { nope: 1 } } }] });
    expect(bad).toThrow();
  });
});
