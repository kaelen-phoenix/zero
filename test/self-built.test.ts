import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { badge, countSelfBuilt } from "../scripts/self-built.mjs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const pr = (ref: string, merged: boolean) => ({ head: { ref }, merged_at: merged ? "2026-01-01T00:00:00Z" : null });

describe("self-built count", () => {
  it("asks the closed pull requests of the repository with the token", async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const fake = (async (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, headers: init.headers });
      return { ok: true, status: 200, json: async () => [] };
    }) as unknown as typeof fetch;
    expect(await countSelfBuilt("me/zero", "t", fake)).toEqual({ zero: 0, total: 0 });
    expect(calls[0]!.url).toContain("/repos/me/zero/pulls?state=closed");
    expect(calls[0]!.headers.authorization).toBe("Bearer t");
  });

  it("outputs 3 of 4 and a valid endpoint document", async () => {
    const prs = [pr("zero/a", true), pr("zero/b", true), pr("zero/c", true), pr("main-fix", true), pr("zero/d", false)];
    const fake = (async () => ({ ok: true, status: 200, json: async () => prs })) as unknown as typeof fetch;
    const counts = await countSelfBuilt("me/zero", undefined, fake);
    expect(counts).toEqual({ zero: 3, total: 4 });
    const doc = badge(counts);
    expect(doc).toMatchObject({ schemaVersion: 1, message: "3 of 4" });
    expect(typeof doc.label).toBe("string");
    expect(typeof doc.color).toBe("string");
  });

  it("walks every full page", async () => {
    const full = Array.from({ length: 100 }, () => pr("zero/x", true));
    const fake = (async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => (new URL(url).searchParams.get("page") === "1" ? full : [pr("other", true)]),
    })) as unknown as typeof fetch;
    expect(await countSelfBuilt("me/zero", undefined, fake)).toEqual({ zero: 100, total: 101 });
  });
});

describe("self-built workflow template", () => {
  const wf = read("scripts/self-built.workflow.yml");

  it("runs weekly and by hand with only GITHUB_TOKEN, and never pushes to main", () => {
    expect(wf).toMatch(/schedule:\s*\n\s*- cron:/);
    expect(wf).toContain("workflow_dispatch:");
    expect(wf).toContain("contents: write");
    expect(wf).toContain("pull-requests: read");
    const secrets = [...wf.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]);
    expect(secrets.length).toBeGreaterThan(0);
    expect(new Set(secrets)).toEqual(new Set(["GITHUB_TOKEN"]));
    expect(wf).toContain("git push origin badges");
    expect(wf).not.toMatch(/push origin (main|HEAD)/);
  });

  it("leaves the demo out of ci.yml", () => {
    expect(read(".github/workflows/ci.yml")).not.toContain("vhs");
  });
});

describe("demo tape", () => {
  const tape = read("docs/demo/zero.tape");

  it("shows the request, the status and the merged pull request", () => {
    expect(tape).toMatch(/^Output docs\/demo\//m);
    expect(tape).toContain("zero request");
    expect(tape).toContain("zero status");
    expect(tape).toMatch(/merged/);
  });

  it("lasts between 30 and 60 seconds", () => {
    const speed = Number(/^Set TypingSpeed (\d+)ms/m.exec(tape)![1]) / 1000;
    let seconds = 0;
    for (const line of tape.split("\n")) {
      const sleep = /^Sleep (\d+(?:\.\d+)?)(ms|s)$/.exec(line);
      if (sleep) seconds += Number(sleep[1]) / (sleep[2] === "ms" ? 1000 : 1);
      const type = /^Type "(.*)"$/.exec(line);
      if (type) seconds += type[1]!.length * speed;
    }
    expect(seconds).toBeGreaterThanOrEqual(30);
    expect(seconds).toBeLessThanOrEqual(60);
  });
});
