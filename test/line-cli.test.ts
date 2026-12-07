import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { cleanup, gitRepo, testFactory } from "./helpers.js";

afterEach(cleanup);

const cli = (args: string[], home: string) =>
  spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], { encoding: "utf8", env: { ...process.env, ZERO_HOME: home }, input: "" });

describe("zero line (CLI)", { timeout: 120_000 }, () => {
  it("pauses, resumes, archives, restores and removes a line", () => {
    const ctx = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    const lineNames = (key: "lines" | "archivedLines"): string[] => {
      const doc = parse(readFileSync(ctx.home.config, "utf8")) as Record<string, { name: string }[] | undefined>;
      return (doc[key] ?? []).map((l) => l.name);
    };

    const paused = cli(["line", "pause", "demo"], ctx.home.root);
    expect(paused.status, paused.stderr).toBe(0);
    expect(paused.stdout).toContain("en pausa");
    expect(ctx.store.getKv("line-paused:demo")).toBeDefined();

    const resumed = cli(["line", "resume", "demo"], ctx.home.root);
    expect(resumed.status, resumed.stderr).toBe(0);
    expect(resumed.stdout).toContain("reanudada");
    expect(ctx.store.getKv("line-paused:demo")).toBeUndefined();

    const archived = cli(["line", "archive", "demo"], ctx.home.root);
    expect(archived.status, archived.stderr).toBe(0);
    expect(lineNames("lines")).not.toContain("demo");
    expect(lineNames("archivedLines")).toContain("demo");

    const restored = cli(["line", "restore", "demo"], ctx.home.root);
    expect(restored.status, restored.stderr).toBe(0);
    expect(lineNames("lines")).toContain("demo");
    expect(lineNames("archivedLines")).not.toContain("demo");

    const removed = cli(["line", "remove", "demo", "-y"], ctx.home.root);
    expect(removed.status, removed.stderr).toBe(0);
    expect(lineNames("lines")).not.toContain("demo");
    expect(lineNames("archivedLines")).not.toContain("demo");
  });

  it("prints the help with code 2 on bad usage", () => {
    const ctx = testFactory({ lines: [{ name: "demo", repo: gitRepo() }] });
    expect(cli(["line", "pause"], ctx.home.root).status).toBe(2);
    expect(cli(["line", "foo", "demo"], ctx.home.root).status).toBe(2);
    expect(ctx.store.getKv("line-paused:demo")).toBeUndefined();
  });
});
