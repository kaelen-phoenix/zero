import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { CustomEngineSchema, FactorySchema, LineSchema } from "../src/config.js";
import { packagesPass, scheduledPass } from "../src/line/packages.js";
import { DEFAULT_UI_GLOBS } from "../src/line/ui.js";
import { SecretStore, memoryKeyring } from "../src/keychain.js";
import { factoryConfig } from "../src/packages.js";
import { TabDataSchema } from "../src/package-tabs.js";
import { cleanup, fakeAgents, tempDir, testFactory, writeTree } from "./helpers.js";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const en = read("README.md");
const es = read("README.es.md");

const AREAS = [
  "core", "daemon", "production-line", "auto-merge", "initiative", "packages", "engines",
  "panel", "reports", "box-and-egress", "intake", "distributed", "self-update", "site",
];
const areaFiles = () => readdirSync(new URL("../docs/agents/", import.meta.url)).filter((f) => f.endsWith(".md"));
/** The guide for agents: the AGENTS.md index plus every area file under docs/agents/. */
const guide = () => [read("AGENTS.md"), ...areaFiles().map((f) => read(`docs/agents/${f}`))].join("\n");

const levels = (text: string) => text.split("\n").filter((l) => /^###? /.test(l)).map((l) => l.indexOf(" "));

/** Every fenced block as its info string and body. */
const blocks = (text: string) => [...text.matchAll(/^```([^\n]*)\n([\s\S]*?)^```$/gm)].map((m) => ({ info: m[1]!.trim(), body: m[2]! }));

/** sh and yaml blocks without the translatable parts: double-quoted strings and trailing comments. */
const normalize = (body: string) =>
  body.split("\n").map((l) => l.replace(/"[^"\n]*"/g, "").replace(/ #.*$/, "").trimEnd()).join("\n").trim();

/** From a heading to the next heading of the same or a higher level. */
function section(text: string, heading: string): string {
  const start = text.split("\n").findIndex((l) => l.startsWith(heading));
  expect(start, heading).toBeGreaterThan(-1);
  const lines = text.split("\n").slice(start + 1);
  const end = lines.findIndex((l) => /^## /.test(l));
  return lines.slice(0, end === -1 ? undefined : end).join("\n");
}

/** A subsection's own text, up to the next heading. */
const subsection = (text: string, heading: string) => section(text, heading).split(/^### /m)[0]!;

/** The text outside the fenced blocks. */
const prose = (text: string) => text.replace(/^```[^\n]*\n[\s\S]*?^```$/gm, "");

/**
 * The keys a README documents nowhere: neither as `key:` in a yaml block (a line commented out whole counts; trailing
 * comments and double-quoted strings do not) nor in inline code as the key, the end of a dotted path or `key:`.
 */
function undocumented(text: string, keys: string[]): string[] {
  const yaml = blocks(text)
    .filter((b) => b.info === "yaml")
    .map((b) => normalize(b.body.replace(/^(\s*)# ?/gm, "$1")))
    .join("\n");
  const inline = [...prose(text).matchAll(/`([^`\n]+)`/g)].map((m) => m[1]!);
  return keys.filter((key) => {
    const asKey = new RegExp(`(?<![\\w.-])${key}:(?=\\s|$)`, "m");
    const asPath = new RegExp(`^(?:[\\w-]+\\.)*${key}$`);
    return !asKey.test(yaml) && !inline.some((code) => asPath.test(code) || asKey.test(code));
  });
}

function markdownFiles(dir: string): string[] {
  return readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? markdownFiles(join(dir, e.name)) : e.name.endsWith(".md") ? [join(dir, e.name).replace(/\\/g, "/")] : [],
  );
}

describe("README in English and Spanish", () => {
  it("explain how Codex is billed in both languages", () => {
    for (const readme of [en, es]) {
      for (const word of ["ChatGPT", "CODEX_API_KEY", "OPENAI_API_KEY", "usdPerInitiative", "reservePercent"]) expect(readme).toContain(word);
    }
  });

  it("document the OpenCode and ACP engines and no longer list them as coming", () => {
    for (const text of [en, es]) {
      expect(text).toContain("engine: opencode");
      expect(blocks(text).map((b) => b.body).join("\n")).toContain("protocol: acp");
    }
    expect(section(en, "## Next steps")).not.toMatch(/ACP|OpenCode/);
    expect(section(es, "## Próximas etapas")).not.toMatch(/ACP|OpenCode/);
  });

  it("document self-update in both languages", () => {
    for (const text of [en, es]) {
      expect(text).toContain("selfUpdate");
      expect(blocks(text).map((b) => b.body).join("\n")).toContain("selfUpdate: { enabled: true }");
      expect(text).toContain("startTimeoutSeconds");
    }
  });

  it("document the update channels in the code blocks of both languages", () => {
    const missing = (text: string, pieces: string[]) => pieces.filter((p) => !text.includes(p));
    for (const [text, heading] of [[en, "### Update channels (`channel`)"], [es, "### Canales de actualización (`channel`)"]] as const) {
      const part = section(text, heading).split(/^### /m)[0]!;
      const commands = blocks(part).map((b) => b.body).join("\n");
      expect(missing(commands, ["selfUpdate: { channel: estable }", "zero liberar 1.3.0", "zero liberar 0.2.0 --line <line>"]), heading).toEqual([]);
      // Not zero actualizar-pr, which updates pull requests.
      expect(commands).toMatch(/^zero actualizar\s/m);
      expect(missing(part, ["ultimo", "`zero_update`", "Actualizar ahora", "vX.Y.Z", "0010-canales-de-actualizacion.md"]), heading).toEqual([]);
      const all = blocks(text).map((b) => b.body).join("\n");
      expect(missing(all, ["zero package add github:acme/hello-zero --canal estable", "zero package update hello --etiqueta v1.1.0"]), heading).toEqual([]);
      expect(text).toContain("`channel: estable`");
    }
  });

  it("describe the update channels in the guide for agents and in an ADR", () => {
    for (const [file, pieces] of [
      ["docs/agents/self-update.md", ["src/releases.ts", "requestUpdate", "zero_update", "0010-canales-de-actualizacion.md"]],
      ["docs/agents/packages.md", ["src/package-channel.ts", "src/package-auto-update.ts", "channel: estable", "--etiqueta"]],
      ["docs/agents/panel.md", ["POST /update", "packageVersion"]],
      ["docs/agents/daemon.md", ["selfUpdateWanted", "updatePackage"]],
      ["docs/adr/0010-canales-de-actualizacion.md", ["# ADR 0010", "vX.Y.Z", "zero liberar", "zero actualizar", "`estable`", "`ultimo`", "--etiqueta"]],
    ] as const) {
      const text = read(file);
      for (const piece of pieces) expect(text, `${file}: ${piece}`).toContain(piece);
    }
  });

  it("document Codex without its sandbox in both languages", () => {
    for (const text of [en, es]) {
      expect(blocks(text).map((b) => b.body).join("\n")).toContain("codex: { sandbox: off }");
      expect(text).toContain("danger-full-access");
    }
  });

  it("document the security alerts in both languages", () => {
    for (const text of [en, es]) {
      expect(text).toContain("securityAlerts");
      expect(text).toContain("Dependabot");
      expect(blocks(text).map((b) => b.body).join("\n")).toContain("securityAlerts: { mode: jobs, minSeverity: high }");
    }
  });

  it("links the other language at the top", () => {
    const enTop = en.split("\n").slice(0, 3).join("\n");
    const esTop = es.split("\n").slice(0, 3).join("\n");
    expect(enTop).toContain("](README.es.md)");
    expect(enTop).toContain("English");
    expect(esTop).toContain("](README.md)");
    expect(esTop).toContain("Español");
  });

  it("documents the custom agents that write, in the code blocks of both", () => {
    for (const text of [en, es]) {
      const code = blocks(text).map((b) => b.body).join("\n");
      for (const piece of ["type: build", "files:", "--tipo build"]) expect(code).toContain(piece);
      expect(section(text, text === en ? "## Custom agents" : "## Agentes a medida")).not.toMatch(/For now they are read-only|Por ahora son revisores/);
    }
  });

  it("each file is in its language", () => {
    expect(en).toContain("## How it works");
    expect(en).not.toContain("## Cómo funciona");
    expect(es).toContain("## Cómo funciona");
  });

  it("state the freed-time principle in the principles of both", () => {
    const bullets = (text: string, heading: string) =>
      section(text, heading).split("\n").filter((line) => line.startsWith("- "));
    expect(bullets(en, "## How it works").some((line) => line.includes("zero automates software development with AI, freeing people's time to focus on strategy, creativity, oversight and professional collaboration."))).toBe(true);
    expect(bullets(es, "## Cómo funciona").some((line) => line.includes("zero automatiza el desarrollo de software con IA, liberando tiempo para que las personas se enfoquen en estrategia, creatividad, supervisión y colaboración profesional."))).toBe(true);
  });

  it("has the same heading levels in the same order", () => {
    expect(levels(en).length).toBeGreaterThan(0);
    expect(levels(en)).toEqual(levels(es));
  });

  it("document the Linear intake in both, and leave no tracker on the roadmap", () => {
    for (const [text, heading, roadmap] of [
      [en, "## Linear issues", "## Next steps"],
      [es, "## Issues de Linear", "## Próximas etapas"],
    ] as const) {
      const linear = section(text, heading);
      expect(linear).toContain("LINEAR_API_KEY");
      expect(blocks(linear).some((b) => b.info === "yaml" && b.body.includes("linear: { team: ENG, label: zero }"))).toBe(true);
      expect(blocks(linear).some((b) => b.info === "sh" && b.body.includes("zero secret set LINEAR_API_KEY"))).toBe(true);
      expect(linear).toContain("zero approve");
      const next = section(text, roadmap);
      expect(next).not.toMatch(/jira/i);
      expect(next).not.toMatch(/linear/i);
    }
  });

  it("has the same code blocks, with identical commands and configuration", () => {
    const a = blocks(en);
    const b = blocks(es);
    expect(a.length).toBeGreaterThan(0);
    expect(a.map((x) => x.info)).toEqual(b.map((x) => x.info));
    a.forEach((block, i) => {
      if (block.info === "sh" || block.info === "yaml") expect(normalize(block.body), `block ${i}`).toBe(normalize(b[i]!.body));
    });
  });
});

describe("motto", () => {
  it("uses the site's motto in both languages", () => {
    expect(en).toContain("zero in the loop");
    expect(es).toContain("zero in the loop");
    expect(en).toContain("you decide where to step back in");
    expect(es).toContain("vos decidís dónde volver a entrar");
  });

  it("leaves no Kaelen mention nor the old motto in the documentation", () => {
    const files = ["README.md", "README.es.md", "AGENTS.md", ...markdownFiles("docs"), "openspec/config.yaml"];
    for (const file of files) {
      // The repository's GitHub address is an identifier, not prose.
      const text = read(file).replaceAll("github.com/kaelen-phoenix/zero", "").replaceAll("raw.githubusercontent.com/kaelen-phoenix/zero", "");
      expect(text, file).not.toMatch(/kaelen/i);
      expect(text, file).not.toContain("Zero human intervention required");
    }
  });

  it("describes the package in package.json without Kaelen nor the old motto", () => {
    const hasForbidden = (text: string) => /kaelen/i.test(text) || text.includes("Zero human intervention required");
    const pkg = JSON.parse(read("package.json")) as { name: string; description: string };
    expect(pkg.description).toBe("An open source software factory that runs on your machine: it turns requests into delivered changes, and you decide where to step back in.");
    expect(hasForbidden(pkg.description)).toBe(false);
    // The package name is an identifier, not prose.
    expect(pkg.name).toBe("zero-in-the-loop");
    expect(hasForbidden("Kaelen Global Defence: autonomous agent network. Continuous execution. Zero human intervention required.")).toBe(true);
    expect(hasForbidden("Zero human intervention required")).toBe(true);
    expect(hasForbidden("KAELEN")).toBe(true);
  });
});

describe("documentation up to date", () => {
  it("names every chat tool in both READMEs", () => {
    const tools = new Set([...read("src/mcp/server.ts").matchAll(/"(zero_[a-z_]+)"/g)].map((m) => m[1]!));
    expect(tools.size).toBeGreaterThan(10);
    for (const tool of tools) {
      expect(en, tool).toContain(`\`${tool}\``);
      expect(es, tool).toContain(`\`${tool}\``);
    }
  });

  it("lists the chat tools one per bullet, exactly those of the MCP server", () => {
    const tools = new Set([...read("src/mcp/server.ts").matchAll(/"(zero_[a-z_]+)"/g)].map((m) => m[1]!));
    for (const [text, heading] of [[en, "## Getting started"], [es, "## Empezar"]] as const) {
      const start = section(text, heading);
      const bullets = start.split("\n").filter((l) => l.startsWith("- `zero_"));
      const named = bullets.map((l) => l.match(/^- `([^`]+)`/)![1]!);
      expect(new Set(named)).toEqual(tools);
      expect(named.length, heading).toBe(tools.size);
      // Outside that list, no line enumerates the tools again.
      for (const line of text.split("\n").filter((l) => !bullets.includes(l))) {
        expect((line.match(/`zero_[a-z_]+`/g) ?? []).length, line).toBeLessThanOrEqual(2);
      }
    }
  });

  it("writes the next steps as a list, one item per line, the same in both", () => {
    const items = (text: string, heading: string) => section(text, heading).split("\n").filter((l) => l.trim() !== "");
    const enItems = items(en, "## Next steps");
    const esItems = items(es, "## Próximas etapas");
    expect(enItems.length).toBeGreaterThan(0);
    expect(enItems.length).toBe(esItems.length);
    for (const line of [...enItems, ...esItems]) {
      expect(line.startsWith("- "), line).toBe(true);
      expect(line).not.toContain(" · ");
    }
  });

  it("points to docs/agents/ in Development", () => {
    expect(section(en, "## Development")).toContain("docs/agents/");
    expect(section(es, "## Desarrollo")).toContain("docs/agents/");
  });

  it("names the assignment forms the redactor recognises in the guide for agents", () => {
    const entry = read("docs/agents/core.md").split("\n").find((l) => l.startsWith("- `src/secrets.ts`"));
    for (const form of ["GITHUB_TOKEN=", "client_secret=", '"password": "..."', "escaped quotes", "needs a quoted value"]) {
      expect(entry).toContain(form);
    }
  });

  it("explains in the guide for agents what the public filter does with a path between backticks", () => {
    const entry = read("docs/agents/core.md").split("\n").find((l) => l.startsWith("- `src/public-text.ts`"));
    for (const part of ["(ruta local)", "backticks", "outside a pair", "end of the line"]) expect(entry).toContain(part);
  });

  it("lists nothing as upcoming that already exists", () => {
    const upcoming = [
      section(es, "## Próximas etapas"), section(es, "## Hacia dónde va"),
      section(en, "## Next steps"), section(en, "## Where it is going"),
    ];
    for (const text of upcoming) {
      expect(text).not.toMatch(/Iniciativa|Initiative/i);
      expect(text).not.toMatch(/Skills asignables|assignable skills/i);
    }
    expect(es).not.toContain("Iniciativa (en camino)");
  });

  it("documents OTLP export as available in both READMEs", () => {
    for (const [text, observability, next] of [[es, "## Observabilidad", "## Próximas etapas"], [en, "## Observability", "## Next steps"]] as const) {
      const body = section(text, observability);
      expect(body).toContain("telemetry:");
      expect(body).toContain("otlp:");
      expect(section(text, next)).not.toContain("OTLP");
    }
  });

  it("documents migrations delivered first in both READMEs, with the same code block, and in the guide for agents", () => {
    const found = ([[en, "### Migrations ahead of the code (`migrations`)"], [es, "### La migración antes que el código (`migrations`)"]] as const).map(([text, heading]) => {
      const body = section(text, heading).split(/^### /m)[0]!;
      const block = blocks(body).find((b) => b.info === "yaml")!.body;
      const line = (parse(block) as { lines: unknown[] }).lines[0];
      expect(LineSchema.parse(line).migrations).toMatchObject({ deliver: "first", applied: { workflows: ["Migraciones"] } });
      return normalize(block);
    });
    expect(found[0]).toBe(found[1]);
    for (const [file, pieces] of [
      ["docs/agents/production-line.md", ["src/line/migration-split.ts", "src/line/migration-delivery.ts", "migration-split", "zero/<id>-migracion"]],
      ["docs/agents/auto-merge.md", ["src/line/migration-wait.ts", "migration-wait", "unappliedMigration"]],
    ] as const) {
      const text = read(file);
      for (const piece of pieces) expect(text, `${file}: ${piece}`).toContain(piece);
    }
  });

  it("documents Jira issues as available in both READMEs, with the same code blocks", () => {
    const sections = [[es, "## Issues de Jira", "## Próximas etapas"], [en, "## Jira issues", "## Next steps"]] as const;
    const found = sections.map(([text, heading, next]) => {
      const body = section(text, heading);
      for (const word of ["jira:", "site:", "project:", "JIRA_EMAIL", "JIRA_API_TOKEN", "zero secret set"]) expect(body, word).toContain(word);
      const upcoming = section(text, next);
      expect(upcoming).not.toMatch(/linear/i);
      expect(upcoming).not.toMatch(/jira/i);
      return blocks(body).map((b) => ({ info: b.info, body: normalize(b.body) }));
    });
    expect(found[0]!.length).toBeGreaterThanOrEqual(2);
    expect(found[0]).toEqual(found[1]);
  });

  it("shows a complete custom agent in both READMEs", () => {
    for (const [text, heading] of [[es, "## Agentes a medida"], [en, "## Custom agents"]] as const) {
      // The section ends at the example's own `## ` headings, so the instructions file is looked up in the whole README.
      const found = blocks(section(text, heading));
      expect(found.some((b) => b.info === "yaml" && b.body.includes("lines:") && b.body.includes("agents:"))).toBe(true);
      expect(blocks(text).some((b) => b.info === "markdown" && b.body.startsWith("# Agent: a11y"))).toBe(true);
      expect(blocks(text).some((b) => b.info === "sh" && b.body.includes("zero agent add"))).toBe(true);
    }
    expect(blocks(en).find((b) => b.body.startsWith("# Agent: a11y"))!.body).toBe(blocks(es).find((b) => b.body.startsWith("# Agent: a11y"))!.body);
  });

  it("no longer documents the removed proof of concept", () => {
    for (const text of [en, es]) {
      for (const piece of ["## Social media", "## Redes sociales", "zero social", "INSTAGRAM_ACCESS_TOKEN"]) expect(text, piece).not.toContain(piece);
    }
    const text = guide();
    for (const piece of ["src/social/", "src/line/community.ts", "communityPass"]) expect(text, piece).not.toContain(piece);
    expect(text).toContain("(`idlePasses`: scout, then research, then the packages' stations)");
    expect(read("docs/revision-linea-produccion.md")).not.toMatch(/community|zero social/);
    const agents = readdirSync(new URL("../agents/", import.meta.url));
    expect(agents).not.toContain("community.md");
    expect(agents).not.toContain("community-style.md");
    expect(read("agents/research.md")).not.toContain("community");
  });

  it("shows the default protected paths in the example of both READMEs", () => {
    // normalize drops double-quoted strings, so the block comparison above cannot see this line.
    const line = '  protectedPaths: [".github/**", ".zero/**", ".claude/**", ".agents/**", ".mcp.json", ".env", ".env.*", "**/*.pem", "**/*.key"]';
    for (const text of [en, es]) expect(text.split("\n")).toContain(line);
    expect((parse(line) as { protectedPaths: string[] }).protectedPaths).toEqual(FactorySchema.parse({}).limits.protectedPaths);
  });

  it("starts Getting started with the one-step installer and keeps the clone as the manual way", () => {
    const firsts: string[] = [];
    for (const [text, heading] of [[es, "## Empezar"], [en, "## Getting started"]] as const) {
      const sh = blocks(section(text, heading)).filter((b) => b.info === "sh");
      firsts.push(normalize(sh[0]!.body));
      expect(sh[0]!.body).toContain("curl -fsSL https://zerointheloop.com/install.sh | sh");
      expect(sh[0]!.body).toContain("irm https://zerointheloop.com/install.ps1 | iex");
      const manual = sh.find((b) => b.body.includes("git clone https://github.com/kaelen-phoenix/zero"));
      expect(manual, heading).toBeDefined();
      expect(manual!.body).toContain("npm install && npm run build");
    }
    expect(firsts[0]).toBe(firsts[1]);
  });

  it("says what the installer does and no longer lists it as a next step", () => {
    for (const [text, heading, words] of [
      [en, "## Getting started", ["Node 22", "npm", "git", "asks before changing anything", "administrator", "`zero setup`"]],
      [es, "## Empezar", ["Node 22", "npm", "git", "te pregunta antes de cambiar nada", "administrador", "`zero setup`"]],
    ] as const) {
      for (const word of words) expect(section(text, heading), word).toContain(word);
    }
    expect(section(en, "## Next steps")).not.toMatch(/installer/i);
    expect(section(es, "## Próximas etapas")).not.toMatch(/instalador/i);
  });
});

describe("line options", () => {
  const FACTORY = [["README.md", en, "## The factory ("], ["README.es.md", es, "## La fábrica ("]] as const;
  const options = [...Object.keys(LineSchema.shape), ...Object.keys(LineSchema.shape.stations.unwrap().shape)];

  it.each(FACTORY)("are all documented in %s", (file, text) => {
    expect(options).toEqual(expect.arrayContaining(["repo", "stations", "ui"]));
    expect(undocumented(text, options), `line options missing in ${file}`).toEqual([]);
  });

  it("reports an option no README names", () => {
    for (const text of [en, es]) expect(undocumented(text, ["repo", "inventedOption"])).toEqual(["inventedOption"]);
  });

  it("does not take a partial match for an option", () => {
    expect(undocumented("Run `zero package list`, see `package.json` and `package:hello/note`.", ["package"])).toEqual(["package"]);
    expect(undocumented('```yaml\nrepo: "package: x"   # package: y\n```', ["package"])).toEqual(["package"]);
  });

  it("takes options commented out in the yaml, dotted paths and inline `key:`", () => {
    expect(undocumented("```yaml\nlines:\n  - name: a\n    # jira: { ... }\n```", ["jira"])).toEqual([]);
    expect(undocumented("Set `stations.ui` or `integrate: merge`.", ["ui", "integrate"])).toEqual([]);
  });

  it.each(FACTORY)("include remote and package in the factory file section of %s", (_file, text, heading) => {
    const part = subsection(text, heading);
    const example = blocks(part).find((b) => b.info === "yaml")!.body;
    expect(example.slice(example.indexOf("\nlines:"))).toContain("    remote: origin");
    expect((parse(example) as { lines: { remote: string }[] }).lines[0]!.remote).toBe(LineSchema.parse({ name: "a", repo: "a" }).remote);
    expect(prose(part)).toContain("`package`");
  });

  it("keep each comment of src/config.ts above its declaration", () => {
    const lines = read("src/config.ts").split("\n");
    for (const [declaration, comment] of [
      ["const ResearchLineSchema", "/** Research also names"],
      ["const UiLineSchema", "/** The ui station:"],
      ["export const DEFAULT_MUTATION_GLOBS", "/** What the mutation check mutates"],
      ["export const LINE_PLATFORMS", "/** The platforms a line may say"],
    ] as const) {
      const at = lines.findIndex((l) => l.startsWith(declaration));
      expect(at, declaration).toBeGreaterThan(0);
      expect(lines[at - 1]!.startsWith(comment), `${declaration}: ${lines[at - 1]}`).toBe(true);
    }
  });
});

/**
 * The dotted path of every key of the objects a schema describes, at any depth. It goes through defaults, optionals and
 * unions (`off` or an object), never into arrays or records.
 */
function keyPaths(schema: unknown, prefix = ""): string[] {
  const def = (schema as { def: { type: string; innerType?: unknown; options?: unknown[]; shape?: Record<string, unknown> } }).def;
  if (def.innerType) return keyPaths(def.innerType, prefix);
  if (def.options) return def.options.flatMap((o) => keyPaths(o, prefix));
  return Object.entries(def.shape ?? {}).flatMap(([key, value]) => [prefix + key, ...keyPaths(value, `${prefix}${key}.`)]);
}

describe("global options", () => {
  /** Keys nobody writes by hand, by path, each with the reason it needs no documentation. */
  const EXCEPTIONS: Record<string, string> = {};
  const paths = [...new Set([...keyPaths(FactorySchema), ...keyPaths(CustomEngineSchema)])].filter((p) => !(p in EXCEPTIONS));
  const missing = (text: string) => paths.filter((p) => undocumented(text, [p.split(".").at(-1)!]).length > 0);

  it("come from the schema, nested ones included", () => {
    expect(paths).toEqual(expect.arrayContaining(["townhall", "townhall.recallLimit", "limits.reservePercent", "initiative.window", "panel.tunnel.hostname", "readArgs"]));
    // Lists and dictionaries are not entered.
    expect(paths.filter((p) => /^(lines|agents|packages|engines)\./.test(p))).toEqual([]);
  });

  it.each([["README.md", en], ["README.es.md", es]])("are all documented in %s", (file, text) => {
    expect(missing(text), `global options missing in ${file}`).toEqual([]);
  });

  it("reports a key a README stops naming", () => {
    for (const text of [en, es]) expect(missing(text.replaceAll("recallLimit", ""))).toContain("townhall.recallLimit");
  });
});

describe("global options in the README examples", () => {
  const READMES = [[en, "## The factory ("], [es, "## La fábrica ("]] as const;
  const example = (text: string, heading: string) => blocks(subsection(text, heading)).find((b) => b.info === "yaml")!.body;

  it("show the townhall's recall limit and who receives the notes", () => {
    for (const [text, heading] of READMES) {
      const body = example(text, heading);
      expect(body).toMatch(/^townhall: \{ recallLimit: 30 \} +#.*spec.*build.*scout/m);
      expect((parse(body) as { townhall: unknown }).townhall).toEqual({ recallLimit: 30 });
      for (const station of ["`spec`", "`build`", "`scout`"]) expect(section(text, "## Townhall")).toContain(station);
    }
  });

  it("show when a custom engine gets each group of arguments", () => {
    for (const [text, heading] of READMES) {
      const body = example(text, heading);
      const gemini = (parse(body) as { engines: { gemini: Record<string, unknown> } }).engines.gemini;
      expect(gemini).toMatchObject({ readArgs: [], writeArgs: ["--yolo"], modelArgs: ["-m", "{model}"] });
      for (const key of ["readArgs", "writeArgs", "modelArgs"]) expect(body).toMatch(new RegExp(`#.*\\b${key}\\b`));
    }
  });
});

describe("the guide for agents on README options", () => {
  it("records the check of the global and custom engine options", () => {
    const bullet = read("docs/agents/core.md").split("\n").find((l) => l.startsWith("- ") && l.includes("test/docs.test.ts") && l.includes("FactorySchema"));
    expect(bullet).toContain("CustomEngineSchema");
  });
});

describe("mutation testing (checkMutation)", () => {
  const SECTIONS = [[en, "### Mutation testing of the change (`checkMutation`)"], [es, "### Prueba de mutación del cambio (`checkMutation`)"]] as const;

  it("has the same valid example for the zero line in both", () => {
    const examples = SECTIONS.map(([text, heading]) => blocks(subsection(text, heading)).filter((b) => b.info === "yaml").map((b) => b.body));
    // Compared raw: normalize would drop the command.
    expect(examples[0]).toEqual(examples[1]);
    expect(examples[0]).toHaveLength(1);
    const { lines } = parse(examples[0]![0]!) as { lines: { name: string; checkMutation: unknown }[] };
    const line = lines.find((l) => l.name === "zero")!;
    expect(LineSchema.shape.checkMutation.parse(line.checkMutation)!.command).toBe("npx stryker run --mutate {mutate}");
  });

  it("says how to run it by hand, what it needs and that it is off", () => {
    for (const [[text, heading], words] of [
      [SECTIONS[0], ["does not turn it on", "`npm ci`", "without quotes", "single quotes"]],
      [SECTIONS[1], ["no la activa", "`npm ci`", "sin comillas", "comillas simples"]],
    ] as const) {
      const part = subsection(text, heading);
      expect(blocks(part).some((b) => b.info === "sh" && b.body.includes("npm run mutation -- --mutate")), heading).toBe(true);
      for (const word of words) expect(part, word).toContain(word);
    }
  });
});

describe("interface review (stations.ui)", () => {
  const SECTIONS = [[en, "### Interface review (`stations.ui`)"], [es, "### Revisión de interfaz (`stations.ui`)"]] as const;

  it("sits between checkMutation and performance in both", () => {
    for (const [text] of SECTIONS) {
      const headings = prose(text).split("\n").filter((l) => /^###? /.test(l));
      const at = headings.findIndex((h) => h.includes("(`stations.ui`)"));
      expect(headings[at - 1]).toContain("(`checkMutation`)");
      expect(headings[at]).toMatch(/^### /);
      expect(headings[at + 1]).toContain("(`performance`)");
    }
  });

  it("has the same valid example in both", () => {
    const examples = SECTIONS.map(([text, heading]) => blocks(subsection(text, heading)).filter((b) => b.info === "yaml").map((b) => b.body));
    // Compared raw: normalize would drop the globs.
    expect(examples[0]).toEqual(examples[1]);
    const example = examples[0]!.find((b) => b.includes("stations: { ui: { globs: ["))!;
    expect(example).toBeDefined();
    const { lines } = parse(example) as { lines: { stations: unknown }[] };
    expect(LineSchema.shape.stations.parse(lines[0]!.stations)!.ui!.globs!.length).toBeGreaterThan(0);
  });

  it("lists every default pattern in both", () => {
    for (const [text, heading] of SECTIONS) {
      const part = subsection(text, heading);
      expect(DEFAULT_UI_GLOBS.filter((g) => !part.includes(`\`${g}\``)), heading).toEqual([]);
    }
  });

  it("says when it runs, what review gets, its guarantees and its limits in each language", () => {
    for (const [[text, heading], words] of [
      [SECTIONS[0], ["off by default", "console errors", "accessibility", "never as instructions", "discarded", "does not install", "browser", "read-only", "two tries", "never fails the attempt"]],
      [SECTIONS[1], ["apagada por defecto", "errores de consola", "accesibilidad", "nunca como instrucciones", "se descarta", "no instala", "navegador", "solo lectura", "dos intentos", "nunca hace fallar el intento"]],
    ] as const) {
      const part = subsection(text, heading);
      for (const word of ["`ui: {}`", "verify", "review", "ZERO_HOME", ...words]) expect(part, word).toContain(word);
    }
  });

  it("says each attempt has its own screenshot folder in each language and in the area file", () => {
    for (const [[text, heading], words] of [
      [SECTIONS[0], ["`jobs/<job>/ui/<attempt>`", "empties before the agent starts", "another attempt"]],
      [SECTIONS[1], ["`jobs/<trabajo>/ui/<intento>`", "vacía antes de que arranque el agente", "otro intento"]],
    ] as const) {
      const part = subsection(text, heading);
      for (const word of words) expect(part, word).toContain(word);
    }
    const entry = read("docs/agents/production-line.md").split("\n").find((l) => l.startsWith("- `src/line/ui.ts`"))!;
    for (const word of ["ui/<attempt>", "emptied before the agent starts", "another attempt"]) expect(entry, word).toContain(word);
  });
});

describe("screenshots of the interface review not found on disk", () => {
  it("is documented in both READMEs and the area file", () => {
    expect(subsection(en, "### Interface review (`stations.ui`)")).toContain("removes from the report the screenshots it does not find on disk and tells `review` how many");
    expect(subsection(es, "### Revisión de interfaz (`stations.ui`)")).toContain("quita del informe las capturas que no encuentra en el disco y le dice a `review` cuántas");
    const entry = read("docs/agents/production-line.md").split("\n").find((l) => l.startsWith("- `src/line/ui.ts`"))!;
    expect(entry).toContain("removes from the report the screenshots it does not find on disk and tells review how many");
  });
});

describe("learning from each change (learning)", () => {
  const SECTIONS = [[en, "### Learning from each change (`learning`)"], [es, "### Aprender de cada cambio (`learning`)"]] as const;

  it("sits right after accessibility in both, with the same example", () => {
    for (const [text] of SECTIONS) {
      const headings = prose(text).split("\n").filter((l) => /^###? /.test(l));
      expect(headings[headings.findIndex((h) => h.includes("(`learning`)")) - 1]).toContain("(`accessibility`)");
    }
    const examples = SECTIONS.map(([text, heading]) => blocks(subsection(text, heading)).map((b) => b.body));
    expect(examples[0]).toEqual(examples[1]);
    const { lines } = parse(examples[0]![0]!) as { lines: { learning: unknown }[] };
    expect(LineSchema.shape.learning.parse(lines[0]!.learning)).toBe(false);
  });

  it("shows the option in the line's example of the factory file", () => {
    for (const [text, heading] of [[en, "## The factory"], [es, "## La fábrica"]] as const) expect(blocks(section(text, heading)).some((b) => /^    learning: true +# /m.test(b.body)), heading).toBe(true);
  });

  it("says it is on, how to turn it off, that it adds a call and that a failure does not hold the delivery", () => {
    for (const [[text, heading], words] of [
      [SECTIONS[0], ["On by default", "one more call", "never holds the delivery"]],
      [SECTIONS[1], ["Viene activa", "suma una llamada", "Nunca frena la entrega"]],
    ] as const) {
      const part = subsection(text, heading);
      for (const word of ["`## Para aprender`", "`learning: false`", ...words]) expect(part, word).toContain(word);
    }
    const entry = read("docs/agents/production-line.md").split("\n").find((l) => l.startsWith("- `src/line/learning.ts`"))!;
    for (const word of ["`learning: false`", "`## Para aprender`", "on unless", "one call per pull request", "does not hold the delivery"]) expect(entry, word).toContain(word);
  });
});

describe("install with Docker", () => {
  it("documents it right after Getting started, with the same pieces in the code blocks of both", () => {
    for (const [text, heading, previous] of [[en, "## Install with Docker", "## Getting started"], [es, "## Instalar con Docker", "## Empezar"]] as const) {
      const titles = text.split("\n").filter((l) => /^## /.test(l));
      expect(titles.indexOf(heading)).toBe(titles.indexOf(previous) + 1);
      const body = section(text, heading);
      const code = blocks(body).map((b) => b.body).join("\n");
      for (const piece of ["docker compose run --rm zero setup", "ZERO_CLIS", "zero_master_key", "compose.box.yaml", "ZERO_PANEL_PORT"]) expect(code, piece).toContain(piece);
      expect(body).toContain("socket");
      expect(body).toContain("--privileged");
      expect(body).toContain("worktree");
    }
  });

  it("warns about both ways of working in each language", () => {
    expect(section(en, "## Install with Docker")).toContain("control over your machine");
    expect(section(en, "## Install with Docker")).toContain("same container as the key and the secrets");
    expect(section(es, "## Instalar con Docker")).toContain("control sobre tu máquina");
    expect(section(es, "## Instalar con Docker")).toContain("mismo contenedor que la llave y los secretos");
  });

  it("describes it in the guide for agents", () => {
    const text = guide();
    for (const piece of ["src/setup.ts", "encryptedFileKeyring", "ZERO_CONTAINER", "panel.host"]) expect(text, piece).toContain(piece);
  });
});

describe("several machines and a Linux machine in the cloud", () => {
  const machines = [subsection(en, "### Several machines"), subsection(es, "### Varias máquinas")];
  const linux = [subsection(en, "### Linux machine in the cloud"), subsection(es, "### Máquina Linux en la nube")];

  it("puts the Linux guide in the same place of both, right after several machines", () => {
    const place = (text: string, several: string, guide: string) => {
      const headings = text.split("\n").filter((l) => /^###? /.test(l));
      const at = headings.findIndex((h) => h.startsWith(several));
      expect(headings[at + 1]).toBe(guide);
      return at;
    };
    expect(place(en, "### Several machines", "### Linux machine in the cloud")).toBe(place(es, "### Varias máquinas", "### Máquina Linux en la nube"));
  });

  it("has every command of the Linux guide, the same blocks in both", () => {
    for (const text of linux) {
      const code = blocks(text).map((b) => b.body).join("\n");
      for (const piece of [
        "podman", "gnome-keyring", "loginctl enable-linger", "install.sh", "zero init", "zero setup", "gh auth login", "gh auth setup-git", "zero box setup",
        "claude setup-token", "zero secret set CLAUDE_CODE_OAUTH_TOKEN", "zero unirse", "zero autostart on", "zero panel remote on",
      ]) expect(code, piece).toContain(piece);
      for (const piece of ["Node 22", "Secret Service", "systemd", "/etc/subuid"]) expect(text, piece).toContain(piece);
      // No secret as an argument, nor an open port.
      expect(code).not.toMatch(/GH_TOKEN=|API_KEY=|--with-token|0\.0\.0\.0|ufw allow/);
    }
    expect(blocks(linux[0]!).map((b) => normalize(b.body))).toEqual(blocks(linux[1]!).map((b) => normalize(b.body)));
  });

  it("marks every command that needs administrator rights", () => {
    for (const [text, word] of [[linux[0]!, "administrator"], [linux[1]!, "administrador"]] as const) {
      const admin = blocks(text).flatMap((b) => b.body.split("\n")).filter((l) => l.includes("sudo "));
      for (const line of admin) expect(line).toContain(`# ${word}`);
      expect(admin.some((l) => l.includes("loginctl enable-linger"))).toBe(true);
    }
  });

  it("says what zero's tests do not exercise and that the keyring is locked after a restart", () => {
    expect(linux[0]).toContain("zero's tests do not exercise this installation");
    expect(linux[0]).toContain("After every restart the keyring is locked again");
    expect(linux[1]).toContain("Los tests de zero no prueban esta instalación");
    expect(linux[1]).toContain("Después de cada reinicio el llavero vuelve a quedar bloqueado");
  });

  it("no longer says the shared queue is the next step, and covers what the machines share", () => {
    expect(machines[0]).not.toMatch(/next step|for now each machine/i);
    expect(machines[1]).not.toMatch(/paso siguiente|próximo paso|por ahora cada máquina/i);
    for (const text of machines) {
      for (const piece of ["--add-readme", "ZERO_HOME/lines", "platforms", "usdPerInitiative", "reservePercent", "integrate: pull-request", "0007-fabrica-distribuida.md"]) expect(text, piece).toContain(piece);
    }
    expect(machines[0]).toContain("A shared queue");
    expect(machines[1]).toContain("Una cola común");
  });

  it("is in the guide for agents", () => {
    const text = guide();
    for (const piece of ["linesPass", "spendPass", "statusPass", "outboxPass", "decisionsPass", "shareLines", "factoryJobPage"]) expect(text, piece).toContain(piece);
  });
});

describe("one panel for the whole factory", () => {
  const HEADINGS = [["### Several machines", "#### One panel for the whole factory (Tailscale)"], ["### Varias máquinas", "#### Un solo panel para toda la fábrica (Tailscale)"]] as const;
  const guides = [en, es].map((text, i) => {
    const [, after] = subsection(text, HEADINGS[i]![0]).split(`${HEADINGS[i]![1]}\n`);
    expect(after, HEADINGS[i]![1]).toBeDefined();
    return after!;
  });

  it("goes step by step, in the same order and with the same blocks in both", () => {
    for (const text of guides) {
      expect(text.split("\n").flatMap((l) => /^(\d+)\. /.exec(l)?.[1] ?? [])).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
      const code = blocks(text).map((b) => b.body).join("\n");
      const steps = [
        "tailscale up", "tailscale serve --bg --http=4848 http://127.0.0.1:4848", "panelUrl: http://pc-vieja.mi-red.ts.net:4848",
        "zero panel fabrica clave", "zero secret set ZERO_FACTORY_KEY", "zero shutdown", "zero start", "zero panel fabrica  ", "zero panel remote on",
      ].map((piece) => {
        expect(code, piece).toContain(piece);
        return code.indexOf(piece);
      });
      expect([...steps].sort((a, b) => a - b)).toEqual(steps);
      // The key is asked for, never an argument.
      expect(code).not.toMatch(/ZERO_FACTORY_KEY[ =]+[^\s#]/);
      for (const piece of ["https://tailscale.com/download", "MagicDNS", "tailscale funnel", "0011-panel-entre-maquinas.md"]) expect(text, piece).toContain(piece);
    }
    expect(blocks(guides[0]!).map((b) => normalize(b.body))).toEqual(blocks(guides[1]!).map((b) => normalize(b.body)));
  });

  it("has an address that the factory file accepts", () => {
    for (const text of guides) {
      const file = FactorySchema.parse(parse(blocks(text).find((b) => b.info === "yaml")!.body));
      expect(file.distributed!.panelUrl).toBe("http://pc-vieja.mi-red.ts.net:4848");
    }
  });

  it("says that zero does not install Tailscale, what the key gives and what happens while a machine is not connected", () => {
    for (const [text, words] of [
      [guides[0]!, ["zero does not install Tailscale", "only on one machine", "`sin conexión`", "does not expire", "disabled", "5 minutes", "does not hide", "can act on every machine"]],
      [guides[1]!, ["zero no instala Tailscale", "en una sola máquina", "`sin conexión`", "no vence", "deshabilitados", "5 minutos", "no oculta", "puede actuar en todas las máquinas"]],
    ] as const) for (const word of words) expect(text, word).toContain(word);
  });

  it("leaves no claim that the machines never connect, nor the private network as a next step", () => {
    expect(en).not.toMatch(/machines never connect|and its trace, are still for the machine/i);
    expect(es).not.toMatch(/nunca se conectan entre sí|y su traza, siguen siendo/i);
    expect(section(en, "## Next steps")).not.toMatch(/Tailscale|private network/i);
    expect(section(es, "## Próximas etapas")).not.toMatch(/Tailscale|red privada/i);
    expect(guide()).not.toContain("merging and the trace stay with the machine that has it");
  });

  it("is in the guide for agents and in an ADR", () => {
    for (const [file, pieces] of [
      ["docs/agents/distributed.md", ["panelUrl", "0011-panel-entre-maquinas.md", "One panel for the whole factory"]],
      ["docs/agents/panel.md", ["ZERO_FACTORY_KEY", "POST /peer", "0011-panel-entre-maquinas.md", "tailscale serve"]],
      ["docs/adr/0011-panel-entre-maquinas.md", ["# ADR 0011", "HMAC-SHA256", "ZERO_FACTORY_KEY", "ZERO_PANEL_KEY", "zero-coord", "ADR 0007", "sin conexión", "tailscale serve"]],
      ["docs/adr/0007-fabrica-distribuida.md", ["0011-panel-entre-maquinas.md"]],
    ] as const) {
      const text = read(file);
      for (const piece of pieces) expect(text, `${file}: ${piece}`).toContain(piece);
    }
  });
});

describe("agent packages", () => {
  afterEach(cleanup);
  const HEADINGS = [[en, "## Agent packages"], [es, "## Paquetes de agentes"]] as const;

  it("documents the format in the same place of both", () => {
    for (const [text, heading] of HEADINGS) {
      const body = section(text, heading);
      for (const piece of ["zero-package.yaml", "interface: 1", "allowCode", "zero package add", "export async function pass", "ctx.runAgent", "ctx.deliveredJobs", "ctx.requestJob", "perLinePerDay", "schedule:", "export async function scheduled"]) expect(body, piece).toContain(piece);
    }
    const order = (text: string, a: string, b: string) => expect(text.indexOf(a)).toBeLessThan(text.indexOf(b));
    order(en, "## Agent packages", "## Initiative");
    order(es, "## Paquetes de agentes", "## Iniciativa");
    expect(section(en, "## Agent packages")).toMatch(/your user's permissions/);
    expect(section(es, "## Paquetes de agentes")).toMatch(/permisos de tu usuario/);
  });

  it("documents git sources and updates in the code blocks of both", () => {
    for (const [text, heading] of HEADINGS) {
      const code = blocks(section(text, heading)).map((b) => b.body).join("\n");
      expect(code).toContain("zero package add github:");
      expect(code).toContain("zero package update");
    }
  });

  it("presents packages only as a way to extend zero", () => {
    for (const [text, heading] of HEADINGS) {
      const body = section(text, heading);
      expect(body, heading).not.toMatch(/community|enterprise|premium|commercial|comercial|edition|edición/i);
      expect(body, heading).toMatch(/third-party|terceros/);
    }
  });

  it.each(HEADINGS)("documents panel tabs with a manifest and data that load (%#)", async (text, heading) => {
    const body = section(text, heading);
    for (const word of ["tabs", "package-data", "ctx.dataDir", "categoria", "http", "1 MiB", "500", "#k="]) expect(body, word).toContain(word);
    const found = blocks(body);
    const tabs = found.find((b) => b.info === "yaml" && b.body.startsWith("tabs:"))!.body;
    const dir = tempDir("zero-example-");
    writeTree(dir, { "zero-package.yaml": `interface: 1\nname: hello\nversion: 1.0.0\n${tabs}` });
    const ctx = testFactory({ packages: [{ path: dir }] });
    ctx.config = await factoryConfig(ctx.home);
    expect(ctx.config.loadedPackages!.problems).toEqual([]);
    expect(ctx.config.loadedPackages!.packages[0]!.tabs.map((t) => t.name)).toEqual(["news"]);
    expect(TabDataSchema.safeParse(JSON.parse(found.find((b) => b.info === "json" && b.body.includes('"items"'))!.body)).success).toBe(true);
  });

  it.each(HEADINGS)("has an example that works when copied (%#)", async (text, heading) => {
    const found = blocks(section(text, heading));
    const manifest = found.find((b) => b.info === "yaml" && b.body.includes("interface: 1"))!.body;
    const code = found.find((b) => b.info === "js" && b.body.includes("export async function pass"))!.body;
    const dir = tempDir("zero-example-");
    writeTree(dir, {
      "zero-package.yaml": manifest,
      "stations/note.mjs": code,
      "stations/note.md": "# note\nOne sentence.\n",
      "agents/hello-review.md": "# hello-review\n",
      "skills/greeting/SKILL.md": "# greeting\n",
    });
    const ctx = testFactory({ packages: [{ path: dir, allowCode: true, config: { greeting: "Hello" } }], lines: [] });
    ctx.config = await factoryConfig(ctx.home);
    ctx.secrets = new SecretStore(ctx.home, memoryKeyring(), { HELLO_TOKEN: "abc" });
    expect(ctx.config.loadedPackages!.problems).toEqual([]);
    const agents = fakeAgents({ "package:hello/note": () => ({ output: { sentence: "Hola." } }) });
    await packagesPass(ctx, agents.runner, new Date());
    expect(agents.calls).toHaveLength(1);
    expect(agents.calls[0]!.prompt).toContain("Hello");
    expect(JSON.parse(ctx.store.getKv("package:hello/note:state:last")!)).toBe("Hola.");
  });

  it.each(HEADINGS)("has a schedule that works when copied (%#)", async (text, heading) => {
    const found = blocks(section(text, heading));
    const dir = tempDir("zero-example-");
    writeTree(dir, {
      "zero-package.yaml": found.find((b) => b.info === "yaml" && b.body.includes("interface: 1"))!.body,
      "stations/note.mjs": found.find((b) => b.info === "js" && b.body.includes("export async function scheduled"))!.body,
      "stations/note.md": "# note\nOne sentence.\n",
      "agents/hello-review.md": "# hello-review\n",
      "skills/greeting/SKILL.md": "# greeting\n",
    });
    const ctx = testFactory({ packages: [{ path: dir, allowCode: true, config: { greeting: "Hello" } }], lines: [] });
    ctx.config = await factoryConfig(ctx.home);
    ctx.secrets = new SecretStore(ctx.home, memoryKeyring(), { HELLO_TOKEN: "abc" });
    expect(ctx.config.loadedPackages!.problems).toEqual([]);
    expect(ctx.config.loadedPackages!.stations[0]!.schedule).toEqual(["08:00", "12:00", "18:00"]);
    await scheduledPass(ctx, new Date(2026, 10, 4, 12, 0));
    expect(JSON.parse(ctx.store.getKv("package:hello/note:state:lastCheck")!)).toBe("12:00");
  });

  it("describes the scheduled passes in the guide for agents", () => {
    expect(guide()).toContain("scheduledPass");
  });
});

describe("zero, CI and quality tools", () => {
  const EN_HEADING = "## zero, your CI and your quality tools";
  const ES_HEADING = "## zero, tu CI y tus herramientas de calidad";
  const enCi = section(en, EN_HEADING);
  const esCi = section(es, ES_HEADING);

  it("sits after auto-merge and before the browser panel", () => {
    for (const [text, heading, after, before] of [
      [en, EN_HEADING, "### Auto-merge", "## Browser panel"],
      [es, ES_HEADING, "### Fusión automática", "## Panel en el navegador"],
    ] as const) {
      const lines = text.split("\n");
      const at = (h: string) => lines.findIndex((l) => l === h);
      expect(at(heading)).toBeGreaterThan(at(after));
      expect(at(after)).toBeGreaterThan(-1);
      expect(at(before)).toBeGreaterThan(at(heading));
    }
  });

  it("names CI and the quality tools, and says zero does not replace them", () => {
    for (const text of [enCi, esCi]) {
      for (const tool of ["GitHub Actions", "CI/CD", "SonarQube", "SonarCloud", "CodeQL", "Dependabot", "Snyk"]) expect(text, tool).toContain(tool);
    }
    expect(enCi).toContain("does not replace");
    expect(esCi).toContain("no reemplaza");
  });

  it("describes local verification, auto-merge on checks, the no-checks caveat and the platform's deploys", () => {
    for (const text of [enCi, esCi]) {
      for (const fact of ["`pull-request`", "`autoMerge`", "Vercel", "checks"]) expect(text, fact).toContain(fact);
    }
    expect(enCi).toContain("verification");
    expect(esCi).toContain("verificación");
    expect(enCi).toContain("no checks");
    expect(esCi).toContain("ningún check");
  });

  it("explains merging on request and the billing reruns next to the auto-merge bullet of both", () => {
    for (const [text, part, start, billing] of [
      [en, enCi, "- **It merges only when GitHub says so.**", "billing"],
      [es, esCi, "- **Solo funde cuando GitHub lo dice.**", "facturación"],
    ] as const) {
      const lines = part.split("\n");
      const at = lines.findIndex((l) => l.startsWith(start));
      expect(at).toBeGreaterThan(-1);
      const next = lines.slice(at + 1, at + 3).join("\n");
      for (const word of ["zero fusionar", "zero_merge", "Fundir", billing, "rerun --failed"]) expect(next, word).toContain(word);
      expect(blocks(text).some((b) => b.info === "sh" && b.body.includes("zero fusionar <job | url>"))).toBe(true);
    }
  });

  it("recommends CI and static analysis", () => {
    expect(enCi).toContain("Recommendation");
    expect(enCi).toContain("static analysis");
    expect(esCi).toContain("Recomendación");
    expect(esCi).toContain("análisis estático");
  });

  it("draws the path from the request to the platform's deploy", () => {
    for (const [text, deploy] of [[enCi, "deploy"], [esCi, "despliegue"]] as const) {
      const diagram = blocks(text).find((b) => b.info === "")!;
      expect(diagram).toBeDefined();
      const at = ["spec", "build", "verify", "review", "security", "pull request", "merge"].map((w) => diagram.body.indexOf(w));
      expect(at.every((i) => i > -1)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(diagram.body).toContain(deploy);
    }
  });
});

describe("what the factory produces", () => {
  it("is documented in a section of each README, with allowedArtifacts in the code blocks of both", () => {
    for (const [text, heading] of [[en, "## What stays on your machine"], [es, "## Lo que queda en tu máquina"]] as const) {
      const part = section(text, heading);
      for (const word of ["allowedArtifacts", "ZERO_HOME", "ZERO_HOME/reports"]) expect(part).toContain(word);
      expect(blocks(text).map((b) => b.body).join("\n")).toContain("allowedArtifacts:");
    }
  });

  it("is a rule of AGENTS.md", () => {
    for (const word of ["allowedArtifacts", "operationArtifacts", "saveReport"]) expect(guide()).toContain(word);
    expect(read("AGENTS.md").split("## Conventions")[1]).toContain("stays only in ZERO_HOME");
  });
});

describe("work copy cleanup", () => {
  it("is explained in the same bullet of both READMEs", () => {
    const bullet = (text: string, start: string) => text.split("\n").find((l) => l.startsWith(start))!;
    const enBullet = bullet(en, "- **It never overwrites your work.**");
    const esBullet = bullet(es, "- **Nunca pisa tu trabajo.**");
    expect(enBullet).toContain("retried in the background");
    expect(esBullet).toContain("se reintenta en segundo plano");
    for (const b of [enBullet, esBullet]) expect(b).toContain("`zero status`");
  });
});

describe("AGENTS.md", () => {
  it("states the language rule for the documentation", () => {
    const conventions = read("AGENTS.md").split("## Conventions")[1]!;
    const rule = conventions.split("\n").find((l) => l.includes("README.md") && l.includes("README.es.md"));
    expect(rule).toBeDefined();
    expect(rule).toContain("both");
    expect(rule).toContain("Spanish");
  });

  it("forbids AI attribution in commits and pull requests", () => {
    const conventions = read("AGENTS.md").split("## Conventions")[1]!;
    const rule = conventions.split("\n").find((l) => l.includes("attribution") && l.includes("src/attribution.ts"));
    expect(rule).toBeDefined();
    expect(rule).toContain("co-authorship is kept");
  });

  it("is a short index with commands, areas and conventions", () => {
    const index = read("AGENTS.md");
    expect(Buffer.byteLength(index)).toBeLessThan(16000);
    expect(index.split("\n").filter((l) => l.startsWith("## "))).toEqual(["## Commands", "## Areas", "## Conventions"]);
    expect(index).not.toContain("## Layout");
  });

  it("links every area file exactly once, and only files that exist", () => {
    const links = [...read("AGENTS.md").matchAll(/\]\(docs\/agents\/([^)]+\.md)\)/g)].map((m) => m[1]!);
    const files = areaFiles();
    expect([...links].sort()).toEqual([...files].sort());
    expect(new Set(links).size).toBe(links.length);
  });

  it("keeps one file per area, each with a title and bullets", () => {
    expect(areaFiles()).toEqual(expect.arrayContaining(AREAS.map((a) => `${a}.md`)));
    for (const file of areaFiles()) {
      const lines = read(`docs/agents/${file}`).split("\n");
      expect(lines[0], file).toMatch(/^# \S/);
      expect(lines.some((l) => l.startsWith("- ")), file).toBe(true);
    }
  });

  it("keeps MCP servers with remote content away from write stations", () => {
    const conventions = read("AGENTS.md").split("## Conventions")[1]!;
    const rules = conventions.split("\n").filter((l) => l.includes("MCP") && l.includes("write"));
    expect(rules).toHaveLength(1);
    for (const word of ["remote", "build", "docs/adr/0004-servidores-mcp.md"]) expect(rules[0]).toContain(word);
  });

  it("asks each change to write in the file of its area", () => {
    const conventions = read("AGENTS.md").split("## Conventions")[1]!;
    expect(conventions.split("\n").find((l) => l.includes("docs/agents/") && /\barea\b/.test(l))).toBeDefined();
  });

  // The commit that held the whole guide in AGENTS.md, before it was split; skipped where history is not there.
  const before = "7b8496be9a41f45149f25f43ae528b2e0bf3291b";
  const old = (() => {
    try {
      return execFileSync("git", ["show", `${before}:AGENTS.md`], { cwd: new URL("..", import.meta.url), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return undefined;
    }
  })();
  it.runIf(old !== undefined)("loses no code fragment of the guide it was split from", () => {
    const text = guide();
    // Fragments renamed since (night shift → initiative) are looked up under their new names.
    const renamed = (f: string) => f.replace(/nightShift\.hours/g, "initiative.window").replace(/nightShift/g, "initiative").replace(/usdPerNight/g, "usdPerInitiative").replace(/night-shift/g, "initiative");
    const missing = [...old!.replace(/\r\n/g, "\n").matchAll(/`[^`\n]+`/g)].map((m) => renamed(m[0])).filter((f) => !text.includes(f));
    expect(missing).toEqual([]);
  });
});

describe("CLAUDE.md", () => {
  it("only points to AGENTS.md", () => {
    expect(read("CLAUDE.md").trimEnd()).toBe("@AGENTS.md");
  });
});

describe("README first impression", () => {
  const slug = (h: string) => h.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-");
  const anchors = (text: string) => new Set(text.split("\n").filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+ /, ""))));

  it("opens with the definition, the contrast, the clients and the engines", () => {
    const top = (text: string) => text.split("\n").slice(0, 30).join("\n");
    expect(top(en)).toContain("lights-out software factory");
    expect(top(en)).toContain("ships PRs while you're away");
    expect(top(en)).toContain("interactive session");
    expect(top(es)).toContain("fábrica de software a oscuras");
    expect(top(es)).toContain("sesión interactiva");
    for (const text of [en, es]) for (const word of ["Claude Code", "Codex", "OpenCode", "ACP"]) expect(top(text)).toContain(word);
  });

  it("links the proof search and the demo in both languages without a hardcoded count", () => {
    const link = "https://github.com/kaelen-phoenix/zero/pulls?q=is:pr+is:merged+head:zero/";
    for (const text of [en, es]) {
      const head = text.slice(0, text.indexOf("\n## "));
      expect(head).toContain(link);
      expect(head).toMatch(/!\[[^\]]*\]\(docs\/demo\//);
      expect(head).not.toMatch(/\b(188|197)\b/);
    }
  });

  it("lists every guarantee with anchors that resolve", () => {
    for (const [text, heading, words] of [
      [en, "## Why it's safe to leave it running", ["box", "egress", "read-only", "security review", "protected paths", "tests", "limits", "worktree", "Andon"]],
      [es, "## Por qué es seguro dejarla corriendo", ["caja", "salida", "solo lectura", "revisión de seguridad", "rutas protegidas", "tests", "límites", "worktree", "Andon"]],
    ] as const) {
      const body = section(text, heading);
      for (const w of words) expect(body.toLowerCase(), w).toContain(w.toLowerCase());
      const known = anchors(text);
      const links = [...body.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]!);
      expect(links.length).toBeGreaterThanOrEqual(8);
      for (const l of links) expect(known.has(l), l).toBe(true);
    }
  });

  it("tries zero in at most four commands that exist in the CLI", () => {
    const usage = read("src/cli.ts");
    const sh = (text: string, heading: string) => blocks(section(text, heading)).find((b) => b.info === "sh")!.body;
    const body = sh(en, "## Try it in 5 minutes");
    expect(normalize(body)).toBe(normalize(sh(es, "## Probala en 5 minutos")));
    const commands = body.split("\n").filter((l) => l.trim() && !l.startsWith("#"));
    expect(commands.length).toBeLessThanOrEqual(4);
    for (const m of body.matchAll(/(?<![\w-])zero ([a-z][a-z-]*)/g)) expect(usage, m[1]).toContain(`  zero ${m[1]}`);
  });
});
