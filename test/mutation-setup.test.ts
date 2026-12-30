import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { configDefaults } from "vitest/config";
import { parseFactory } from "../src/config.js";
import vitestConfig from "../vitest.config.js";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const json = <T>(path: string) => JSON.parse(read(path)) as T;

// Only the setup is checked: a real Stryker run is too slow for the suite.
describe("the repository's own mutation testing setup", () => {
  const pkg = json<{ scripts: Record<string, string>; dependencies: Record<string, string>; devDependencies: Record<string, string> }>("package.json");

  it("pins both Stryker packages to the same exact version, 10.1.1 or later", () => {
    const lock = json<{ packages: Record<string, { version?: string }> }>("package-lock.json");
    const names = ["@stryker-mutator/core", "@stryker-mutator/vitest-runner"];
    for (const name of names) {
      const version = pkg.devDependencies[name];
      expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
      expect(version!.localeCompare("10.1.1", "en", { numeric: true }), name).toBeGreaterThanOrEqual(0);
      expect(lock.packages[`node_modules/${name}`]?.version, name).toBe(version);
      expect(pkg.dependencies, name).not.toHaveProperty([name]);
    }
    expect(pkg.devDependencies[names[0]!]).toBe(pkg.devDependencies[names[1]!]);
  });

  it("configures Stryker for the factory machine and writes the report the line reads", () => {
    const config = json<Record<string, any>>("stryker.config.json");
    const line = parseFactory('version: 1\nlines:\n  - name: zero\n    repo: /tmp/zero\n    checkMutation: { command: "npx stryker run --mutate {mutate}" }\n').lines[0]!;
    expect(config.testRunner).toBe("vitest");
    expect(config.reporters).toContain("json");
    expect(config.jsonReporter.fileName).toBe(line.checkMutation!.report);
    expect(config.incremental ?? false).toBe(false);
    expect([1, 2]).toContain(config.concurrency);
    expect(config.timeoutMS).toBeGreaterThan(5000);
    expect(config.dryRunTimeoutMinutes).toBeGreaterThan(5);
  });

  it("has the mutation script", () => {
    expect(pkg.scripts.mutation).toBe("stryker run");
  });

  it("keeps the report and a leftover sandbox out of commits and test runs", () => {
    const ignored = read(".gitignore").split(/\r?\n/);
    expect(ignored).toContain("reports/");
    expect(ignored).toContain(".stryker-tmp/");
    expect(vitestConfig.test?.exclude).toEqual(expect.arrayContaining([...configDefaults.exclude, ".stryker-tmp/**"]));
  });
});
