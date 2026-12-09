import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { proxyEnv } from "../src/box/run.js";
import { dropNodeWarnings } from "../src/nodeWarnings.js";

const FLAG = "--disable-warning=UNDICI-EHPA";
const WARNING = "(node:8) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.\n(Use `node --trace-warnings ...` to show where the warning was created)\n";

describe("proxyEnv NODE_OPTIONS", () => {
  it("silences only UNDICI-EHPA", () => {
    const args = proxyEnv("http://gate:3128", undefined);
    expect(args).toContain(`NODE_OPTIONS=${FLAG}`);
    expect(args.join(" ")).not.toContain("NODE_NO_WARNINGS");
    expect(args.join(" ")).not.toContain("--no-warnings");
  });
  it("appends to an existing value", () => {
    expect(proxyEnv("http://gate:3128", "--max-old-space-size=512")).toContain(`NODE_OPTIONS=--max-old-space-size=512 ${FLAG}`);
  });
  it("does not repeat the flag", () => {
    const args = proxyEnv("http://gate:3128", `${FLAG} --max-old-space-size=512`);
    expect(args.filter((a) => a.startsWith("NODE_OPTIONS="))).toEqual([`NODE_OPTIONS=${FLAG} --max-old-space-size=512`]);
  });
});

describe("child node processes under the test config", () => {
  it("do not print the proxy agent warning", () => {
    const r = spawnSync(process.execPath, ["-e", "fetch('http://localhost:1').catch(()=>{})"], { env: { ...process.env, NODE_USE_ENV_PROXY: "1" }, encoding: "utf8" });
    expect(r.stderr).not.toContain("UNDICI-EHPA");
  });
});

describe("dropNodeWarnings", () => {
  it("keeps the real error", () => {
    const out = dropNodeWarnings(`${WARNING}npm error code EUSAGE\n`);
    expect(out).toContain("npm error code EUSAGE");
    expect(out).not.toContain("UNDICI-EHPA");
    expect(out).not.toContain("trace-warnings");
  });
  it("leaves output without warnings unchanged", () => {
    expect(dropNodeWarnings("a\nb (node:1) c\n")).toBe("a\nb (node:1) c\n");
  });
  it("cuts only real lines from the end", () => {
    const real = "error line\n".repeat(300);
    const cut = dropNodeWarnings(WARNING + real).slice(-2000);
    expect(cut).not.toContain("Warning");
    expect(cut).toBe(real.slice(-2000));
  });
});
