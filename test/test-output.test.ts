import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import config from "../vitest.config.js";

const vitestCli = fileURLToPath(new URL("../node_modules/vitest/vitest.mjs", import.meta.url));

// The markers are joined at run time, so the code frame of the failure cannot print them from the source.
const fixture = `
it("the passing case", () => {
  console.log(["marker", "of", "passing"].join("-"));
});
it("the failing case", () => {
  console.log(["marker", "of", "failing"].join("-"));
  expect(1).toBe(2);
});
`;

function run(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, args, { env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: undefined } }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr });
    });
  });
}

describe("console output of the test run", () => {
  let dir: string | undefined;

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("is configured to show only the logs of failing tests", () => {
    expect(config.test?.silent).toBe("passed-only");
  });

  it("prints the log of the failing test and not the one of the passing test", async () => {
    dir = mkdtempSync(join(tmpdir(), "zero-test-output-"));
    writeFileSync(join(dir, "fixture.test.js"), fixture);
    const { code, output } = await run([vitestCli, "run", "--root", dir, "--globals", `--silent=${String(config.test?.silent)}`, "--reporter=default"]);
    expect(output).toContain("marker-of-failing");
    expect(output).toContain("the failing case");
    expect(output).not.toContain("marker-of-passing");
    expect(code).not.toBe(0);
  });
});
