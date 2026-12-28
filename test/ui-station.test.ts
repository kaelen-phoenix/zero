import { afterEach, describe, expect, it } from "vitest";
import { requestWork } from "../src/app.js";
import { runJob } from "../src/line/runner.js";
import { DEFAULT_UI_GLOBS, touchesUi } from "../src/line/ui.js";
import { cleanReview, cleanup, fakeAgents, gitRepo, testFactory, writeTree } from "./helpers.js";
import { join } from "node:path";

afterEach(cleanup);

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
      review: (req) => (isUi(req) ? { output: report([join(ctx.home.jobs, job.id, "ui", "a.png")]) as never } : { output: cleanReview() }),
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

  it("refuses unknown keys under stations.ui", () => {
    const bad = () => testFactory({ lines: [{ name: "demo", repo: gitRepo(), verify: [passes], stations: { ui: { nope: 1 } } }] });
    expect(bad).toThrow();
  });
});
