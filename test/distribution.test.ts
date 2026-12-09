import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { installFolder, versionText } from "../src/self-update.js";
import { gitRepo, tempDir } from "./helpers.js";

interface PackageJson {
  name: string;
  version: string;
  private?: boolean;
  bin: Record<string, string>;
  engines: { node: string };
  repository: { url: string };
  homepage: string;
  keywords: string[];
  mcpName: string;
  scripts: Record<string, string>;
}

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as PackageJson;

describe("npm package", () => {
  it("declares what a publishable package needs", () => {
    expect(pkg.private ?? false).toBe(false);
    expect(["zero-in-the-loop", "@zerointheloop/zero"]).toContain(pkg.name);
    expect(pkg.bin.zero).toBe("dist/cli.js");
    expect(pkg.engines.node).toBe(">=22");
    expect(pkg.mcpName).toBe("io.github.kaelen-phoenix/zero");
    expect(pkg.repository.url).toMatch(/github\.com\/kaelen-phoenix\/zero(\.git)?$/);
    expect(pkg.homepage).toBe("https://zerointheloop.com");
    expect(pkg.keywords.length).toBeGreaterThan(0);
    expect(pkg.scripts.prepack).toContain("npm run build");
    expect(pkg.scripts.prepare).toBeUndefined();
  });

  it("packs only what zero needs at run time", () => {
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    const r = spawnSync(npm, ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8", shell: process.platform === "win32", windowsHide: true });
    expect(r.status, r.stderr).toBe(0);
    const files = (JSON.parse(r.stdout) as { files: { path: string }[] }[])[0]!.files.map((f) => f.path.replaceAll("\\", "/"));
    const top = new Set(["package.json", "README.md", "README.es.md", "LICENSE", "TRADEMARK.md"]);
    const outside = files.filter((f) => !top.has(f) && !/^(dist|agents|skills|box)\//.test(f));
    expect(outside).toEqual([]);
    expect(files).toContain("agents/build.md");
    expect(files).toContain("box/Dockerfile");
  }, 60_000);
});

describe("version of the installed command", () => {
  it.skipIf(process.platform === "win32")("follows the bin symlink to the real package", () => {
    const root = tempDir();
    const pkgDir = join(root, "pkg");
    mkdirSync(join(pkgDir, "dist"), { recursive: true });
    writeFileSync(join(pkgDir, "package.json"), JSON.stringify({ version: "9.9.9" }));
    writeFileSync(join(pkgDir, "dist", "cli.js"), "");
    mkdirSync(join(root, "bin"));
    symlinkSync(join(pkgDir, "dist", "cli.js"), join(root, "bin", "zero"));
    const install = installFolder(join(root, "bin", "zero"));
    expect(versionText(install).startsWith("zero 9.9.9")).toBe(true);
    expect(install).toBe(realpathSync(pkgDir));
  });

  it("adds no commit of a repository that only encloses the install folder", () => {
    const repo = gitRepo();
    const install = join(repo, "node_modules", "zero-in-the-loop");
    mkdirSync(install, { recursive: true });
    writeFileSync(join(install, "package.json"), JSON.stringify({ version: "1.2.3" }));
    expect(versionText(install)).toBe("zero 1.2.3");
  });

  it("adds the commit of a cloned copy", () => {
    const repo = gitRepo({ "package.json": JSON.stringify({ version: "4.5.6" }) });
    const commit = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repo, encoding: "utf8" }).stdout.trim();
    expect(versionText(repo)).toBe(`zero 4.5.6 (${commit})`);
  });
});
