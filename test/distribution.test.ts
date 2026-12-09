import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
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

interface ServerJson {
  $schema: string;
  name: string;
  description: string;
  version: string;
  repository: { url: string; source: string };
  packages: { registryType: string; identifier: string; version: string; transport: { type: string }; packageArguments: { type: string; value: string }[] }[];
}

describe("MCP registry", () => {
  const server = JSON.parse(readFileSync("server.json", "utf8")) as ServerJson;

  it("describes the npm package of this version", () => {
    expect(server.$schema).toMatch(/^https:\/\/static\.modelcontextprotocol\.io\/schemas\/\d{4}-\d{2}-\d{2}\/server\.schema\.json$/);
    expect(server.name).toBe("io.github.kaelen-phoenix/zero");
    expect(server.name).toBe(pkg.mcpName);
    expect(server.version).toBe(pkg.version);
    expect(server.repository).toEqual({ url: "https://github.com/kaelen-phoenix/zero", source: "github" });
    expect(server.packages).toHaveLength(1);
    const npm = server.packages[0]!;
    expect(npm.registryType).toBe("npm");
    expect(npm.identifier).toBe(pkg.name);
    expect(npm.version).toBe(pkg.version);
    expect(npm.transport.type).toBe("stdio");
    expect(npm.packageArguments).toEqual([{ type: "positional", value: "mcp" }]);
  });

  it("has a short description that names no vendor or client", () => {
    expect(server.description.length).toBeGreaterThan(0);
    expect(server.description.length).toBeLessThanOrEqual(100);
    expect(server.description).not.toMatch(/claude|anthropic|codex|openai|opencode|cursor/i);
  });
});

interface Workflow {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  jobs: Record<string, { needs?: string | string[]; steps: { run?: string; uses?: string }[] }>;
}

const workflow = (name: string) => {
  const text = readFileSync(join(".github", "workflows", name), "utf8");
  return { text, parsed: parse(text) as Workflow };
};

describe("publish workflow", () => {
  const { text, parsed } = workflow("publish.yml");
  const runs = (job: string) => parsed.jobs[job]!.steps.map((s) => s.run ?? "").join("\n");

  it("runs only by hand or on a version tag", () => {
    expect(Object.keys(parsed.on).sort()).toEqual(["push", "workflow_dispatch"]);
    const push = parsed.on.push as Record<string, unknown>;
    expect(push.tags).toEqual(["v*.*.*"]);
    expect(push.branches).toBeUndefined();
    expect(push["branches-ignore"]).toBeUndefined();
  });

  it("publishes to npm with provenance and to the MCP registry through OIDC, without token secrets", () => {
    expect(parsed.permissions?.["id-token"]).toBe("write");
    expect(text).toContain("id-token: write");
    expect(runs("npm")).toContain("npm publish --provenance --access public");
    expect(runs("npm")).toMatch(/GITHUB_REF_NAME.*v\$version/);
    expect(runs("npm")).toContain("npm test");
    const needs = parsed.jobs.mcp!.needs;
    expect(Array.isArray(needs) ? needs : [needs]).toContain("npm");
    expect(runs("mcp")).toContain("mcp-publisher validate");
    expect(runs("mcp")).toContain("mcp-publisher login github-oidc");
    expect(runs("mcp")).toContain("mcp-publisher publish");
    expect(text).not.toMatch(/NPM_TOKEN|NODE_AUTH_TOKEN/);
  });
});

describe("CI workflow", () => {
  const { parsed } = workflow("ci.yml");

  it("validates server.json on every pull request and publishes nothing", () => {
    expect(parsed.on).toHaveProperty("pull_request");
    const steps = Object.values(parsed.jobs).flatMap((j) => j.steps);
    expect(steps.some((s) => s.run?.includes("mcp-publisher validate"))).toBe(true);
    for (const s of steps) {
      expect(s.run ?? "").not.toContain("mcp-publisher publish");
      expect(s.run ?? "").not.toContain("npm publish");
    }
  });
});
