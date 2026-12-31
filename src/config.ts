import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import { isMap as isYamlMap, isScalar, isSeq, parse, parseDocument, type Document } from "yaml";
import { z } from "zod";
import { BUILT_IN_ENGINES } from "./engines/index.js";
import { SECRET_NAME } from "./keychain.js";
import { log } from "./log.js";
import { parseGitSource, stableChannelProblem } from "./package-source.js";
import { isPrivateUrl, PRIVATE_URL_HELP } from "./private-url.js";
import { findSecret } from "./secrets.js";
import type { Skill } from "./skills.js";

export const LEVELS = ["L0", "L1", "L2", "L3"] as const;
export type Level = (typeof LEVELS)[number];

/** A replacement engine for when a station's own is paused by its plan: its name, or the engine with a model. */
const FallbackSchema = z.union([z.string().min(1), z.object({ engine: z.string().min(1), model: z.string().optional() }).strict()]);

const stationSchema = (defaults: { maxTurns: number; timeoutMinutes: number }) => z.object({
  /** Engine for this station; defaults to the factory engine. */
  engine: z.string().optional(),
  /** Model passed to the engine; omitted = the engine's own default. */
  model: z.string().optional(),
  /** Honoured by engines that support it (claude). */
  maxTurns: z.number().int().positive().default(defaults.maxTurns),
  /** Hard wall-clock limit, enforced by zero for every engine. */
  timeoutMinutes: z.number().positive().default(defaults.timeoutMinutes),
  /** Skills installed in the owner's Claude Code, by name (or `plugin:skill`), for every line. */
  skills: z.array(z.string().min(1)).default([]),
  /** Replacement engines for this station, in order; replaces the global list. */
  fallback: z.array(FallbackSchema).optional(),
});

/** Skills a line adds to an agent, on top of the global ones. */
const LineSkillsSchema = z.object({ skills: z.array(z.string().min(1)).default([]) }).strict();

/** What the mutation check mutates when a line does not say: JavaScript and TypeScript sources. */
export const DEFAULT_MUTATION_GLOBS: readonly string[] = ["**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"];

/** The ui station: opt-in per line; it runs only when the change touches files matching `globs` (absent: the default interface files). */
const UiLineSchema = z.object({ globs: z.array(z.string().min(1)).min(1).optional() }).strict();

/** Research also names which of its skills are business ones; names not in `skills` are ignored, so a removed skill never breaks the file. */
const ResearchLineSchema = z.object({ skills: z.array(z.string().min(1)).default([]), business: z.array(z.string().min(1)).default([]) }).strict();

/** `propose`: proposals wait for the owner; `build`: built but left unintegrated; `auto`: built and integrated. */
const AutonomySchema = z.enum(["propose", "build", "auto"]);
export type Autonomy = z.infer<typeof AutonomySchema>;

/** A local time window, `HH:MM-HH:MM` on a 24-hour clock; a start later than the end wraps past midnight. */
const HoursSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d$/, "use HH:MM-HH:MM, from 00:00 to 23:59");

/** The scout station's own work while the factory is idle, or `off`. */
const InitiativeSchema = z.union([
  z.literal("off"),
  z
    .object({
      /** Limits the initiative to these local hours; absent: any time the factory is idle. */
      window: HoursSchema.optional(),
      /** How far proposals go on their own on lines without a `initiative.autonomy` of their own. */
      autonomy: AutonomySchema.default("propose"),
      /** Jobs the initiative opens on its own per local day, across every line; past it, proposals wait for the owner. */
      maxAutoJobsPerDay: z.number().int().min(0).default(3),
      /** Pending scout proposals at which a line's scout stops calling the model; unjam proposals do not count. */
      maxPendingProposals: z.number().int().min(0).default(10),
    })
    .strict(),
]);

/** The research station's daily web reading while the factory is idle, or `off`. */
const ResearchSchema = z.union([
  z.literal("off"),
  z
    .object({
      /** Topics of interest added to every line's research. */
      topics: z.array(z.string().min(1)).default([]),
      /** Notes each line keeps per local day; 0 turns the daily research off. */
      perLinePerDay: z.number().int().min(0).default(1),
      /** What one research run asked for on demand may spend; per-use billing only. */
      usdPerRun: z.number().positive().default(2),
      /**
       * How far every research-born proposal goes on its own, whatever scout declares about it: the stricter of this and
       * the line's autonomy.
       */
      autonomy: AutonomySchema.default("propose"),
    })
    .strict(),
]);

/** The unjam station's diagnosis of what holds the lines up while the factory is idle, or `off`. */
const UnjamSchema = z.union([
  z.literal("off"),
  z
    .object({
      /** Fix jobs and retries the unjam station opens on its own per local day, across every line. */
      maxJobsPerDay: z.number().int().min(0).default(2),
      /** Hours a pull request stays blocked before the unjam station looks at its line during the day, busy factory or not; 0 turns it off. */
      urgentAfterHours: z.number().min(0).default(2),
    })
    .strict(),
]);

/** The recruiter: while the factory is idle, it looks on the web for public agents that fill the lines' gaps, or `off`. */
const RecruitSchema = z.union([
  z.literal("off"),
  z
    .object({
      /** Days between two runs. */
      everyDays: z.number().int().min(1).default(7),
      /** Catalog entries one run may store. */
      perPass: z.number().int().min(0).default(3),
    })
    .strict(),
]);

export const DEFAULT_SIGNATURE_TEXT = "— Hecho con [zero in the loop](https://zerointheloop.com)";
export const DEFAULT_SIGNATURE_TRAILER = "Built-by: zero in the loop <https://zerointheloop.com>";

/** A DNS name the person in charge controls: lowercase, two labels or more, no scheme, port, path or credentials, never a quick tunnel's. */
const TunnelHostname = z
  .string()
  .regex(/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, {
    message: "panel.tunnel.hostname debe ser un nombre DNS en minúsculas como zero.ejemplo.com, sin https://, puerto ni ruta",
  })
  .refine((h) => h !== "trycloudflare.com" && !h.endsWith(".trycloudflare.com"), {
    message: "panel.tunnel.hostname no puede ser de trycloudflare.com: esas direcciones cambian; usá un subdominio de un dominio tuyo",
  });

/** zero in the loop's signature on what the factory builds, or `off`. */
const SignatureSchema = z.union([
  z.literal("off"),
  z
    .object({
      /** Last paragraph of pull requests, issues and comments. */
      text: z.string().min(1).default(DEFAULT_SIGNATURE_TEXT),
      /** Trailer at the end of every commit: one line, `Token: value`. */
      trailer: z.string().regex(/^[A-Za-z0-9-]+: [^\r\n]+$/, "use one line like `Built-by: value`").default(DEFAULT_SIGNATURE_TRAILER),
    })
    .strict(),
]);
export type Signature = { text: string; trailer: string };

/** An OTLP/HTTP collector URL: http or https, never with credentials in it. */
const OtlpEndpointSchema = z.string().refine((value) => {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
  } catch {
    return false;
  }
}, "usá una URL http o https sin usuario ni contraseña (por ejemplo https://api.honeycomb.io/v1/traces)");

/** Optional export of the traces to an OpenTelemetry collector; absent, nothing leaves the machine. */
const TelemetrySchema = z
  .object({
    otlp: z
      .object({
        /** OTLP/HTTP traces endpoint, usually ending in /v1/traces. */
        endpoint: OtlpEndpointSchema,
        /** Header name → secret name, resolved from the environment or the keychain; never the value itself. */
        headers: z
          .record(
            z.string().regex(/^[A-Za-z0-9-]+$/, "nombre de encabezado inválido"),
            z.string().regex(SECRET_NAME, "va el nombre de un secreto (por ejemplo HONEYCOMB_API_KEY), no su valor: guardalo con `zero secret set NOMBRE` o en una variable de entorno"),
          )
          .default({}),
      })
      .strict()
      .optional(),
  })
  .strict();

/** A site for the egress rules: a host name (it covers its subdomains) or an IPv4 address, optionally with `:port`. */
export const SiteSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?::\d{1,5})?$/, "use a site name like example.com or example.com:8443");

/**
 * Any headless agent CLI. `{prompt}` and `{model}` are substituted; without `{prompt}` the prompt goes to stdin.
 * With `protocol: acp` the command is an Agent Client Protocol agent: the prompt goes over JSON-RPC, never on argv.
 */
export const CustomEngineSchema = z
  .object({
    command: z.array(z.string()).min(1),
    readArgs: z.array(z.string()).default([]),
    writeArgs: z.array(z.string()).default([]),
    modelArgs: z.array(z.string()).default([]),
    /** Environment variables (credentials) this engine needs inside the isolation box. */
    secrets: z.array(z.string()).default([]),
    /** Sites this engine must reach (its model's API); allowed by the egress gate in every mode. */
    hosts: z.array(SiteSchema).default([]),
    /** `cli` (the default): the prompt goes in `{prompt}` or on stdin. `acp`: the agent speaks ACP on stdio. */
    protocol: z.enum(["cli", "acp"]).optional(),
  })
  .superRefine((def, ctx) => {
    if (def.protocol !== "acp") return;
    for (const key of ["command", "readArgs", "writeArgs", "modelArgs"] as const) {
      if (def[key].some((a) => a.includes("{prompt}"))) {
        ctx.addIssue({ code: "custom", path: [key], message: "un motor ACP recibe el pedido por el protocolo: sacá {prompt}" });
      }
    }
  });

/** The stations zero itself defines; a custom agent never takes one of their names. */
export const FIXED_STATIONS = ["spec", "build", "verify", "review", "security", "integrate", "reply", "scout", "research", "unjam", "recruit"] as const;

/**
 * A project's own agent. `review`: a read-only reviewer that runs after review
 * and security, on the same change. `build`: it writes in the work copy, after
 * build and before verify, so all it touches goes through every check. It adds
 * to the line; it never replaces or skips a fixed station, and nothing lets one
 * that writes run after verify. `conflict`: it writes in the work copy when
 * merging the base leaves conflicts, before build; zero checks its resolution.
 */
export const CustomAgentSchema = z
  .object({
    name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "usá minúsculas, dígitos y guiones"),
    /** Its instructions, relative to the line's repository (line agents) or to the factory folder (global agents). */
    instructions: z.string().min(1).optional(),
    type: z.enum(["review", "build", "conflict"], { error: "el tipo de un agente a medida tiene que ser review o build, o conflict para resolver conflictos" }).default("review"),
    /** Where it runs in the line, derived from its type; a reviewer may still say `review`. */
    after: z.string({ error: "after tiene que ser un texto" }).optional(),
    /** Derived from its type: whatever a reviewer writes is discarded. */
    access: z.string({ error: "access tiene que ser un texto" }).optional(),
    /** Reviewers only. True: its verified high or critical findings send the change back to build, like review. False: it only reports. */
    blocking: z.boolean().optional(),
    /** `build` only: run only when the change touches one of these globs. Empty: on every job. */
    files: z.array(z.string().min(1, "los patrones de files no pueden estar vacíos")).optional(),
    engine: z.string().optional(),
    model: z.string().optional(),
    maxTurns: z.number().int().positive().default(40),
    timeoutMinutes: z.number().positive().default(15),
    skills: z.array(z.string().min(1)).default([]),
  })
  .strict()
  .superRefine((a, ctx) => {
    const issue = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [field], message });
    if (a.type === "build") {
      if (a.after !== undefined) issue("after", `el agente "${a.name}" escribe: un agente que escribe corre entre build y verify, sin after`);
      if (a.access !== undefined && a.access !== "write") issue("access", `el agente "${a.name}" escribe: su access solo puede ser write`);
      if (a.blocking === false) issue("blocking", `el agente "${a.name}" escribe: si falla, falla el intento, así que no puede ser blocking: false`);
    } else if (a.type === "conflict") {
      if (a.after !== undefined) issue("after", `el agente "${a.name}" resuelve conflictos: corre al traer la rama base, antes de build, sin after`);
      if (a.access !== undefined && a.access !== "write") issue("access", `el agente "${a.name}" resuelve conflictos: su access solo puede ser write`);
      if (a.blocking === false) issue("blocking", `el agente "${a.name}" resuelve conflictos: no puede ser blocking: false`);
      if (a.files !== undefined) issue("files", `el agente "${a.name}" resuelve conflictos: files solo vale con type: build`);
    } else {
      if (a.after !== undefined && a.after !== "review") issue("after", `un agente de revisión solo puede correr después de review; para escribir antes de verify usá type: build`);
      if (a.access !== undefined && a.access !== "read") issue("access", `un agente de revisión solo puede ser de lectura (access: read); para escribir usá type: build`);
      if (a.files !== undefined) issue("files", `el agente "${a.name}" es de revisión: files solo vale con type: build`);
    }
  })
  .transform((a) => {
    const writes = a.type !== "review";
    return {
      ...a,
      instructions: a.instructions ?? `.zero/agents/${a.name}.md`,
      after: (a.type === "conflict" ? "conflict" : writes ? "build" : "review") as "build" | "review" | "conflict",
      access: (writes ? "write" : "read") as "write" | "read",
      blocking: writes || (a.blocking ?? true),
      files: a.files ?? [],
    };
  });

/** A package name as npm accepts it, optionally scoped; nothing a shell or npm could read as something else. */
export const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

/** A machine, or an ordered list of them (failover); a bare name pins as always. */
const MachineListSchema = z.union([z.string().trim().min(1), z.array(z.string().trim().min(1)).min(1, "la lista de máquinas no puede estar vacía")]);

/** `takeoverMinutes` absent: `distributed.leaseMinutes`. */
const FailoverSchema = z
  .object({
    takeoverMinutes: z.number().positive().optional(),
    returnToPrimary: z.enum(["when-idle", "never"]).default("when-idle"),
    lateRunMinutes: z.number().min(0).default(60),
  })
  .strict();

/**
 * An installed agent package: where it is, and what the owner lets it do. The
 * engine and the model are chosen here, never by the package's own manifest.
 */
export const PackageEntrySchema = z
  .object({
    /** A local folder: relative to the factory file's folder, or absolute. */
    path: z.string().min(1).optional(),
    /** A package installed in `<ZERO_HOME>/packages/node_modules`. */
    npm: z.string().regex(NPM_NAME, "usá un nombre de paquete npm válido").optional(),
    /** The git source it came from; `path` is its clone and `commit` what is checked out there. */
    git: z
      .string()
      .refine((s) => !("error" in parseGitSource(s)), "usá una fuente git válida, https o ssh y sin credenciales en la URL")
      .optional(),
    commit: z.string().regex(/^[0-9a-f]{40,64}$/, "va el SHA completo del commit instalado").optional(),
    /** `estable`: it only takes the released versions of its remote; absent: the reference of its source. */
    channel: z.enum(["estable"]).optional(),
    /** True: zero may import the package's stations, which run with the owner's permissions. */
    allowCode: z.boolean().default(false),
    /** What its stations receive as `ctx.config`. */
    config: z.unknown().optional(),
    engine: z.string().min(1).optional(),
    model: z.string().min(1).optional(),
    /** The only machine its stations may run on, by name or id; absent: any. A list is an ordered failover: the first alive one runs them. */
    machine: MachineListSchema.optional(),
    /** The same for single stations, by name; it wins over `machine`. */
    machines: z.record(z.string(), MachineListSchema).optional(),
    /** How a list of machines hands a station over; absent: the defaults. */
    failover: FailoverSchema.optional(),
  })
  .strict()
  .refine((p) => (p.path === undefined) !== (p.npm === undefined), "cada paquete lleva exactamente uno de path o npm")
  .refine((p) => (p.git === undefined ? p.commit === undefined : p.path !== undefined && p.commit !== undefined && p.npm === undefined), "git va junto a path y commit, y sin npm")
  .superRefine((p, ctx) => {
    if (p.channel === undefined) return;
    const problem = stableChannelProblem(p.git);
    if (problem) ctx.addIssue({ code: "custom", path: ["channel"], message: problem });
  });
export type PackageEntry = z.output<typeof PackageEntrySchema>;
export type Failover = z.output<typeof FailoverSchema>;

/** `zero`: the factory authors its commits. `owner`: the identity git config resolves in the line's repository does; zero stays the committer. */
export const COMMIT_AUTHORS = ["zero", "owner"] as const;
export type CommitAuthor = (typeof COMMIT_AUTHORS)[number];

/** A Jira Cloud site: an https origin with no credentials or path, kept without its trailing slash. */
const JiraSiteSchema = z
  .string()
  .refine((raw) => {
    try {
      const u = new URL(raw);
      return u.protocol === "https:" && !u.username && !u.password && (u.pathname === "/" || u.pathname === "") && !u.search && !u.hash && !raw.includes("@");
    } catch {
      return false;
    }
  }, "an https address with no credentials or path, such as https://acme.atlassian.net")
  .transform((raw) => new URL(raw).origin);

/** An archived line: only its name is read; the rest of its keys are kept as they were, for `zero line restore`. */
export const ArchivedLineSchema = z.looseObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase letters, digits and dashes"),
  repo: z.string().optional(),
});

/** The platforms a line may say it runs on. */
export const LINE_PLATFORMS = ["win32", "darwin", "linux"] as const;

export const LineSchema = z.object({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase letters, digits and dashes"),
  /** Local git repository the line works on. */
  repo: z.string().min(1),
  baseBranch: z.string().default("main"),
  /** Run once in every fresh work copy, e.g. `npm ci`. */
  setup: z.array(z.string()).default([]),
  /** Must all pass before a change goes to review. */
  verify: z.array(z.string()).default([]),
  /** Minutes each verify command may take (20 when absent). Zero raises it on its own to twice what the slowest recent passing run took. */
  verifyTimeoutMinutes: z.number().positive().optional(),
  integrate: z.enum(["merge", "branch", "pull-request"]).default("merge"),
  remote: z.string().default("origin"),
  maxAttempts: z.number().int().min(1).default(3),
  /** Take GitHub issues carrying this label as requests (polled from the line's remote). Off when absent. */
  issues: z.object({ label: z.string().min(1).default("zero") }).optional(),
  /**
   * Take issues of this Linear team (its key, e.g. `ENG`) carrying the label as requests. Off when absent.
   * Strict: the key never goes here, only in the secret LINEAR_API_KEY.
   */
  linear: z.object({ team: z.string().min(1), label: z.string().min(1).default("zero") }).strict().optional(),
  /** Take the issues of a Jira Cloud project carrying this label as requests. Strict: its credentials live in the secret store, never here. */
  jira: z
    .object({ site: JiraSiteSchema, project: z.string().regex(/^[A-Z][A-Z0-9_]+$/, "a Jira project key, such as ABC"), label: z.string().min(1).default("zero") })
    .strict()
    .optional(),
  /** With `pull-request`: merge it once every GitHub check passed and it has no conflicts. */
  autoMerge: z.boolean().default(false),
  /**
   * With `pull-request`: how zero confirms a merged change reached production. The issue stays open until every
   * declared check passes on the merge commit, or `timeoutMinutes` pass. Off when absent.
   */
  deploy: z
    .object({
      /** GitHub Actions workflows (name or file name) whose run on the merge commit must succeed. */
      workflows: z.array(z.string().min(1)).optional(),
      /** GitHub deployment environments whose deployment of the merge commit must succeed. */
      deployments: z.array(z.string().min(1)).optional(),
      /** A shell command run in the line's repository that must exit 0. */
      command: z.string().min(1).optional(),
      timeoutMinutes: z.number().positive().default(60),
    })
    .strict()
    .optional(),
  /**
   * With `pull-request`: a change that adds migrations and code that needs them is delivered in two pull requests,
   * the migrations (with `alongside`) first. `applied` names the GitHub Actions workflows that confirm, on the merge
   * commit of the first one, that the migration was applied. Off when absent.
   */
  migrations: z
    .object({
      deliver: z.enum(["first"]),
      /** Globs of the migration files. */
      paths: z.array(z.string().min(1)).min(1).default(() => ["**/migrations/**/*.sql"]),
      /** Globs of files that travel with the migrations, such as generated types and their tests. */
      alongside: z.array(z.string().min(1)).default([]),
      applied: z
        .object({ workflows: z.array(z.string().min(1)).min(1), timeoutMinutes: z.number().positive().default(60) })
        .strict()
        .optional(),
    })
    .strict()
    .optional(),
  /**
   * Dependabot alerts of the line's GitHub repository: `off`, `notify` (only shown) or `jobs` (one job per package
   * for open alerts at or above `minSeverity`; the rest are only shown).
   */
  securityAlerts: z
    .object({ mode: z.enum(["off", "notify", "jobs"]).default("jobs"), minSeverity: z.enum(["low", "medium", "high", "critical"]).default("high") })
    .strict()
    .prefault({}),
  /**
   * The external services the line's app uses, for the monthly report's costs. Strict: only identifiers go here,
   * their tokens live in the secret store (GITHUB_BILLING_TOKEN, VERCEL_TOKEN, SUPABASE_ACCESS_TOKEN).
   */
  services: z
    .object({
      /** GitHub Actions of the line's repository; account and repository come from the line's remote when absent. */
      github: z
        .object({
          account: z.string().min(1).optional(),
          type: z.enum(["user", "organization"]).default("user"),
          repository: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "owner/repo").optional(),
        })
        .strict(),
      vercel: z.object({ project: z.string().min(1), team: z.string().min(1).optional() }).strict(),
      supabase: z.object({ project: z.string().min(1), organization: z.string().min(1).optional() }).strict(),
    })
    .partial()
    .strict()
    .optional(),
  /** Per-agent additions for this line only; unknown agents are refused. */
  stations: z
    .object({ spec: LineSkillsSchema, build: LineSkillsSchema, review: LineSkillsSchema, security: LineSkillsSchema, reply: LineSkillsSchema, scout: LineSkillsSchema, research: ResearchLineSchema, unjam: LineSkillsSchema, recruit: LineSkillsSchema, ui: UiLineSchema })
    .partial()
    .strict()
    .optional(),
  /** How far the initiative goes on its own on this line; absent: the global `initiative.autonomy`. */
  initiative: z
    .object({
      autonomy: AutonomySchema.optional(),
      /** This line's pending-proposal cap; absent: the global `initiative.maxPendingProposals`. */
      maxPendingProposals: z.number().int().min(0).optional(),
    })
    .strict()
    .optional(),
  /** This line's signature; replaces the global one entirely. */
  signature: SignatureSchema.optional(),
  /** This line's own agents, after the global ones. */
  agents: z.array(CustomAgentSchema).default([]),
  /** Who authors this line's commits; absent: the global `commitAuthor`. */
  commitAuthor: z.enum(COMMIT_AUTHORS).optional(),
  /** Globs of files this line versions on purpose, though they are shaped like the factory's operation output (`operationArtifacts`). */
  allowedArtifacts: z.array(z.string()).default([]),
  /** The platforms this line can be worked on; absent: any. A machine of a distributed factory on another one does not clone it. */
  platforms: z.array(z.enum(LINE_PLATFORMS)).min(1).optional(),
  /** Globs of protected paths approved for good on this line: verify lets them through without asking. Only the person in charge sets it (the file or the terminal), never the chat. */
  protectedApprovals: z.array(z.string().min(1)).default([]),
  /** Ask OSV and deps.dev about the npm dependencies each attempt adds, before review. Off: it tells them the dependencies' names. */
  checkDependencies: z.boolean().default(false),
  /** Run Opengrep on the diff after verify and give security its findings as data; `rules` is a folder of the line's repository. Absent: off. */
  checkCode: z
    .object({ rules: z.string().min(1).refine((p) => !isAbsolute(p) && !/^[a-zA-Z]:/.test(p) && !p.split(/[\\/]/).includes(".."), "rules must be a relative path inside the repository") })
    .optional(),
  /** Run the line's mutation tool on the lines the attempt changed, after verify, and give review the surviving mutants as data. Absent: off. */
  checkMutation: z
    .object({
      command: z.string().min(1).refine((c) => c.includes("{mutate}"), "command must contain {mutate}"),
      report: z
        .string()
        .min(1)
        .refine((p) => !isAbsolute(p) && !/^[a-zA-Z]:/.test(p) && !p.split(/[\\/]/).includes(".."), "report must be a relative path inside the repository")
        .default("reports/mutation/mutation.json"),
      globs: z.array(z.string().min(1)).min(1).default(() => [...DEFAULT_MUTATION_GLOBS]),
      timeoutMinutes: z.number().int().min(1).max(120).default(10),
    })
    .strict()
    .optional(),
  /** Run zero's performance reviewer on every change, after security, and give build the `zero:performance` skill. Absent: off. */
  performance: z.boolean().optional(),
  /** Run zero's accessibility reviewer on every change, after security, and give build the `zero:accessibility` skill. Absent: off. */
  accessibility: z.boolean().optional(),
  /** End every pull request the line opens with a `## Para aprender` section that explains the change to someone who does not program: one more agent call each. */
  learning: z.boolean().default(true),
  /** The package that created this line on a local repository of its own (`ctx.repos.create`); idle stations leave it alone. */
  package: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase letters, digits and dashes").optional(),
});

/** The package a line belongs to, if a package created it. */
export const ownedBy = (line: { package?: string }): string | undefined => line.package;

/** Permission modes that approve everything without asking; a remote session never starts with one. */
export const SKIPPING_MODE = /bypass|dangerous|skip|yolo|auto-?approve|accept-?all|allow-?all/i;

/** A chat client's session kept on by zero, so the person in charge can talk to this machine from outside. Off when absent. */
const RemoteSessionSchema = z
  .object({
    enabled: z.boolean().default(true),
    client: z.string().trim().min(1),
    /** The folder the client works in; absent: the factory file's folder. */
    cwd: z.string().min(1).optional(),
    /** The name the session shows to connect to it. */
    name: z.string().trim().min(1).optional(),
    checkMinutes: z.number().int().min(1, "checkMinutes tiene que ser un entero de 1 o más").default(5),
    /** The only machine it runs on, by name; absent: this one. */
    machine: z.string().trim().min(1).optional(),
    /** Absent: the client's normal mode. A mode that skips approvals is refused. */
    permissionMode: z
      .string()
      .trim()
      .min(1)
      .refine((m) => !SKIPPING_MODE.test(m), "una sesión remota no puede arrancar con un modo de permisos que aprueba todo sin preguntar")
      .optional(),
    /** Machines that may take it over, in order, through the same lease as the stations' failover. */
    failover: z.array(z.string().trim().min(1)).min(1, "la lista de máquinas no puede estar vacía").optional(),
  })
  .strict();
export type RemoteSessionConfig = z.output<typeof RemoteSessionSchema>;

export const FactorySchema = z
  .object({
    version: z.literal(1).default(1),
    level: z.enum(LEVELS).default("L3"),
    /** `container` runs setup, agents and verification inside the isolation box; `worktree` runs them on this machine. */
    isolation: z.enum(["worktree", "container"]).default("container"),
    box: z
      .object({
        /** Container runtime; `auto` prefers Podman, then Docker. */
        runtime: z.enum(["auto", "podman", "docker"]).default("auto"),
        cpus: z.number().positive().default(2),
        memoryGb: z.number().positive().default(4),
        pids: z.number().int().positive().default(512),
      })
      .prefault({}),
    /** What the isolation box may reach on the internet. Every connection goes through zero's gate and is recorded. */
    egress: z
      .object({
        /** `blocklist`: everything leaves except suspicious and blocked sites. `allowlist`: only allowed sites and the engines' own. */
        mode: z.enum(["blocklist", "allowlist"]).default("blocklist"),
        allow: z.array(SiteSchema).default([]),
        block: z.array(SiteSchema).default([]),
      })
      .prefault({}),
    engine: z.string().default("claude"),
    engines: z.record(z.string(), CustomEngineSchema).default({}),
    /** `off` starts Codex without its own sandbox, where it does not work; zero then checks read-only calls itself. Only the owner decides it: in this file, never from the chat. */
    codex: z.object({ sandbox: z.enum(["on", "off"]).default("on") }).strict().prefault({}),
    /** Start the factory when the owner logs in (a user-level entry, see autostart.ts). Only the owner decides it: `zero autostart`, `zero setup` or this file, never the chat. */
    autostart: z.boolean().default(false),
    /** Keep the machine from sleeping by inactivity: `working` only while jobs or package stations run, `always` while the factory is on, `off` never (see keep-awake.ts). */
    keepAwake: z.enum(["working", "always", "off"], { error: "keepAwake tiene que ser working, always u off" }).default("working"),
    /** Linux only: also inhibit the lid switch (the laptop stays on with the lid closed; it can overheat). */
    keepAwakeLid: z.boolean({ error: "keepAwakeLid tiene que ser true o false" }).default(false),
    /** Replacement engines, in order, for stations whose engine is paused by its plan. Only these are ever used. */
    fallback: z.array(FallbackSchema).default([]),
    /** Jobs running at once across all lines; each line runs one job at a time. */
    concurrency: z.number().int().min(1).default(2),
    /** Setup and verify commands running on this machine at once, across jobs (the box has its own limits). The rest wait their turn. */
    commandConcurrency: z.number().int().min(1).default(1),
    limits: z
      .object({
        /** 0 = only free engines. */
        /** Calls billed per use only; subscription plans are limited by their own usage windows. 0 = only free engines. */
        usdPerDay: z.number().nonnegative().default(10),
        /** Per-use billing only, like `usdPerDay`. */
        usdPerJob: z.number().positive().default(3),
        /** Share of each subscription window (5 hours, week) the factory leaves to the owner, in percent. 0 = use the whole plan. */
        reservePercent: z.number().min(0).max(99).default(0),
        /** What the idle-time stations (scout, research and the packages' stations) may spend together per initiative period; per-use billing only. */
        usdPerInitiative: z.number().nonnegative().default(1),
        protectedPaths: z.array(z.string()).default([".github/**", ".zero/**", ".claude/**", ".agents/**", ".mcp.json", ".env", ".env.*", "**/*.pem", "**/*.key"]),
      })
      .prefault({}),
    approvals: z
      .object({
        timeoutHours: z.number().positive().default(24),
        onTimeout: z.enum(["approve", "reject"]).default("reject"),
      })
      .prefault({}),
    stations: z
      .object({
        spec: stationSchema({ maxTurns: 40, timeoutMinutes: 15 }).prefault({}),
        build: stationSchema({ maxTurns: 150, timeoutMinutes: 45 }).prefault({}),
        review: stationSchema({ maxTurns: 40, timeoutMinutes: 15 }).prefault({}),
        /** A second, security-only read; give it another engine for an independent look. */
        security: stationSchema({ maxTurns: 40, timeoutMinutes: 15 }).prefault({}),
        /** Answers the owner's comments on an issue; no repository, only the facts zero computes. */
        reply: stationSchema({ maxTurns: 5, timeoutMinutes: 5 }).prefault({}),
        /** Proposes work on its own while the factory is idle; read-only, never builds anything. */
        scout: stationSchema({ maxTurns: 40, timeoutMinutes: 15 }).prefault({}),
        /** Reads the web once a day for skills, MCP servers and technologies; read-only, never installs anything. */
        research: stationSchema({ maxTurns: 40, timeoutMinutes: 15 }).prefault({}),
        /** Diagnoses what holds the lines up while the factory is idle; read-only, never fixes anything itself. */
        unjam: stationSchema({ maxTurns: 40, timeoutMinutes: 15 }).prefault({}),
        /** Looks on the web for public agents for the catalog while the factory is idle; read-only, never adds or installs anything. */
        recruit: stationSchema({ maxTurns: 40, timeoutMinutes: 20 }).prefault({}),
      })
      .prefault({}),
    /** Absent: on, at any hour the factory is idle. */
    initiative: InitiativeSchema.default({ autonomy: "propose", maxAutoJobsPerDay: 3, maxPendingProposals: 10 }),
    /** Absent: on, one note per line with a research skill per day. */
    research: ResearchSchema.default({ topics: [], perLinePerDay: 1, usdPerRun: 2, autonomy: "propose" }),
    /** Absent: on, with the initiative's gates, at most two jobs a day. */
    unjam: UnjamSchema.default({ maxJobsPerDay: 2, urgentAfterHours: 2 }),
    /** Absent: on, with the initiative's gates, once a week, at most three findings a run. */
    recruit: RecruitSchema.default({ everyDays: 7, perPass: 3 }),
    /** Absent: on, with the default texts. */
    signature: SignatureSchema.default({ text: DEFAULT_SIGNATURE_TEXT, trailer: DEFAULT_SIGNATURE_TRAILER }),

    /** Absent: traces stay only in state.db. */
    telemetry: TelemetrySchema.optional(),
    /** Absent: off. Only the person in charge turns it on, in this file. */
    selfUpdate: z
      .object({
        enabled: z.boolean().default(false),
        remote: z.string().min(1).default("origin"),
        /** Absent: the install folder's checked-out branch. */
        branch: z.string().min(1).optional(),
        startTimeoutSeconds: z.number().int().min(10).default(120),
        /** Only released versions, or whatever enters the branch. Absent: the latter, and nothing of it is shown. */
        channel: z.enum(["estable", "ultimo"]).optional(),
      })
      .strict()
      .prefault({}),
    /** Absent: a single-machine factory, as always. Machines that share a factory coordinate through this private repository. */
    distributed: z
      .object({
        repository: z.string().regex(/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/, "el repositorio de coordinación tiene que tener la forma cuenta/nombre"),
        heartbeatSeconds: z.number().int().min(30).default(60),
        leaseMinutes: z.number().int().min(2).default(10),
        /** Absent: the host name. */
        machine: z.string().min(1).optional(),
        /** How the other machines reach this one's panel, announced in the heartbeat; absent: they do not. */
        panelUrl: z.string().refine(isPrivateUrl, PRIVATE_URL_HELP).optional(),
      })
      .strict()
      .refine((d) => d.leaseMinutes * 60 >= d.heartbeatSeconds * 3, {
        path: ["leaseMinutes"],
        message: "el plazo tiene que durar al menos tres latidos",
      })
      .optional(),
    remoteSession: RemoteSessionSchema.optional(),
    townhall: z.object({ recallLimit: z.number().int().min(0).default(30) }).prefault({}),
    /** The control panel, served by the daemon; port 0 turns it off. Inside a container, 0.0.0.0 lets compose publish it. */
    panel: z
      .object({
        port: z.number().int().min(0).max(65535).default(4848),
        host: z.string().min(1).default("127.0.0.1"),
        /** A Cloudflare named tunnel's fixed public hostname; its token is the secret CLOUDFLARE_TUNNEL_TOKEN, never the file. */
        tunnel: z.object({ hostname: TunnelHostname }).strict().optional(),
      })
      .prefault({}),
    /** Custom agents for every line, before each line's own. */
    agents: z.array(CustomAgentSchema).default([]),
    /** Installed agent packages; what they bring is loaded by `src/packages.ts`, never written here. */
    packages: z.array(PackageEntrySchema).default([]),
    /** Who authors the factory's commits on lines that do not say; zero is always the committer. */
    commitAuthor: z.enum(COMMIT_AUTHORS).default("zero"),
    lines: z.array(LineSchema).default([]),
    /** Lines taken out of work with `zero line archive`: each entry keeps every key it had, and `zero line restore` puts it back. */
    archivedLines: z.array(ArchivedLineSchema).default([]),
  })
  .superRefine((cfg, ctx) => {
    const known = [...BUILT_IN_ENGINES, ...Object.keys(cfg.engines)];
    const lists = [
      { path: ["fallback"], list: cfg.fallback },
      ...Object.entries(cfg.stations).map(([name, s]) => ({ path: ["stations", name, "fallback"], list: s.fallback ?? [] })),
    ];
    for (const { path, list } of lists) {
      for (const [i, item] of list.entries()) {
        const engine = typeof item === "string" ? item : item.engine;
        if (!known.includes(engine)) {
          ctx.addIssue({ code: "custom", path: [...path, i], message: `el motor de reemplazo "${engine}" no existe; motores conocidos: ${known.join(", ")}` });
        }
      }
    }
    const checkAgents = (agents: CustomAgent[], path: (string | number)[], taken: Set<string>) => {
      for (const [i, agent] of agents.entries()) {
        // An agent with a bad field never went through its transform; that problem is already reported.
        if (!agent.instructions) continue;
        const at = [...path, i];
        const issue = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [...at, field], message });
        if ((FIXED_STATIONS as readonly string[]).includes(agent.name)) issue("name", `el agente "${agent.name}" usa el nombre de una estación fija de zero; elegí otro`);
        else if (taken.has(agent.name)) issue("name", `el agente "${agent.name}" está repetido para la misma línea`);
        taken.add(agent.name);
        const problem = instructionsProblem(agent.instructions);
        if (problem) issue("instructions", `el agente "${agent.name}": ${problem}`);
        if (agent.engine && !known.includes(agent.engine)) issue("engine", `el agente "${agent.name}" usa el motor "${agent.engine}", que no existe; motores conocidos: ${known.join(", ")}`);
      }
    };
    // Zero's own reviewers take their names on the lines that turn them on.
    const reserved = [
      { name: PERFORMANCE_AGENT, on: (l: LineConfig) => l.performance, what: "el revisor de rendimiento de zero en las líneas con performance: true" },
      { name: ACCESSIBILITY_AGENT, on: (l: LineConfig) => l.accessibility, what: "el revisor de accesibilidad de zero en las líneas con accessibility: true" },
    ];
    for (const r of reserved) {
      const builtInTaken = (agents: CustomAgent[], path: (string | number)[]) => {
        for (const [i, agent] of agents.entries()) {
          if (agent.name === r.name) ctx.addIssue({ code: "custom", path: [...path, i, "name"], message: `el agente "${r.name}" es ${r.what}; elegí otro nombre` });
        }
      };
      if (cfg.lines.some((l) => r.on(l))) builtInTaken(cfg.agents, ["agents"]);
      for (const [i, line] of cfg.lines.entries()) if (r.on(line)) builtInTaken(line.agents, ["lines", i, "agents"]);
    }
    checkAgents(cfg.agents, ["agents"], new Set());
    for (const [i, entry] of cfg.packages.entries()) {
      if (entry.engine && !known.includes(entry.engine)) ctx.addIssue({ code: "custom", path: ["packages", i, "engine"], message: `el paquete usa el motor "${entry.engine}", que no existe; motores conocidos: ${known.join(", ")}` });
    }
    const archived = new Set<string>();
    for (const [i, entry] of cfg.archivedLines.entries()) {
      if (archived.has(entry.name)) ctx.addIssue({ code: "custom", path: ["archivedLines", i, "name"], message: `duplicate archived line "${entry.name}"` });
      archived.add(entry.name);
    }
    const seen = new Set<string>();
    for (const [i, line] of cfg.lines.entries()) {
      checkAgents(line.agents, ["lines", i, "agents"], new Set(cfg.agents.map((a) => a.name)));
      if (seen.has(line.name)) ctx.addIssue({ code: "custom", path: ["lines", i, "name"], message: `duplicate line "${line.name}"` });
      seen.add(line.name);
      if (archived.has(line.name)) {
        ctx.addIssue({ code: "custom", path: ["lines", i, "name"], message: `line "${line.name}" is also in archivedLines` });
      }
      if (line.autoMerge && line.integrate !== "pull-request") {
        ctx.addIssue({ code: "custom", path: ["lines", i, "autoMerge"], message: `autoMerge needs integrate: pull-request (line "${line.name}")` });
      }
      if (line.migrations && line.integrate !== "pull-request") {
        ctx.addIssue({ code: "custom", path: ["lines", i, "migrations"], message: `migrations needs integrate: pull-request (line "${line.name}")` });
      }
      if (line.deploy && line.integrate !== "pull-request") {
        ctx.addIssue({ code: "custom", path: ["lines", i, "deploy"], message: `deploy needs integrate: pull-request (line "${line.name}")` });
      }
      if (line.deploy && !line.deploy.workflows?.length && !line.deploy.deployments?.length && !line.deploy.command) {
        ctx.addIssue({ code: "custom", path: ["lines", i, "deploy"], message: `deploy needs workflows, deployments or command (line "${line.name}")` });
      }
    }
  });

/** A custom agent a package brought, already with its entry's engine and model. */
export type PackageAgent = CustomAgent & { package: string; packageDir: string };

/** A station whose code may run: its entry allows it and its folder is outside the factory's work. */
export interface PackageStation {
  package: string;
  name: string;
  /** Absolute path of the module. */
  module: string;
  /** Absolute path of its agent's instructions; absent: `ctx.runAgent` has nothing to run. */
  instructions?: string;
  /** Full names (`<package>:<skill>`). */
  skills: string[];
  secrets: string[];
  everyMinutes: number;
  /** Local times, `HH:MM`, at which `scheduled` runs; empty: never. */
  schedule: string[];
  timeoutMinutes: number;
  maxTurns: number;
  /** Absent: `ctx.requestJob` refuses every request. */
  requests?: { perLinePerDay: number };
  /** Whether the person in charge may ask for a run of its `pass` outside its period (`zero package run`). */
  onDemand: boolean;
  /** Whether its regular `pass` also runs, in its period, while jobs are queued or running (`busyPass`); false: only in the idle pass. */
  whenBusy: boolean;
  /** Whether it may run on any machine of a list (failover). */
  portable: boolean;
  /** Absent: nothing can be uploaded to it. Extensions in lower case, with the dot. */
  uploads?: { maxMb: number; extensions: string[] };
  /** Permission to create local git repositories with lines of their own (`ctx.repos`); absent: it cannot. */
  repositories?: { perDay: number };
  entry: PackageEntry;
}

/** A read-only panel tab a package declared; `data` is relative to the package's data folder. */
export interface PackageTab {
  name: string;
  title: string;
  data: string;
  categories?: string[];
}

/** What a package lets the person in charge offer to a panel guest; every name is one of its own tabs or stations. */
export interface PackageGuests {
  /** What its guests are told apart by; absent: whoever gets in sees every item. */
  scope?: { name: string; title: string };
  tabs: string[];
  /** Stations with `onDemand`, whose run a guest may ask for. */
  run: string[];
  /** Stations with `uploads`, to which a guest may send a file. */
  upload: string[];
  /** The on-demand stations the manifest offered whole, already counted in `run` and `upload`. */
  stations?: string[];
  /** The scope is the items' category: a guest limited to a part sees only the items of that category. */
  parts?: true;
}

export interface LoadedPackage {
  name: string;
  version: string;
  dir: string;
  /** Its position in `packages`. */
  index: number;
  entry: PackageEntry;
  agents: string[];
  skills: string[];
  /** Every station of its manifest, whether or not its code may run. */
  stations: string[];
  /** Its panel tabs; they show data only, so they need no `allowCode`. */
  tabs: PackageTab[];
  /** Absent: it offers nothing to guests. */
  guests?: PackageGuests;
}

export interface PackageProblem {
  /** The package's name, or its path or npm name when the manifest cannot be read. */
  package: string;
  reason: string;
}

/** What `src/packages.ts` found on disk for the file's `packages`. */
export interface LoadedPackages {
  packages: LoadedPackage[];
  agents: PackageAgent[];
  skills: Skill[];
  stations: PackageStation[];
  problems: PackageProblem[];
}

/** `loadedPackages` never comes from the file: the schema drops that key, and only `src/packages.ts` sets it. */
export type FactoryConfig = z.infer<typeof FactorySchema> & { loadedPackages?: LoadedPackages };
export type LineConfig = z.infer<typeof LineSchema>;
/** A line as the factory file writes it. */
export type LineEntry = z.input<typeof LineSchema>;
export type CustomEngine = z.infer<typeof CustomEngineSchema>;
export type StationName = keyof FactoryConfig["stations"];
export type CustomAgent = z.output<typeof CustomAgentSchema>;

/** Why an agent's instructions path is refused: it must be a relative .md path that stays inside its folder. */
export function instructionsProblem(path: string): string | undefined {
  if (isAbsolute(path) || win32.isAbsolute(path) || /^[a-z]:/i.test(path)) return `las instrucciones tienen que ser una ruta relativa, no "${path}"`;
  if (path.split(/[\\/]/).includes("..")) return `las instrucciones no pueden salir de su carpeta con ".." ("${path}")`;
  if (!/\.md$/i.test(path)) return `las instrucciones tienen que ser un archivo .md ("${path}")`;
  return undefined;
}

/** A custom agent that applies to a line, and where its instructions live: the line's repository, the factory folder or its package. */
export type LineAgent = CustomAgent & { origin: "factory" | "line" | "package" | "zero"; package?: string; packageDir?: string };

/** The name of zero's own performance reviewer, and the skill it and build get on the lines with `performance: true`. */
export const PERFORMANCE_AGENT = "performance";
export const PERFORMANCE_SKILL = "zero:performance";
/** The name of zero's own accessibility reviewer, and the skill it and build get on the lines with `accessibility: true`. */
export const ACCESSIBILITY_AGENT = "accessibility";
export const ACCESSIBILITY_SKILL = "zero:accessibility";

/** Where zero's own instructions live: `agents/` of its installation, never a repository. */
export const ZERO_AGENTS_DIR = fileURLToPath(new URL("../agents/", import.meta.url));

/** Zero's performance reviewer: read-only and blocking, so only its verified serious findings stop a change. */
const performanceAgent = (): LineAgent => ({
  name: PERFORMANCE_AGENT,
  instructions: `${PERFORMANCE_AGENT}.md`,
  type: "review",
  after: "review",
  access: "read",
  blocking: true,
  files: [],
  maxTurns: 40,
  timeoutMinutes: 15,
  skills: [PERFORMANCE_SKILL],
  origin: "zero",
});

/** Zero's accessibility reviewer: read-only and blocking, so only its verified serious findings stop a change. */
const accessibilityAgent = (): LineAgent => ({
  name: ACCESSIBILITY_AGENT,
  instructions: `${ACCESSIBILITY_AGENT}.md`,
  type: "review",
  after: "review",
  access: "read",
  blocking: true,
  files: [],
  maxTurns: 40,
  timeoutMinutes: 15,
  skills: [ACCESSIBILITY_SKILL],
  origin: "zero",
});

/** Zero's agent that explains a change in its pull request. It never stops a change, so it is not one of `lineAgents` and its name is not reserved. */
export const learningAgent = (): LineAgent => ({
  name: "learning",
  instructions: "learning.md",
  type: "review",
  after: "review",
  access: "read",
  blocking: false,
  files: [],
  maxTurns: 15,
  timeoutMinutes: 5,
  skills: [],
  origin: "zero",
});

/**
 * The custom agents of a line, in order: zero's performance and accessibility reviewers when the line turns them on, the file's global
 * ones, those of the packages, then the line's own. Each type runs in this order at its own point of the line.
 */
export function lineAgents(config: Pick<FactoryConfig, "agents" | "loadedPackages">, line: Pick<LineConfig, "agents" | "performance" | "accessibility">): LineAgent[] {
  return [
    ...(line.performance ? [performanceAgent()] : []),
    ...(line.accessibility ? [accessibilityAgent()] : []),
    ...config.agents.map((a) => ({ ...a, origin: "factory" as const })),
    ...(config.loadedPackages?.agents ?? []).map((a) => ({ ...a, origin: "package" as const })),
    ...line.agents.map((a) => ({ ...a, origin: "line" as const })),
  ];
}

/** Where zero reads a custom agent's instructions: never the job's work copy. */
export function agentInstructionsPath(agent: LineAgent, repo: string, factoryDir: string): string {
  if (agent.origin === "zero") return join(ZERO_AGENTS_DIR, agent.instructions);
  return join(agent.origin === "package" ? agent.packageDir! : agent.origin === "line" ? repo : factoryDir, agent.instructions);
}

/** The engines a custom agent may run on: its own (or the factory's), then the global replacements. */
export function customAgentChain(config: Pick<FactoryConfig, "engine" | "fallback">, agent: Pick<CustomAgent, "engine" | "model">): ChainLink[] {
  const chain: ChainLink[] = [{ engine: agent.engine ?? config.engine, ...(agent.model && { model: agent.model }) }];
  for (const item of config.fallback ?? []) {
    const link = typeof item === "string" ? { engine: item } : { engine: item.engine, ...(item.model && { model: item.model }) };
    if (!chain.some((l) => l.engine === link.engine)) chain.push(link);
  }
  return chain;
}

/** Every station that runs an agent, in line order. */
export const AGENT_STATIONS: readonly StationName[] = ["spec", "build", "review", "security", "reply", "scout", "research", "unjam", "recruit"];

/** How far the initiative goes on its own on a line: the line's own setting, else the global one. */
export function lineAutonomy(config: Pick<FactoryConfig, "initiative">, line: Pick<LineConfig, "initiative">): Autonomy {
  return line.initiative?.autonomy ?? (config.initiative === "off" ? "propose" : config.initiative.autonomy);
}

/** Pending scout proposals at which the line's scout stops calling the model: the line's own cap, else the global one. */
export function linePendingCap(config: Pick<FactoryConfig, "initiative">, line: Pick<LineConfig, "initiative">): number {
  return line.initiative?.maxPendingProposals ?? (config.initiative === "off" ? 10 : config.initiative.maxPendingProposals);
}

/** Who authors a line's commits: the line's own setting, else the global one. */
export function commitAuthor(config: Pick<FactoryConfig, "commitAuthor">, line: Pick<LineConfig, "commitAuthor">): CommitAuthor {
  return line.commitAuthor ?? config.commitAuthor ?? "zero";
}

/** The signature on what the factory builds for a line: the line's own, else the global one; undefined when off. */
export function lineSignature(config: Pick<FactoryConfig, "signature">, line: Pick<LineConfig, "signature">): Signature | undefined {
  const sig = line.signature ?? config.signature;
  return sig === "off" ? undefined : sig;
}

/** The line's business research skills: names in `business` that are also among its research `skills`. */
export function businessSkills(line: Pick<LineConfig, "stations">): string[] {
  const research = line.stations?.research;
  return research ? research.business.filter((s) => research.skills.includes(s)) : [];
}

/** One engine a station may run on, with its model (absent: the engine's own default). */
export interface ChainLink {
  engine: string;
  model?: string;
}

/**
 * The engines a station may run on, in order: its own first, then its
 * replacements (the station's list, or else the global one). Only the owner's
 * configuration adds engines here.
 */
export function stationChain(config: Pick<FactoryConfig, "engine" | "stations" | "fallback">, station: StationName): ChainLink[] {
  const own = config.stations[station];
  const chain: ChainLink[] = [{ engine: own.engine ?? config.engine, ...(own.model && { model: own.model }) }];
  for (const item of own.fallback ?? config.fallback ?? []) {
    const link = typeof item === "string" ? { engine: item } : { engine: item.engine, ...(item.model && { model: item.model }) };
    if (!chain.some((l) => l.engine === link.engine)) chain.push(link);
  }
  return chain;
}

export class ConfigError extends Error {}

const warnedKeys = new Set<string>();

/** Takes out keys that no longer mean anything, so older files keep loading. `lines[].stations` is strict; the rest of the schema drops them by itself. */
function dropRetiredKeys(raw: unknown): unknown {
  const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  if (!isRecord(raw)) return raw;
  const found: string[] = [];
  if ("social" in raw) found.push("social");
  if (isRecord(raw.stations) && "community" in raw.stations) found.push("stations.community");
  for (const line of Array.isArray(raw.lines) ? raw.lines : []) {
    if (!isRecord(line)) continue;
    if ("social" in line) found.push("lines[].social");
    if (isRecord(line.stations) && "community" in line.stations) {
      found.push("lines[].stations.community");
      delete line.stations.community;
    }
  }
  // The daemon reloads the file on every turn, so each key is only mentioned once per process.
  const fresh = [...new Set(found)].filter((key) => !warnedKeys.has(key));
  if (fresh.length) {
    for (const key of fresh) warnedKeys.add(key);
    log.warn(`zero.factory.yaml: se ignora configuración que ya no existe (${fresh.join(", ")}); podés borrarla del archivo`);
  }
  return raw;
}

const isMap = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Moves a legacy key to its new name; when both are present the new one wins. */
function renameKey(obj: Record<string, unknown>, from: string, to: string): void {
  if (!(from in obj)) return;
  if (!(to in obj)) obj[to] = obj[from];
  delete obj[from];
}

function renameInitiative(owner: Record<string, unknown>): void {
  renameKey(owner, "nightShift", "initiative");
  if (isMap(owner.initiative)) renameKey(owner.initiative, "hours", "window");
}

/** Accepts the keys of earlier versions (`nightShift`, `nightShift.hours`, `limits.usdPerNight`) under their current names. */
function renameLegacyKeys(raw: unknown): unknown {
  if (!isMap(raw)) return raw;
  renameInitiative(raw);
  if (isMap(raw.limits)) renameKey(raw.limits, "usdPerNight", "usdPerInitiative");
  for (const line of Array.isArray(raw.lines) ? raw.lines : []) if (isMap(line)) renameInitiative(line);
  return raw;
}

/** Rewrites the legacy keys of a factory file to the current names, keeping comments; a migrated file comes back unchanged. */
export function migrateFactoryDocument(doc: Document): void {
  const rename = (map: unknown, from: string, to: string): void => {
    if (!isYamlMap(map)) return;
    const pair = map.items.find((i) => isScalar(i.key) && i.key.value === from);
    if (!pair) return;
    if (map.items.some((i) => isScalar(i.key) && i.key.value === to)) map.items = map.items.filter((i) => i !== pair);
    else (pair.key as { value: unknown }).value = to;
  };
  const initiative = (owner: unknown): void => {
    rename(owner, "nightShift", "initiative");
    if (isYamlMap(owner)) rename(owner.get("initiative", true), "hours", "window");
  };
  const root = doc.contents;
  if (!isYamlMap(root)) return;
  initiative(root);
  rename(root.get("limits", true), "usdPerNight", "usdPerInitiative");
  const lines = root.get("lines", true);
  if (isSeq(lines)) for (const line of lines.items) initiative(line);
}

export function parseFactory(text: string): FactoryConfig {
  const secret = findSecret(text);
  if (secret) {
    throw new ConfigError(
      `zero.factory.yaml contiene algo con forma de credencial (${secret.slice(0, 8)}…). Los secretos no se guardan en la definición de la fábrica: usá variables de entorno o la sesión de cada cliente.`,
    );
  }
  const result = FactorySchema.safeParse(renameLegacyKeys(dropRetiredKeys(parse(text))) ?? {});
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`);
    throw new ConfigError(`zero.factory.yaml no es válido:\n- ${issues.join("\n- ")}`);
  }
  return result.data;
}

export async function loadFactory(path: string): Promise<FactoryConfig> {
  if (!existsSync(path)) throw new ConfigError(`No hay fábrica en ${path}. Creala con \`zero init\`.`);
  return parseFactory(await readFile(path, "utf8"));
}

/** Edits `zero.factory.yaml` keeping its comments; never writes a definition the factory would refuse to load. */
export async function editFactory(path: string, edit: (doc: Document) => void): Promise<FactoryConfig> {
  const doc = parseDocument(await readFile(path, "utf8"));
  edit(doc);
  migrateFactoryDocument(doc);
  const text = doc.toString();
  const config = parseFactory(text);
  await writeFile(path, text);
  return config;
}

export interface EffectiveLevel {
  level: Level;
  configured: Level;
  /** Why the effective level is lower than the configured one. */
  reason?: string;
}

/** Whether the isolation box can take work right now, and if not, what is missing in the owner's words. */
export interface BoxAvailability {
  ready: boolean;
  problems: string[];
}

export const BOX_NOT_CHECKED: BoxAvailability = { ready: false, problems: ["la caja todavía no se revisó: corré `zero box status`"] };

const AT_L2 = "la fábrica trabaja en L2 (solo consulta si se toca algo protegido o se agota el presupuesto)";

/** L3 means nobody is watching, so it requires a ready isolation box; without it the factory runs at L2 and says exactly why. */
export function effectiveLevel(cfg: Pick<FactoryConfig, "level" | "isolation">, box: BoxAvailability = BOX_NOT_CHECKED): EffectiveLevel {
  if (cfg.level !== "L3") return { level: cfg.level, configured: cfg.level };
  if (cfg.isolation !== "container") return { level: "L2", configured: "L3", reason: `L3 requiere la caja de aislamiento (isolation: container): ${AT_L2}.` };
  if (box.ready && !box.problems.length) return { level: "L3", configured: "L3" };
  return { level: "L2", configured: "L3", reason: `L3 necesita la caja lista: ${box.problems.join("; ")}. Mientras tanto ${AT_L2}.` };
}

/** Whether `name` is an archived line of the factory file. */
export const isArchived = (cfg: Pick<FactoryConfig, "archivedLines">, name: string): boolean => cfg.archivedLines.some((a) => a.name === name);

/** What is said when something asks for an archived line, in the owner's words. */
export const archivedMessage = (name: string): string => `La línea "${name}" está archivada. \`zero line restore ${name}\` la vuelve a poner a trabajar.`;

export function findLine(cfg: FactoryConfig, name?: string): LineConfig {
  if (name) {
    const line = cfg.lines.find((l) => l.name === name);
    if (!line && isArchived(cfg, name)) throw new ConfigError(archivedMessage(name));
    if (!line) throw new ConfigError(`No existe la línea "${name}". Líneas: ${cfg.lines.map((l) => l.name).join(", ") || "ninguna"}.`);
    return line;
  }
  if (cfg.lines.length === 1) return cfg.lines[0]!;
  if (!cfg.lines.length) throw new ConfigError("La fábrica no tiene líneas. Agregá un repositorio con `zero line add <ruta>`.");
  throw new ConfigError(`Hay varias líneas; indicá cuál: ${cfg.lines.map((l) => l.name).join(", ")}.`);
}
