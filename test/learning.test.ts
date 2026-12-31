import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentName, type AgentRequest, type AgentRun } from "../src/agent.js";
import { answer, requestWork, type FactoryContext } from "../src/app.js";
import { DEFAULT_SIGNATURE_TEXT, DEFAULT_SIGNATURE_TRAILER, parseFactory } from "../src/config.js";
import { learningKey, performanceFindingsKey, prRefreshKey } from "../src/line/finish.js";
import { checkLearning, LearningSchema, MAX_ITEMS, MAX_SNIPPET_LINES, MAX_TEXT, renderLearning, type CitableChange, type LearningOutput } from "../src/line/learning.js";
import { deliveryBody, runJob, type RunnerDeps } from "../src/line/runner.js";
import type { Job } from "../src/state/store.js";
import { cleanup, fakeAgents, gitIn, gitRepo, run, tempDir, testFactory, validSpec, writeTree } from "./helpers.js";

afterEach(() => {
  vi.unstubAllEnvs();
  cleanup();
});

type Handler = (req: AgentRequest<any>, n: number) => Partial<AgentRun<any>> | void;

const passes = `node -e "process.exit(0)"`;
const HEADING = "## Para aprender";
const PARTS = ["### Los archivos que importan", "### Qué hace cada parte", "### Una cosa nueva de programación", "### Para probar o mirar"];
const SOURCE = "export const LIMIT = 400;\nexport function short(text: string) {\n  return text.slice(0, LIMIT);\n}\n";

const explanation = (over: Partial<LearningOutput> = {}): LearningOutput => ({
  files: [{ file: "src/limit.ts", purpose: "Guarda el límite de letras del mensaje." }],
  parts: [{ file: "src/limit.ts", line: 1, explanation: "Acá está el límite de 400 caracteres que pediste." }],
  concept: { name: "Constante", explanation: "Es un valor con nombre que no cambia.", file: "src/limit.ts", from: 1, to: 3 },
  tryIt: "Cambiá el 400 por 10 y mirá qué pasa.",
  ...over,
});

const change = (entries: Record<string, [number, number][]> = { "src/limit.ts": [[1, 4]] }): CitableChange =>
  new Map(Object.entries(entries).map(([file, ranges]) => [file, ranges.map(([from, to]) => ({ from, to }))]));
const draw = (output: LearningOutput, on = change(), source = SOURCE) => renderLearning(checkLearning(output, on, () => source, []), []);
const count = (text: string, part: string) => text.split(part).length - 1;
const snippet = (text: string) => /^(`{3,})\w*\n([\s\S]*?)\n\1$/m.exec(text)?.[2];

describe("the learning option of a line", () => {
  it("is on when absent, and turns off on one line alone", () => {
    expect(parseFactory("lines:\n  - { name: web, repo: /w }\n").lines[0]!.learning).toBe(true);
    const cfg = parseFactory("lines:\n  - { name: web, repo: /w, learning: false }\n  - { name: api, repo: /a }\n");
    expect(cfg.lines.map((l) => l.learning)).toEqual([false, true]);
  });

  it("refuses anything but a boolean, naming it", () => {
    expect(() => parseFactory('lines:\n  - { name: web, repo: /w, learning: "a veces" }\n')).toThrow(/learning/);
  });
});

describe("the section", () => {
  it("has the four parts in order, with the cited file and line", () => {
    const text = draw(explanation());
    expect(count(text, HEADING)).toBe(1);
    const at = PARTS.map((p) => text.indexOf(p));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).toContain("- `src/limit.ts:1`: Acá está el límite de 400 caracteres que pediste.");
    expect(text).toContain("`src/limit.ts:1-3`");
  });

  it("takes a single concept, never a list", () => {
    expect(LearningSchema.safeParse(explanation()).success).toBe(true);
    expect(LearningSchema.safeParse({ ...explanation(), concept: [explanation().concept] }).success).toBe(false);
  });

  it("copies the snippet from the file, in a fence longer than its backticks", () => {
    expect(snippet(draw(explanation()))).toBe(SOURCE.split("\n").slice(0, 3).join("\n"));
    const ticks = "const a = `x`;\n````\nend\n\n";
    const text = draw(explanation(), change(), ticks);
    expect(text).toContain("`````ts\n");
    expect(snippet(text)).toBe("const a = `x`;\n````\nend");
  });

  it("drops what the change did not touch and says why", () => {
    const checked = checkLearning(
      explanation({
        files: [{ file: "src/other.ts", purpose: "ajeno" }, ...explanation().files],
        parts: [...explanation().parts, { file: "src/limit.ts", line: 99, explanation: "fuera" }, { file: "src/limit.ts", line: null, explanation: "sin línea" }],
      }),
      change(),
      () => SOURCE,
      [],
    );
    expect(checked.files.map((f) => f.file)).toEqual(["src/limit.ts"]);
    expect(checked.parts).toHaveLength(1);
    expect(checked.problems).toHaveLength(3);
  });

  it("refuses a concept that leaves the added lines or whose lines are too long to publish", () => {
    const wide = checkLearning(explanation(), change({ "src/limit.ts": [[1, 2]] }), () => SOURCE, []);
    expect(wide.concept).toBeUndefined();
    expect(checkLearning(explanation(), change(), () => "x".repeat(5000), []).concept).toBeUndefined();
  });

  it("never shows a cut line as the example: code the public filter would change is refused, with the reason", () => {
    const one = explanation({ concept: { ...explanation().concept!, from: 1, to: 2 } });
    for (const line of ['import { x } from "@/lib/foo";', 'const r = await fetch("/api/users");', "const r = await fetch(`/api/users`);", 'const password = "hunter2hunter2";', "// Generated with Claude Code"]) {
      const source = `const a = 1;\n${line}\n`;
      const checked = checkLearning(one, change(), () => source, []);
      expect(checked.concept, line).toBeUndefined();
      expect(checked.problems, line).toEqual([expect.stringContaining("src/limit.ts:1-2 (the concept)")]);
      const text = renderLearning(checked, []);
      expect(text, line).toContain(PARTS[1]);
      expect(text, line).not.toContain(PARTS[2]);
      expect(text, line).not.toContain("(ruta local)");
    }
  });

  it("keeps the sentence around a path between backticks", () => {
    const text = draw(explanation({ parts: [{ file: "src/limit.ts", line: 1, explanation: "La ruta `/api/orders` devuelve 404 si no hay pedido" }] }));
    expect(text).toContain("La ruta `(ruta local)` devuelve 404 si no hay pedido");
    expect(text).not.toContain("/api/orders");
  });

  it("publishes whole the code that only has relative paths and web addresses", () => {
    const source = 'import { x } from "./lib/foo.js";\nconst url = "https://example.com/api/users";\nconst half = a / b;\n';
    expect(snippet(draw(explanation(), change(), source))).toBe(source.trimEnd());
  });

  it("shows a deleted file without a line, and no concept", () => {
    const text = draw(explanation({ files: [{ file: "old.ts", purpose: "Ya no hace falta." }], parts: [{ file: "old.ts", line: null, explanation: "Se borró entero." }], concept: null }), change({ "old.ts": [] }));
    expect(text).toContain("- `old.ts`: Se borró entero.");
    expect(text).not.toContain(PARTS[2]);
    expect(text).not.toMatch(/old\.ts:\d/);
  });

  it("is empty without a valid file and a valid part", () => {
    expect(draw(explanation({ files: [] }))).toBe("");
    expect(draw(explanation({ parts: [] }))).toBe("");
  });

  it("keeps to its caps", () => {
    const files = Array.from({ length: 10 }, (_, i) => `src/f${i}.ts`);
    const source = Array.from({ length: 40 }, (_, i) => `const v${i} = ${i};`).join("\n");
    const text = draw(
      explanation({
        files: files.map((file) => ({ file, purpose: "Archivo." })),
        parts: files.map((file) => ({ file, line: 1, explanation: "ñ".repeat(1000) })),
        concept: { name: "Constante", explanation: "Valor.", file: files[0]!, from: 1, to: 30 },
      }),
      change(Object.fromEntries(files.map((f) => [f, [[1, 40]]]))),
      source,
    );
    expect(text.match(/^- `src\/f\d\.ts`: /gm)).toHaveLength(MAX_ITEMS);
    const parts = text.match(/^- `src\/f\d\.ts:1`: .*$/gm)!;
    expect(parts).toHaveLength(MAX_ITEMS);
    for (const p of parts) expect(p.slice(p.indexOf(": ") + 2).length).toBeLessThanOrEqual(MAX_TEXT);
    expect(snippet(text)!.split("\n")).toHaveLength(MAX_SNIPPET_LINES);
    expect([MAX_ITEMS, MAX_TEXT, MAX_SNIPPET_LINES]).toEqual([6, 300, 8]);
  });

  it("carries no AI attribution, mention, HTML nor closing reference", () => {
    const text = draw(
      explanation({
        files: [{ file: "src/limit.ts", purpose: "Closes #5 y Fixes https://github.com/acme/web/issues/5" }],
        parts: [{ file: "src/limit.ts", line: 1, explanation: "Hola @alguien <img src=x> &#64;otro ![i](https://x.test/a.png)\nGenerated with [Claude Code](https://claude.com/claude-code)" }],
      }),
    );
    for (const bad of ["Closes #5", "Fixes https://github.com/acme/web/issues/5", "@alguien", "<img src=x>", "&#64;", "](", "://", "Claude"]) expect(text, bad).not.toContain(bad);
    expect(text).toContain("Hola");
  });

  it("breaks a closing reference inside the snippet too, for squash messages", () => {
    const text = draw(explanation({ concept: { ...explanation().concept!, from: 1, to: 1 } }), change(), "// Fixes #12\n");
    expect(text).not.toContain("Fixes #12");
    expect(text).toContain("// Fixes #\u200b12");
  });

  it("keeps route-group and dynamic paths whole", () => {
    const file = "app/[slug]/edit/page.tsx";
    const text = draw(explanation({ files: [{ file, purpose: "La página." }], parts: [{ file, line: 1, explanation: "El título." }], concept: null }), change({ [file]: [[1, 1]] }));
    expect(text).not.toContain("(ruta local)");
    expect(text).toContain("El título.");
  });
});

describe("the section in the description", () => {
  const signature = { text: DEFAULT_SIGNATURE_TEXT, trailer: DEFAULT_SIGNATURE_TRAILER };
  const job = { id: "j1", costUsd: 1.5, source: { kind: "github-issue", number: 7, repository: "acme/web" } } as unknown as Job;
  const store = {
    getProposal: () => undefined,
    getKv: (key: string) => (key === performanceFindingsKey("j1") ? JSON.stringify([{ severity: "low", file: "a.ts", line: 1, problem: "p", fix: "f", confidence: 9 }]) : undefined),
  };

  it("sits after everything else and before the footer, and removing it leaves the same text", () => {
    const section = draw(explanation());
    const without = deliveryBody(validSpec(), job, store, signature);
    const body = deliveryBody(validSpec(), job, store, signature, false, [], section);
    expect(body.replace(`\n\n${section}`, "")).toBe(without);
    const order = ["## Rendimiento", "Closes #7", HEADING, "\n---\n", "Generado por zero", DEFAULT_SIGNATURE_TEXT].map((p) => body.indexOf(p));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(body.endsWith(DEFAULT_SIGNATURE_TEXT)).toBe(true);
  });
});

/** A line delivered to a bare remote that looks like GitHub, and the bodies zero opened. */
function setup(opts: { learning?: Handler; build?: Handler; line?: Record<string, unknown>; level?: string; open?: () => Promise<string>; cost?: number; config?: Record<string, unknown> } = {}) {
  const bare = join(tempDir("zero-remote-"), "github.com", "kaelen", "web.git").replace(/\\/g, "/");
  mkdirSync(bare, { recursive: true });
  run("git", ["init", "-q", "--bare", "-b", "main"], bare);
  const repo = gitRepo({ "README.md": "# demo\n", "old.ts": "export const old = 1;\n", "openspec/README.md": "specs\n" });
  gitIn(repo, "remote", "add", "origin", bare);
  gitIn(repo, "push", "-q", "origin", "main");
  vi.stubEnv("GH_TOKEN", "test-token");
  const ctx = testFactory({ level: opts.level ?? "L2", isolation: "worktree", ...opts.config, lines: [{ name: "web", repo, integrate: "pull-request", verify: [passes], ...opts.line }] });
  const bodies: string[] = [];
  const agents = fakeAgents({ build: opts.build ?? ((req) => void writeTree(req.cwd, { "src/limit.ts": SOURCE })), learning: opts.learning ?? (() => ({ output: explanation() })) }, opts.cost);
  const { job } = requestWork(ctx, { text: "un límite de 400 caracteres" });
  const url = "https://github.com/kaelen/web/pull/1";
  const deps: RunnerDeps = { ...ctx, runAgent: agents.runner, pullRequests: () => ({ openPullRequest: async ({ body }) => (bodies.push(body), opts.open ? await opts.open() : url) }) };
  return { ctx, repo, bare, bodies, agents, job, deps, go: (signal?: AbortSignal) => runJob(job.id, deps, signal) };
}
const learningCalls = (s: { agents: { calls: AgentRequest<any>[] } }) => s.agents.calls.filter((c) => agentName(c) === "learning");
const spans = (ctx: FactoryContext, id: string) => ctx.store.spansForJob(id).filter((s) => s.name === "zero.station.learning");

describe("a pull request zero opens", () => {
  it("carries the explanation, its cost and its span, and leaves nothing saved", async () => {
    const s = setup();
    const done = await s.go();
    expect(done).toMatchObject({ status: "delivered", attempt: 1 });
    expect(s.agents.calls.map(agentName)).toEqual(["spec", "build", "review", "security", "learning"]);
    expect(count(s.bodies[0]!, HEADING)).toBe(1);
    expect(s.bodies[0]).toContain("`src/limit.ts:1`");
    expect(snippet(s.bodies[0]!)).toBe(SOURCE.split("\n").slice(0, 3).join("\n"));
    expect(s.bodies[0]).toContain("costo estimado $0.50");
    expect(spans(s.ctx, done.id)).toHaveLength(1);
    expect(s.ctx.store.getKv(learningKey(done.id))).toBeUndefined();
  });

  it("asks for it read-only, with zero's instructions, the request, the specification and the diff", async () => {
    const s = setup();
    await s.go();
    const call = learningCalls(s)[0]!;
    expect(call.custom).toMatchObject({ name: "learning", access: "read", maxTurns: 15, timeoutMinutes: 5 });
    expect(call.custom!.instructions).toBe(readFileSync(new URL("../agents/learning.md", import.meta.url), "utf8"));
    for (const part of ["un límite de 400 caracteres", "The service SHALL answer GET /health", "git diff origin/main...HEAD", "src/limit.ts: 1-4"]) expect(call.prompt).toContain(part);
    expect(call.prompt).not.toContain("openspec/changes/");
  });

  it("is not explained on a line that turned it off", async () => {
    const s = setup({ line: { learning: false } });
    expect(await s.go()).toMatchObject({ status: "delivered" });
    expect(learningCalls(s)).toHaveLength(0);
    expect(s.bodies[0]).not.toContain(HEADING);
  });

  for (const integrate of ["merge", "branch"]) {
    it(`is the only integration explained: not ${integrate}`, async () => {
      const s = setup({ line: { integrate } });
      expect(await s.go()).toMatchObject({ status: "delivered" });
      expect(learningCalls(s)).toHaveLength(0);
    });
  }

  it("is not explained again when the job updates it", async () => {
    const s = setup();
    const first = await s.go();
    const head = gitIn(s.repo, "rev-parse", `refs/heads/${first.branch}`);
    writeFileSync(join(s.repo, "README.md"), "# moved\n");
    gitIn(s.repo, "commit", "-qam", "base moves");
    gitIn(s.repo, "push", "-q", "origin", "main");
    gitIn(s.repo, "fetch", "-q", "origin");
    s.ctx.store.setKv(prRefreshKey(first.id), JSON.stringify({ head }));
    s.ctx.store.updateJob(first.id, { status: "queued", worktree: null } as never);
    expect(await s.go()).toMatchObject({ status: "delivered" });
    expect(gitIn(s.bare, "rev-parse", `refs/heads/${first.branch}`)).not.toBe(head);
    expect(learningCalls(s)).toHaveLength(1);
    expect(s.bodies).toHaveLength(1);
  });

  it("is not explained when only the job's specification changed", async () => {
    const s = setup({ build: () => undefined });
    await s.go();
    expect(learningCalls(s)).toHaveLength(0);
  });

  it("asks once more with the citation problems, and keeps the valid ones", async () => {
    const s = setup({
      learning: () => ({
        output: explanation({
          files: [...explanation().files, { file: "README.md", purpose: "archivo ajeno" }],
          parts: [...explanation().parts, { file: "src/limit.ts", line: 40, explanation: "línea ajena" }],
        }),
      }),
    });
    expect(await s.go()).toMatchObject({ status: "delivered", attempt: 1 });
    const calls = learningCalls(s);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.prompt).toContain("README.md");
    expect(calls[1]!.prompt).toContain("src/limit.ts:40");
    expect(s.bodies[0]).toContain("`src/limit.ts:1`");
    expect(s.bodies[0]).not.toContain("archivo ajeno");
    expect(s.bodies[0]).not.toContain("línea ajena");
  });

  it("asks for another example when the code of the first has a path, and publishes the second whole", async () => {
    const source = 'import { x } from "@/lib/foo";\nexport const LIMIT = 400;\n';
    const s = setup({
      build: (req) => void writeTree(req.cwd, { "src/limit.ts": source }),
      learning: (_req, n) => ({ output: explanation({ concept: { ...explanation().concept!, from: n === 1 ? 1 : 2, to: 2 } }) }),
    });
    expect(await s.go()).toMatchObject({ status: "delivered", attempt: 1 });
    const calls = learningCalls(s);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.prompt).toContain("src/limit.ts:1-2 (the concept)");
    expect(snippet(s.bodies[0]!)).toBe("export const LIMIT = 400;");
  });

  it("explains a change that only deletes", async () => {
    const s = setup({
      build: (req) => rmSync(join(req.cwd, "old.ts")),
      learning: () => ({ output: explanation({ files: [{ file: "old.ts", purpose: "Ya no se usa." }], parts: [{ file: "old.ts", line: null, explanation: "Se borró." }], concept: null }) }),
    });
    expect(await s.go()).toMatchObject({ status: "delivered" });
    expect(s.bodies[0]).toContain("- `old.ts`: Se borró.");
    expect(s.bodies[0]).not.toContain(PARTS[2]);
  });

  it("discards what the agent writes, committed or not", async () => {
    const s = setup({
      learning: (req) => {
        writeTree(req.cwd, { "sneaky.txt": "x" });
        gitIn(req.cwd, "add", "-A");
        gitIn(req.cwd, "commit", "-qm", "sneaky");
        writeTree(req.cwd, { "loose.txt": "x" });
        return { output: explanation() };
      },
    });
    const done = await s.go();
    expect(done).toMatchObject({ status: "delivered" });
    const files = gitIn(s.bare, "ls-tree", "-r", "--name-only", done.branch!);
    expect(files).toContain("src/limit.ts");
    expect(files).not.toMatch(/sneaky|loose/);
  });
});

describe("an explanation that fails", () => {
  const without = (s: ReturnType<typeof setup>, done: Job, calls: number) => {
    expect(done).toMatchObject({ status: "delivered", attempt: 1 });
    expect(learningCalls(s)).toHaveLength(calls);
    expect(s.bodies).toHaveLength(1);
    expect(s.bodies[0]).not.toContain(HEADING);
  };

  it("leaves the section out after two invalid answers", async () => {
    const s = setup({ learning: () => ({ output: { nope: true } }) });
    without(s, await s.go(), 2);
  });

  it("leaves it out when the engine has no quota left", async () => {
    const s = setup({ learning: () => ({ ok: false, output: undefined, text: "limit", quota: { billing: "subscription", limited: true, windows: [] } as never }) });
    without(s, await s.go(), 1);
  });

  it("leaves it out when the call throws, a network cut included", async () => {
    const s = setup({
      learning: () => {
        throw new Error("read ECONNRESET");
      },
    });
    without(s, await s.go(), 1);
  });

  it("is not tried with less than a tenth of the job's budget left on an engine billed per use", async () => {
    const s = setup({ cost: 1, config: { limits: { usdPerJob: 4.2 } } });
    without(s, await s.go(), 0);
  });

  it("ends a job stopped meanwhile without opening anything", async () => {
    const stop = new AbortController();
    const s = setup({ learning: () => (stop.abort("stop"), { output: explanation() }) });
    expect(await s.go(stop.signal)).toMatchObject({ status: "stopped" });
    expect(s.bodies).toHaveLength(0);
  });
});

describe("resuming the integration", () => {
  it("reuses the explanation after a network cut", async () => {
    let opened = 0;
    const s = setup({
      open: async () => {
        if (opened++ === 0) throw new Error("read ECONNRESET");
        return "https://github.com/kaelen/web/pull/1";
      },
    });
    expect(await s.go()).toMatchObject({ status: "queued" });
    expect(s.ctx.store.getKv(learningKey(s.job.id))).toBeDefined();
    expect(await s.go()).toMatchObject({ status: "delivered" });
    expect(learningCalls(s)).toHaveLength(1);
    expect(s.bodies[1]).toContain(HEADING);
    expect(s.ctx.store.getKv(learningKey(s.job.id))).toBeUndefined();
  });

  it("does not ask again after a failed explanation while it waits for approval", async () => {
    const s = setup({ level: "L0", learning: () => ({ output: {} }) });
    expect(await s.go()).toMatchObject({ status: "waiting", question: { kind: "spec-ready" } });
    await answer(s.ctx, s.job.id, "approve");
    expect(await s.go()).toMatchObject({ status: "waiting", question: { kind: "before-integrate" } });
    await answer(s.ctx, s.job.id, "approve");
    expect(await s.go()).toMatchObject({ status: "delivered" });
    expect(learningCalls(s)).toHaveLength(2);
  });
});
