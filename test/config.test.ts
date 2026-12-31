import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AGENT_ACCESS } from "../src/agent.js";
import { lineServices } from "../src/billing/records.js";
import { AGENT_STATIONS, ConfigError, editFactory, effectiveLevel, findLine, FIXED_STATIONS, lineAutonomy, linePendingCap, parseFactory } from "../src/config.js";
import { factoryHome } from "../src/home.js";
import { addLine, detectClients, detectCommands, initFactory, slug } from "../src/init.js";
import { SKILL_STATIONS } from "../src/skills.js";
import { cleanup, gitRepo, tempDir } from "./helpers.js";

afterEach(cleanup);

describe("factory definition", () => {
  it("fills safe defaults around a single line", () => {
    const cfg = parseFactory("lines:\n  - name: api\n    repo: /work/api\n");
    expect(cfg).toMatchObject({ level: "L3", engine: "claude", isolation: "container", limits: { usdPerDay: 10, usdPerJob: 3 }, box: { runtime: "auto", cpus: 2 } });
    expect(cfg.lines[0]).toMatchObject({ integrate: "merge", baseBranch: "main", maxAttempts: 3 });
    expect(cfg.limits.protectedPaths).toEqual([".github/**", ".zero/**", ".claude/**", ".agents/**", ".mcp.json", ".env", ".env.*", "**/*.pem", "**/*.key"]);
  });

  it("replaces the default protected paths with the owner's list", () => {
    const cfg = parseFactory('limits:\n  protectedPaths: ["docs/**"]\nlines:\n  - name: api\n    repo: /work/api\n');
    expect(cfg.limits.protectedPaths).toEqual(["docs/**"]);
    expect(cfg.limits.protectedPaths).not.toContain(".agents/**");
  });

  it("leaves autostart off unless the file turns it on, and only with a boolean", () => {
    expect(parseFactory("lines: []\n").autostart).toBe(false);
    expect(parseFactory("autostart: true\n").autostart).toBe(true);
    expect(() => parseFactory('autostart: "si"\n')).toThrow(/autostart/);
  });

  it("defaults keepAwake to working and keepAwakeLid to false, and rejects other values", () => {
    const cfg = parseFactory("lines: []\n");
    expect(cfg.keepAwake).toBe("working");
    expect(cfg.keepAwakeLid).toBe(false);
    expect(parseFactory("keepAwake: always\nkeepAwakeLid: true\n").keepAwake).toBe("always");
    expect(() => parseFactory("keepAwake: sometimes\n")).toThrow(/keepAwake/);
    expect(() => parseFactory('keepAwakeLid: "si"\n')).toThrow(/keepAwakeLid/);
  });

  it("rejects an unknown level naming the field", () => {
    expect(() => parseFactory("level: L9\n")).toThrow(/level/);
  });

  it("refuses credentials in the file", () => {
    expect(() => parseFactory("engine: claude\n# key: sk-ant-api03-abcdefghijklmnopqrstuvwxyz\n")).toThrow(ConfigError);
    expect(() => parseFactory("engine: claude\n# key: sk-ant-api03-abcdefghijklmnopqrstuvwxyz\n")).toThrow(/secretos/);
  });

  it("rejects duplicate line names", () => {
    expect(() => parseFactory("lines:\n  - { name: a, repo: /x }\n  - { name: a, repo: /y }\n")).toThrow(/duplicate/);
  });

  it("asks which line when there are several", () => {
    const cfg = parseFactory("lines:\n  - { name: api, repo: /x }\n  - { name: web, repo: /y }\n");
    expect(() => findLine(cfg)).toThrow(/api, web/);
    expect(findLine(cfg, "web").repo).toBe("/y");
  });
});

describe("line services", () => {
  const line = (services: string) => `lines:\n  - name: tienda\n    repo: /x\n    services: ${services}\n`;

  it("loads github, vercel and supabase", () => {
    const cfg = parseFactory(line("{ github: {}, vercel: { project: prj_1, team: team_1 }, supabase: { project: abcd } }"));
    expect(cfg.lines[0]!.services).toEqual({ github: { type: "user" }, vercel: { project: "prj_1", team: "team_1" }, supabase: { project: "abcd" } });
    expect(lineServices(cfg.lines[0])).toEqual(["github", "vercel", "supabase"]);
  });

  it("takes an organization's account and repository", () => {
    const cfg = parseFactory(line("{ github: { account: acme, type: organization, repository: acme/tienda } }"));
    expect(cfg.lines[0]!.services?.github).toEqual({ account: "acme", type: "organization", repository: "acme/tienda" });
  });

  it("refuses a token, an unknown service and a missing project", () => {
    expect(() => parseFactory(line("{ vercel: { project: prj_1, token: x } }"))).toThrow(ConfigError);
    expect(() => parseFactory(line("{ netlify: { site: x } }"))).toThrow(ConfigError);
    expect(() => parseFactory(line("{ supabase: {} }"))).toThrow(ConfigError);
    expect(() => parseFactory(line("{ github: { repository: no-slash } }"))).toThrow(ConfigError);
  });

  it("leaves a line without the section as before", () => {
    const cfg = parseFactory("lines:\n  - name: api\n    repo: /work/api\n");
    expect(cfg.lines[0]!.services).toBeUndefined();
    expect(lineServices(cfg.lines[0])).toEqual([]);
  });
});

describe("effective level", () => {
  it("runs L3 as L2 without the isolation box, and says why", () => {
    const lvl = effectiveLevel({ level: "L3", isolation: "worktree" });
    expect(lvl.level).toBe("L2");
    expect(lvl.configured).toBe("L3");
    expect(lvl.reason).toMatch(/caja de aislamiento/);
  });

  it("keeps L3 when the box is configured and available", () => {
    expect(effectiveLevel({ level: "L3", isolation: "container" }, { ready: true, problems: [] })).toEqual({ level: "L3", configured: "L3" });
  });

  it("leaves lower levels alone", () => {
    expect(effectiveLevel({ level: "L1", isolation: "worktree" })).toEqual({ level: "L1", configured: "L1" });
  });
});

describe("zero init", () => {
  it("creates the factory with the current repository as a line", async () => {
    const repo = gitRepo({ "package.json": JSON.stringify({ scripts: { test: "vitest", typecheck: "tsc" } }), "package-lock.json": "{}" });
    const home = factoryHome(tempDir());
    const r = await initFactory(home, repo, (bin) => bin === "codex");
    expect(r).toMatchObject({ created: true, engine: "codex", clients: ["codex"] });
    const cfg = parseFactory(readFileSync(home.config, "utf8"));
    expect(cfg.lines).toHaveLength(1);
    expect(cfg.lines[0]).toMatchObject({ baseBranch: "main", setup: ["npm ci"], verify: ["npm run typecheck", "npm test"] });
    expect(cfg.isolation).toBe("container");
  });

  it("never overwrites an existing definition", async () => {
    const home = factoryHome(tempDir());
    writeFileSync(home.config, "level: L1\n");
    const r = await initFactory(home, tempDir(), () => false);
    expect(r.created).toBe(false);
    expect(readFileSync(home.config, "utf8")).toBe("level: L1\n");
  });

  it("works outside a repository", async () => {
    const home = factoryHome(tempDir());
    const r = await initFactory(home, tempDir(), () => false);
    expect(r).toMatchObject({ created: true, engine: "claude" });
    expect(parseFactory(readFileSync(home.config, "utf8")).lines).toEqual([]);
  });

  it("adds lines keeping the file's comments", async () => {
    const home = factoryHome(tempDir());
    await initFactory(home, tempDir(), () => false);
    const line = await addLine(home, gitRepo(), "web");
    expect(line.name).toBe("web");
    const text = readFileSync(home.config, "utf8");
    expect(text).toContain("# Fábrica zero");
    expect(parseFactory(text).lines.map((l) => l.name)).toEqual(["web"]);
    await expect(addLine(home, gitRepo(), "web")).rejects.toThrow(/Ya existe/);
  });

  it("refuses to add a line with an archived name", async () => {
    const home = factoryHome(tempDir());
    await initFactory(home, tempDir(), () => false);
    await editFactory(home.config, (doc) => doc.set("archivedLines", doc.createNode([{ name: "web", repo: "/work/web" }])));
    await expect(addLine(home, gitRepo(), "web")).rejects.toThrow(/archivada.*zero line restore web/);
    expect(parseFactory(readFileSync(home.config, "utf8")).lines).toEqual([]);
  });
});

describe("archived lines", () => {
  it("keep every key of their entry", () => {
    const cfg = parseFactory("archivedLines:\n  - name: web\n    repo: /work/web\n    baseBranch: dev\n    verify: [npm test]\n");
    expect(cfg.lines).toEqual([]);
    expect(cfg.archivedLines).toEqual([{ name: "web", repo: "/work/web", baseBranch: "dev", verify: ["npm test"] }]);
  });

  it("cannot also be active", () => {
    expect(() => parseFactory("lines:\n  - name: web\n    repo: /work/web\narchivedLines:\n  - name: web\n    repo: /work/web\n")).toThrow(ConfigError);
    expect(() => parseFactory("archivedLines:\n  - name: web\n  - name: web\n")).toThrow(ConfigError);
  });

  it("are refused by name with how to restore them", () => {
    const cfg = parseFactory("lines:\n  - name: api\n    repo: /work/api\narchivedLines:\n  - name: web\n    repo: /work/web\n");
    expect(() => findLine(cfg, "web")).toThrow(/archivada.*`zero line restore web`/);
    expect(findLine(cfg, "api").name).toBe("api");
  });
});

describe("factory home", () => {
  it("lives in ZERO_HOME when it is set, and in ~/.zero otherwise", () => {
    const previous = process.env.ZERO_HOME;
    try {
      process.env.ZERO_HOME = join(tempDir(), "fab");
      expect(factoryHome().config).toBe(join(process.env.ZERO_HOME, "zero.factory.yaml"));
      delete process.env.ZERO_HOME;
      expect(factoryHome().root).toMatch(/\.zero$/);
    } finally {
      if (previous === undefined) delete process.env.ZERO_HOME;
      else process.env.ZERO_HOME = previous;
    }
  });
});

describe("detection", () => {
  it("guesses commands from repository files", () => {
    const cargo = gitRepo({ "Cargo.toml": "" });
    expect(detectCommands(cargo)).toEqual({ setup: [], verify: ["cargo test"] });
    expect(existsSync(join(cargo, ".git"))).toBe(true);
  });

  it("prefers claude, then codex, then antigravity", () => {
    expect(detectClients(() => true)).toEqual(["claude", "codex", "antigravity"]);
    expect(detectClients((b) => b === "agy")).toEqual(["antigravity"]);
  });

  it("slugifies names with accents", () => {
    expect(slug("Mi Tienda Ñandú!")).toBe("mi-tienda-nandu");
  });
});

describe("night shift configuration", () => {
  it("defaults to on, at any hour, proposing", () => {
    const cfg = parseFactory("");
    expect(cfg.initiative).toEqual({ autonomy: "propose", maxAutoJobsPerDay: 3, maxPendingProposals: 10 });
    expect(cfg.limits.usdPerInitiative).toBe(1);
    expect(cfg.stations.scout).toMatchObject({ maxTurns: 40, timeoutMinutes: 15 });
  });

  it("accepts the owner's per-line autonomy", () => {
    const cfg = parseFactory(
      [
        "initiative: { maxAutoJobsPerDay: 3 }",
        "lines:",
        "  - { name: zero, repo: /r/zero, initiative: { autonomy: auto } }",
        "  - { name: newoman, repo: /r/newoman, initiative: { autonomy: auto } }",
        "  - { name: solilok, repo: /r/solilok, initiative: { autonomy: propose } }",
        "  - { name: otra, repo: /r/otra }",
      ].join("\n"),
    );
    expect(cfg.lines.map((l) => lineAutonomy(cfg, l))).toEqual(["auto", "auto", "propose", "propose"]);
    expect(lineAutonomy(parseFactory("initiative: { autonomy: build }"), { initiative: undefined })).toBe("build");
  });

  it("caps pending proposals per line, the line's own value first", () => {
    const cfg = parseFactory(
      [
        "initiative: { autonomy: build, maxPendingProposals: 10 }",
        "lines:",
        "  - { name: a, repo: /r/a, initiative: { maxPendingProposals: 2 } }",
        "  - { name: b, repo: /r/b }",
      ].join("\n"),
    );
    expect(cfg.lines.map((l) => linePendingCap(cfg, l))).toEqual([2, 10]);
    expect(lineAutonomy(cfg, cfg.lines[0]!)).toBe("build");
    expect(linePendingCap(parseFactory("initiative: off"), { initiative: undefined })).toBe(10);
    for (const bad of ["-1", "1.5"]) {
      expect(() => parseFactory(`initiative: { maxPendingProposals: ${bad} }`)).toThrow(ConfigError);
      expect(() => parseFactory(`lines:\n  - { name: a, repo: /r/a, initiative: { maxPendingProposals: ${bad} } }`)).toThrow(ConfigError);
    }
  });

  it("turns off", () => {
    expect(parseFactory("initiative: off").initiative).toBe("off");
  });

  it("refuses bad hours and autonomy", () => {
    for (const hours of ["25:00-08:00", "tonight"]) {
      expect(() => parseFactory(`initiative: { window: "${hours}" }`)).toThrow(ConfigError);
      expect(() => parseFactory(`initiative: { window: "${hours}" }`)).toThrow(/initiative\.window/);
    }
    expect(() => parseFactory("lines:\n  - { name: a, repo: /r/a, initiative: { autonomy: yolo } }")).toThrow(ConfigError);
  });
});

describe("a file with retired keys", () => {
  /** The notice is once per process: a fresh copy of the module stands for a new process. */
  async function fresh() {
    vi.resetModules();
    const { log } = await import("../src/log.js");
    const warn = vi.spyOn(log, "warn").mockImplementation(() => undefined);
    const config = await import("../src/config.js");
    return { parse: config.parseFactory, ConfigError: config.ConfigError, warn };
  }

  afterEach(() => vi.restoreAllMocks());

  it.each(["social: off", "social: { postsPerDay: 2 }", "social: { otra: 1 }"])("ignores %s with a notice", async (text) => {
    const { parse, warn } = await fresh();
    const cfg = parse(text);
    expect(cfg).not.toHaveProperty("social");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain("social");
  });

  it("ignores the global station with a notice", async () => {
    const { parse, warn } = await fresh();
    expect(parse("stations: { community: { skills: [x] } }").stations).not.toHaveProperty("community");
    expect(warn.mock.calls[0]![0]).toContain("stations.community");
  });

  it("ignores the keys of a line, even though its stations are strict", async () => {
    const { parse, warn } = await fresh();
    const cfg = parse("lines:\n  - name: a\n    repo: /r/a\n    social: { enabled: true }\n    stations: { community: { skills: [x] }, build: { skills: [y] } }\n");
    expect(cfg.lines[0]).not.toHaveProperty("social");
    expect(cfg.lines[0]!.stations).toEqual({ build: { skills: ["y"] } });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain("lines[].social");
    expect(warn.mock.calls[0]![0]).toContain("lines[].stations.community");
  });

  it("still refuses any other unknown station of a line", async () => {
    const { parse, ConfigError: Refused } = await fresh();
    expect(() => parse("lines:\n  - name: a\n    repo: /r/a\n    stations: { noexiste: {} }\n")).toThrow(Refused);
  });

  it("warns once, however many times the file is parsed", async () => {
    const { parse, warn } = await fresh();
    parse("social: off");
    parse("social: off");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("says nothing about a file without them", async () => {
    const { parse, warn } = await fresh();
    parse("lines:\n  - name: a\n    repo: /r/a\n");
    expect(warn).not.toHaveBeenCalled();
  });

  it("still refuses a credential inside them", async () => {
    const { parse, ConfigError: Refused } = await fresh();
    expect(() => parse(`social: { signature: IGAA${"a".repeat(36)} }`)).toThrow(Refused);
  });

  it("keeps them written in the file when editing another key", async () => {
    const path = join(tempDir(), "zero.factory.yaml");
    writeFileSync(path, "social: { postsPerDay: 2 } # mine\nconcurrency: 1\n");
    const cfg = await editFactory(path, (doc) => doc.set("concurrency", 3));
    expect(cfg.concurrency).toBe(3);
    expect(readFileSync(path, "utf8")).toContain("social: { postsPerDay: 2 } # mine");
  });

  it("frees the name for a custom agent", () => {
    const cfg = parseFactory("agents:\n  - { name: community, instructions: agents/c.md }\n");
    expect(cfg.agents[0]!.name).toBe("community");
  });

  it("lists the remaining agent stations in order", () => {
    const stations = ["spec", "build", "review", "security", "reply", "scout", "research", "unjam", "recruit"];
    expect(AGENT_STATIONS).toEqual(stations);
    expect(SKILL_STATIONS).toEqual(stations);
    expect(Object.keys(AGENT_ACCESS)).toEqual(stations);
    expect(FIXED_STATIONS).not.toContain("community");
  });
});

describe("panel.host", () => {
  it("defaults to 127.0.0.1 and takes the file's value", () => {
    expect(parseFactory("lines: []\n").panel).toEqual({ port: 4848, host: "127.0.0.1" });
    expect(parseFactory("panel: { host: 0.0.0.0 }\nlines: []\n").panel.host).toBe("0.0.0.0");
  });
});

describe("panel.tunnel", () => {
  it("takes a fixed hostname and stays absent without one", () => {
    expect(parseFactory("panel: { tunnel: { hostname: zero.example.com } }\nlines: []\n").panel.tunnel).toEqual({ hostname: "zero.example.com" });
    expect(parseFactory("lines: []\n").panel.tunnel).toBeUndefined();
  });

  it("refuses schemes, paths, ports, single labels, uppercase, quick tunnel domains and extra keys", () => {
    expect(() => parseFactory("panel: { tunnel: { hostname: 'https://zero.example.com/mcp' } }\nlines: []\n")).toThrow(/panel\.tunnel\.hostname.*nombre DNS/);
    for (const bad of ["zero.example.com:443", "zero", "Zero.Example.com", "user@zero.example.com", "-zero.example.com"]) {
      expect(() => parseFactory(`panel: { tunnel: { hostname: '${bad}' } }\nlines: []\n`)).toThrow(/panel\.tunnel\.hostname/);
    }
    expect(() => parseFactory("panel: { tunnel: { hostname: abc.trycloudflare.com } }\nlines: []\n")).toThrow(/trycloudflare/);
    expect(() => parseFactory("panel: { tunnel: { hostname: zero.example.com, token: abc } }\nlines: []\n")).toThrow(/token/);
  });
});

describe("legacy night shift keys", () => {
  const legacy = "nightShift: { hours: '22:00-06:00', autonomy: auto }\nlimits: { usdPerNight: 4 }\nlines:\n  - { name: a, repo: /r/a, nightShift: { autonomy: build } }\n";
  const current = "initiative: { window: '22:00-06:00', autonomy: auto }\nlimits: { usdPerInitiative: 4 }\nlines:\n  - { name: a, repo: /r/a, initiative: { autonomy: build } }\n";

  it("loads the new keys", () => {
    const cfg = parseFactory("initiative: { window: '22:00-06:00', autonomy: build }\nlimits: { usdPerInitiative: 2 }");
    expect(cfg.initiative).toMatchObject({ window: "22:00-06:00", autonomy: "build" });
    expect(cfg.limits.usdPerInitiative).toBe(2);
  });

  it("keeps the defaults", () => {
    const cfg = parseFactory("");
    expect(cfg.initiative).toMatchObject({ autonomy: "propose", maxAutoJobsPerDay: 3, maxPendingProposals: 10 });
    expect(cfg.limits.usdPerInitiative).toBe(1);
  });

  it("reads the legacy keys as the new ones", () => {
    expect(parseFactory(legacy)).toEqual(parseFactory(current));
    expect(parseFactory("nightShift: off").initiative).toBe("off");
  });

  it("prefers initiative when both are present", () => {
    expect(parseFactory("nightShift: off\ninitiative: { autonomy: build }").initiative).toMatchObject({ autonomy: "build" });
  });

  it("rewrites the legacy keys when editing, keeping comments, and is idempotent", async () => {
    const dir = tempDir();
    const path = join(dir, "zero.factory.yaml");
    writeFileSync(path, `# mine\n${legacy}`);
    await editFactory(path, (doc) => doc.set("level", "L2"));
    const text = readFileSync(path, "utf8");
    expect(text).toContain("# mine");
    expect(text).toMatch(/initiative:/);
    expect(text).toContain("window:");
    expect(text).toContain("usdPerInitiative");
    expect(text).not.toMatch(/nightShift|hours|usdPerNight/);
    await editFactory(path, (doc) => doc.set("level", "L2"));
    expect(readFileSync(path, "utf8")).toBe(text);
  });
});

describe("distributed.panelUrl", () => {
  const load = (url: string) => parseFactory(`distributed:\n  repository: me/zero-coord\n  panelUrl: ${JSON.stringify(url)}\n`).distributed?.panelUrl;

  it("keeps a private address as written, and is optional", () => {
    for (const url of [
      "http://pc-vieja.mi-red.ts.net:4848",
      "https://pc-vieja.mi-red.ts.net",
      "http://pc:4848",
      "http://pc.local:4848",
      "http://pc.internal",
      "http://10.1.2.3:4848",
      "http://172.16.0.1",
      "http://172.31.255.254",
      "http://192.168.1.5:4848",
      "http://100.64.0.1:4848",
      "http://100.127.255.254",
      "http://[fd7a:115c:a1e0::1]:4848",
    ]) expect(load(url), url).toBe(url);
    expect(parseFactory("distributed:\n  repository: me/zero-coord\n").distributed?.panelUrl).toBeUndefined();
  });

  it("refuses any other address, naming the field and not the address", () => {
    for (const url of [
      "https://example.com",
      "http://127.0.0.1:4848",
      "http://localhost:4848",
      "http://2130706433",
      "http://[::1]:4848",
      "http://[::ffff:10.0.0.1]",
      "http://[fc::1]",
      "http://169.254.169.254",
      "http://172.32.0.1",
      "http://100.128.0.1",
      "http://8.8.8.8",
      "http://u:p@pc:4848",
      "http://@pc:4848",
      "http://pc:4848/ruta",
      "http://pc:4848/",
      "http://pc:4848?x=1",
      "http://pc:4848#k",
      "http://pc:4848\\ruta",
      "http://ts.net",
      "http://.ts.net",
      "http://pc.ts.net.example.com",
      "ftp://pc:4848",
      "pc:4848",
      "",
    ]) {
      expect(() => load(url), url).toThrow(/distributed\.panelUrl: .*privada/);
    }
    expect(() => load("http://quien:clave-mia@pc")).not.toThrow(/clave-mia/);
  });
});

describe("line migrations", () => {
  const line = (extra: string) => `lines:\n  - { name: api, repo: /x, ${extra} }\n`;

  it("fills the defaults with only deliver: first", () => {
    const cfg = parseFactory(line("integrate: pull-request, migrations: { deliver: first }"));
    expect(cfg.lines[0]!.migrations).toEqual({ deliver: "first", paths: ["**/migrations/**/*.sql"], alongside: [] });
    expect(cfg.lines[0]!.migrations?.applied).toBeUndefined();
  });

  it("gives applied 60 minutes unless it says otherwise", () => {
    const cfg = parseFactory(line("integrate: pull-request, migrations: { deliver: first, applied: { workflows: [Migraciones] } }"));
    expect(cfg.lines[0]!.migrations?.applied).toEqual({ workflows: ["Migraciones"], timeoutMinutes: 60 });
  });

  it("is off when absent", () => {
    expect(parseFactory(line("integrate: pull-request")).lines[0]!.migrations).toBeUndefined();
  });

  it("requires integrate: pull-request, naming the line and the key", () => {
    expect(() => parseFactory(line("integrate: merge, migrations: { deliver: first }"))).toThrow(/migrations needs integrate: pull-request \(line "api"\)/);
  });

  it("rejects unknown keys, other deliveries and applied without workflows", () => {
    for (const bad of ["{ deliver: last }", "{}", "{ deliver: first, extra: 1 }", "{ deliver: first, paths: [] }", "{ deliver: first, applied: { workflows: [] } }"]) {
      expect(() => parseFactory(line(`integrate: pull-request, migrations: ${bad}`)), bad).toThrow(/migrations/);
    }
  });
});
