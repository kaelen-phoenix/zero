import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** Where client config paths may appear: engine adapters, the installer and a few existing legitimate uses. */
const ALLOWED = [/^src\/engines\//, /^src\/install\.ts$/, /^src\/skills\.ts$/, /^src\/config\.ts$/, /^src\/format\.ts$/];

const CLIENT_PATH = /(?<=^|[/"'`\s~])\.(claude|codex|opencode|cursor|agents|gemini)(?=[/"'`\s*,\]]|$)/;
const INTEGRATIONS_IMPORT = /(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)["'][^"']*integrations\//;

/** Violations in one source file: imports from integrations/ always, client config paths outside the allowlist. */
export function coreViolations(file: string, source: string): string[] {
  const found: string[] = [];
  source.split("\n").forEach((line, i) => {
    if (INTEGRATIONS_IMPORT.test(line)) found.push(`${file}:${i + 1} imports integrations/`);
    else if (!ALLOWED.some((re) => re.test(file)) && CLIENT_PATH.test(line)) found.push(`${file}:${i + 1} mentions a client path`);
  });
  return found;
}

function sources(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(join(root, path)).isDirectory()) return sources(path);
    return path.endsWith(".ts") ? [path] : [];
  });
}

describe("core isolation", () => {
  it("src/ imports nothing from integrations/ and names no client path outside the allowlist", () => {
    const violations = sources("src").flatMap((f) => coreViolations(f, read(f)));
    expect(violations).toEqual([]);
  });

  it("reports an import of integrations/ and a client config path", () => {
    expect(coreViolations("src/a.ts", `import x from "../integrations/codex/a.js";`)).toHaveLength(1);
    expect(coreViolations("src/a.ts", `const p = "~/.cursor/mcp.json";`)).toHaveLength(1);
    expect(coreViolations("src/engines/a.ts", `const p = "~/.codex/config.toml";`)).toEqual([]);
    expect(coreViolations("src/a.ts", `const n = config.agents.length;`)).toEqual([]);
  });
});

describe("adapters", () => {
  const clients = ["claude-code", "codex", "opencode", "antigravity", "cursor"];

  it("has the five folders with a README and an example", () => {
    for (const c of clients) {
      const dir = join(root, "integrations", c);
      expect(read(`integrations/${c}/README.md`).trim().length).toBeGreaterThan(0);
      expect(readdirSync(dir, { recursive: true }).filter((f) => !String(f).endsWith("README.md") && statSync(join(dir, String(f))).isFile()).length).toBeGreaterThan(0);
    }
  });

  it("the Claude Code plugin only registers `zero mcp` under the name zero", () => {
    const manifest = JSON.parse(read("integrations/claude-code/.claude-plugin/plugin.json"));
    expect(manifest.name).toBe("zero");
    expect(manifest.name.toLowerCase()).not.toContain("claude");
    const mcp = JSON.parse(read("integrations/claude-code/.mcp.json"));
    const servers = mcp.mcpServers ?? mcp;
    expect(Object.keys(servers)).toEqual(["zero"]);
    expect(servers.zero.args.at(-1)).toBe("mcp");
  });

  it("documents the repository's own config as distinct from the adapters", () => {
    const index = read("integrations/README.md");
    for (const dir of [".claude", ".opencode", ".agents"]) expect(index).toContain(dir);
    for (const dir of [".claude", ".opencode", ".agents"]) expect(existsSync(join(root, dir))).toBe(true);
  });
});

describe("the rule", () => {
  it("AGENTS.md states it and review.md enforces it", () => {
    expect(read("AGENTS.md")).toMatch(/integrations\/<client>\//);
    expect(read("agents/review.md")).toMatch(/provider/i);
    expect(read("agents/review.md")).toMatch(/integrations\//);
  });
});

describe("plural compatibility message", () => {
  const order = ["Claude Code", "Codex", "OpenCode", "Antigravity", "Cursor", "MCP"];
  const inOrder = (text: string) => {
    const at = order.map((n) => text.indexOf(n));
    return at.every((p, i) => p >= 0 && (i === 0 || p > at[i - 1]!));
  };

  it("README.md and README.es.md list the clients in the same order and link integrations/", () => {
    for (const f of ["README.md", "README.es.md"]) {
      const text = read(f);
      expect(inOrder(text.split("\n").slice(0, 12).join("\n")), f).toBe(true);
      expect(text).toContain("integrations/");
    }
  });

  it("the site lists Antigravity and Cursor among chat clients", () => {
    const html = read("site/index.html");
    const clients = html.slice(html.indexOf('data-i18n="compat.clients"'));
    expect(clients).toContain('data-item="antigravity"');
    expect(clients).toContain('data-item="cursor"');
    expect(inOrder(read("site/main.js").slice(read("site/main.js").indexOf('"install.install"')))).toBe(true);
  });
});
