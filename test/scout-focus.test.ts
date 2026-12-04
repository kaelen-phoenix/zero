import { afterEach, describe, expect, it } from "vitest";
import { REVIEWED_PATHS_IN_PROMPT, SCOUT_FOCUSES, SCOUT_NIGHTS_KEPT, scoutFocusKey, scoutLine, scoutPass } from "../src/line/scout.js";
import { cleanup, fakeAgents, gitRepo, testFactory } from "./helpers.js";

afterEach(cleanup);

const day = (d: number) => new Date(2026, 9, d, 3);
const idea = (title: string, over: Record<string, unknown> = {}) => ({ title, why: "falla seguido", change: "agregar tests", estimatedUsd: 0.5, paths: ["test/x.test.ts"], needsNewCredentials: false, ...over });

function factory(lines = ["tienda"]) {
  let clock = day(1);
  const ctx = testFactory({ isolation: "worktree", lines: lines.map((name) => ({ name, repo: gitRepo() })) }, () => clock);
  return { ctx, set: (d: Date) => (clock = d) };
}

/** The text of the prompt's `## heading` section, up to the next section. */
const section = (prompt: string, heading: string) => {
  const from = prompt.indexOf(`## ${heading}`);
  expect(from).toBeGreaterThanOrEqual(0);
  const next = prompt.indexOf("\n## ", from + 3);
  return prompt.slice(from, next < 0 ? undefined : next);
};
const focusOf = (prompt: string) => SCOUT_FOCUSES.find((f) => section(prompt, "Focus for tonight").includes(f.text))?.id;

/** Scouts `ctx` on days 1..n, one pass a day. */
async function nights(f: ReturnType<typeof factory>, runner: Parameters<typeof scoutPass>[1], from: number, n: number) {
  for (let d = from; d < from + n; d++) {
    f.set(day(d));
    await scoutPass(f.ctx, runner, day(d));
  }
}

describe("scout focus rotation", () => {
  it("starts with untested code and advances once per valid run, wrapping after the fifth", async () => {
    const f = factory();
    const agents = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
    await nights(f, agents.runner, 1, SCOUT_FOCUSES.length + 1);
    expect(agents.calls.map((c) => focusOf(c.prompt))).toEqual([...SCOUT_FOCUSES.map((x) => x.id), "untested"]);
  });

  it("wraps from a stored user-experience back to untested code", async () => {
    const f = factory();
    f.ctx.store.setKv(scoutFocusKey("tienda"), JSON.stringify({ last: "user-experience", nights: [] }));
    const agents = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
    await scoutPass(f.ctx, agents.runner, day(1));
    expect(focusOf(agents.calls[0]!.prompt)).toBe("untested");
  });

  it("rotates each line on its own", async () => {
    const f = factory(["tienda", "blog"]);
    f.ctx.store.setKv(scoutFocusKey("blog"), JSON.stringify({ last: "performance", nights: [] }));
    const agents = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
    await scoutPass(f.ctx, agents.runner, day(1));
    expect(agents.calls.map((c) => [c.line, focusOf(c.prompt)])).toEqual([
      ["tienda", "untested"],
      ["blog", "simplification"],
    ]);
  });

  it("puts the focus after the digest, with failures first", async () => {
    const f = factory();
    const agents = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
    await scoutPass(f.ctx, agents.runner, day(1));
    const prompt = agents.calls[0]!.prompt;
    expect(prompt.indexOf("## Digest of the last 30 days")).toBeLessThan(prompt.indexOf("## Focus for tonight"));
    expect(prompt.indexOf("## Focus for tonight")).toBeLessThan(prompt.indexOf("## Constraints"));
    expect(section(prompt, "Focus for tonight")).toContain(SCOUT_FOCUSES[0].text);
    expect(section(prompt, "Focus for tonight")).toMatch(/Failures and problems shown by the digest and the townhall come before this focus/);
  });
});

describe("areas already reviewed", () => {
  it("lists the accepted proposals' paths of earlier nights, never the filtered ones", async () => {
    const f = factory();
    const agents = fakeAgents({
      scout: (_req, n) =>
        n === 1
          ?{ output: { proposals: [idea("Cubrir foo", { paths: ["./src/foo.ts"] }), idea("Nueva API", { paths: ["src/secret.ts"], needsNewCredentials: true })] } }
          : { output: { proposals: [] } },
    });
    await nights(f, agents.runner, 1, 2);
    expect(section(agents.calls[0]!.prompt, "Areas already reviewed")).toContain("(none)");
    const second = section(agents.calls[1]!.prompt, "Areas already reviewed");
    expect(second).toContain("- src/foo.ts");
    expect(second).not.toContain("src/secret.ts");
    expect(second).not.toContain("(none)");
  });

  it("forgets the paths of runs older than the last seven", async () => {
    const f = factory();
    const agents = fakeAgents({
      scout: (_req, n) => ({ output: { proposals: [idea(`Idea ${n}`, { paths: [n === 1 ? "src/old.ts" : `src/n${n}.ts`] })] } }),
    });
    await nights(f, agents.runner, 1, SCOUT_NIGHTS_KEPT + 1);
    expect(agents.calls[SCOUT_NIGHTS_KEPT]!.prompt).toContain("src/old.ts");
    await nights(f, agents.runner, SCOUT_NIGHTS_KEPT + 2, 1);
    const last = section(agents.calls[SCOUT_NIGHTS_KEPT + 1]!.prompt, "Areas already reviewed");
    expect(last).not.toContain("src/old.ts");
    expect(last.indexOf("src/n8.ts")).toBeLessThan(last.indexOf("src/n2.ts"));
  });

  it("shows at most fifty paths", async () => {
    const f = factory();
    const paths = Array.from({ length: REVIEWED_PATHS_IN_PROMPT + 10 }, (_, i) => `src/p${i}.ts`);
    f.ctx.store.setKv(scoutFocusKey("tienda"), JSON.stringify({ last: "untested", nights: [{ at: day(1).toISOString(), paths }] }));
    const agents = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
    await scoutPass(f.ctx, agents.runner, day(2));
    const listed = section(agents.calls[0]!.prompt, "Areas already reviewed").split("\n").filter((l) => l.startsWith("- "));
    expect(listed).toHaveLength(REVIEWED_PATHS_IN_PROMPT);
  });
});

describe("the focus record", () => {
  it("a failed or thrown run leaves it unwritten and the focus the same", async () => {
    for (const fail of [() => ({ ok: false, text: "boom" }), () => { throw new Error("boom"); }]) {
      const f = factory();
      let first = true;
      const agents = fakeAgents({
        scout: () => {
          if (first) {
            first = false;
            return fail() as never;
          }
          return { output: { proposals: [] } };
        },
      });
      await scoutPass(f.ctx, agents.runner, day(1));
      expect(f.ctx.store.getKv(scoutFocusKey("tienda"))).toBeUndefined();
      f.set(day(2));
      await scoutPass(f.ctx, agents.runner, day(2));
      expect(agents.calls.map((c) => focusOf(c.prompt))).toEqual(["untested", "untested"]);
      expect(JSON.parse(f.ctx.store.getKv(scoutFocusKey("tienda"))!)).toMatchObject({ last: "untested" });
    }
  });

  it("a pending-cap skip leaves it unchanged", async () => {
    const f = factory();
    const before = JSON.stringify({ last: "performance", nights: [{ at: day(1).toISOString(), paths: ["src/a.ts"] }] });
    f.ctx.store.setKv(scoutFocusKey("tienda"), before);
    for (let i = 0; i < 10; i++) f.ctx.store.createProposal({ ...idea(`Pendiente ${i}`), line: "tienda" });
    const agents = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
    await scoutLine(f.ctx, f.ctx.config.lines[0]!, agents.runner, day(2));
    expect(agents.calls).toHaveLength(0);
    expect(f.ctx.store.getKv(scoutFocusKey("tienda"))).toBe(before);
  });

  it("garbage falls back to the first focus and is overwritten", async () => {
    for (const garbage of ["not json", JSON.stringify({ last: "nada", nights: [] }), JSON.stringify({ last: 3 })]) {
      const f = factory();
      f.ctx.store.setKv(scoutFocusKey("tienda"), garbage);
      const agents = fakeAgents({ scout: () => ({ output: { proposals: [] } }) });
      await scoutPass(f.ctx, agents.runner, day(1));
      expect(agents.calls).toHaveLength(1);
      expect(focusOf(agents.calls[0]!.prompt)).toBe("untested");
      expect(section(agents.calls[0]!.prompt, "Areas already reviewed")).toContain("(none)");
      expect(JSON.parse(f.ctx.store.getKv(scoutFocusKey("tienda"))!)).toEqual({ last: "untested", nights: [{ at: day(1).toISOString(), paths: [] }] });
    }
  });
});
