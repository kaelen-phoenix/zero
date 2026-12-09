import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep, win32 } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { CustomAgentSchema, FIXED_STATIONS, instructionsProblem, loadFactory, ACCESSIBILITY_AGENT, PERFORMANCE_AGENT, type FactoryConfig, type LoadedPackages, type PackageAgent, type PackageEntry, type PackageGuests, type PackageStation, type PackageTab } from "./config.js";
import type { FactoryHome } from "./home.js";
import { SECRET_NAME } from "./keychain.js";
import { log } from "./log.js";
import { skillDescription, type Skill } from "./skills.js";

/** The only version of the package format this zero understands. */
export const PACKAGE_INTERFACE = 1;
export const MANIFEST = "zero-package.yaml";

const NAME = /^[a-z0-9][a-z0-9-]*$/;
const NAME_RULE = "usá minúsculas, dígitos y guiones";
const SCHEDULE_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
/** The largest upload a station may declare. */
export const MAX_UPLOAD_MB = 100;

/** No `engine` or `model` here: which engine runs a third party's agent is up to the package's entry, so they are refused as unknown keys. */
const ManifestAgentSchema = z
  .object({
    name: z.string().regex(NAME, NAME_RULE),
    instructions: z.string().min(1),
    type: z.enum(["review", "build", "conflict"]).default("review"),
    blocking: z.boolean().optional(),
    files: z.array(z.string().min(1)).optional(),
    maxTurns: z.number().int().positive().optional(),
    timeoutMinutes: z.number().positive().optional(),
    skills: z.array(z.string().min(1)).default([]),
  })
  .strict();

const ManifestStationSchema = z
  .object({
    name: z.string().regex(NAME, NAME_RULE),
    /** The code, an ES module exporting `pass`, `scheduled` or both. */
    module: z.string().min(1),
    /** Its agent's instructions; a station that calls no agent needs none. */
    instructions: z.string().min(1).optional(),
    skills: z.array(z.string().min(1)).default([]),
    secrets: z.array(z.string().regex(SECRET_NAME, "va el nombre de un secreto, en mayúsculas, dígitos y _")).default([]),
    everyMinutes: z.number().positive().default(1440),
    /** Local times at which `scheduled` runs, even with the factory busy. */
    schedule: z
      .array(z.string().regex(SCHEDULE_TIME, "va una hora local HH:MM, entre 00:00 y 23:59"))
      .refine((times) => new Set(times).size === times.length, "no puede repetir una hora")
      .default([]),
    timeoutMinutes: z.number().positive().default(10),
    maxTurns: z.number().int().positive().default(40),
    /** Permission to ask the factory for jobs; absent: it cannot. */
    requests: z.object({ perLinePerDay: z.number().int().positive() }).strict().optional(),
    /** The station may run on any machine of a list (failover): its state travels through the coordination. */
    portable: z.boolean().default(false),
    /** Permission for the person in charge to ask for a run of `pass` outside its period. */
    onDemand: z.boolean().default(false),
    /** Its regular `pass` also runs with jobs queued or running, or a self-update waiting to switch. */
    whenBusy: z.boolean().default(false),
    /** Permission for the person in charge to upload a file to it, which asks for an on-demand run. */
    uploads: z
      .object({
        maxMb: z.number().positive().max(MAX_UPLOAD_MB).default(20),
        extensions: z
          .array(z.string().regex(/^\.[a-z0-9]+$/i, "va una extensión como .zip"))
          .min(1)
          .default([".zip"]),
      })
      .strict()
      .optional(),
    /** Permission to create local git repositories, each with a line of its own; at most `perDay` a local day. */
    repositories: z.object({ perDay: z.number().int().positive() }).strict().optional(),
  })
  .strict()
  .refine((s) => !s.uploads || s.onDemand, { message: "uploads necesita onDemand: true", path: ["uploads"] });

const ManifestTabSchema = z
  .object({
    name: z.string().regex(NAME, NAME_RULE),
    title: z.string().trim().min(1).max(60),
    /** A `.json` file of the package's data folder, which its stations write. */
    data: z
      .string()
      .min(1)
      .superRefine((path, ctx) => {
        const problem = pathProblem(path, "de datos del paquete");
        if (problem) ctx.addIssue({ code: "custom", message: problem });
        else if (!/\.json$/i.test(path)) ctx.addIssue({ code: "custom", message: `la ruta "${path}" tiene que ser un archivo .json` });
      }),
    categories: z
      .array(z.string().trim().min(1))
      .refine((names) => new Set(names).size === names.length, "no puede repetir una categoría")
      .optional(),
  })
  .strict();

/** What the panel's guests may be offered: nothing else of the package can reach them. */
const ManifestGuestsSchema = z
  .object({
    /** What tells one guest's part from another's, matched against each item's `scope`. */
    scope: z.object({ name: z.string().regex(NAME, NAME_RULE), title: z.string().trim().min(1).max(60) }).strict().optional(),
    tabs: z.array(z.string()).default([]),
    run: z.array(z.string()).default([]),
    upload: z.array(z.string()).default([]),
    /** Stations with `onDemand` offered whole: their run, and their upload when they take files. */
    stations: z.array(z.string()).optional(),
    /** A guest may be limited to one category of the tabs' items, instead of a `scope`. */
    parts: z.boolean().default(false),
  })
  .strict();

export const ManifestSchema = z
  .object({
    interface: z.literal(PACKAGE_INTERFACE),
    name: z.string().regex(NAME, NAME_RULE),
    version: z.string().min(1),
    agents: z.array(ManifestAgentSchema).default([]),
    /** Folders with a `SKILL.md`; each one's name is the skill's short name. */
    skills: z.array(z.string().min(1)).default([]),
    stations: z.array(ManifestStationSchema).default([]),
    /** Read-only panel tabs, each showing a JSON file of the package's data folder. */
    tabs: z.array(ManifestTabSchema).default([]),
    /** Absent: guests are offered nothing. */
    guests: ManifestGuestsSchema.optional(),
  })
  .strict();
export type PackageManifest = z.output<typeof ManifestSchema>;

/** Why a path of the manifest is refused before looking at the disk. */
export function pathProblem(path: string, folder = "del paquete"): string | undefined {
  if (isAbsolute(path) || win32.isAbsolute(path) || /^[a-z]:/i.test(path)) return `la ruta "${path}" tiene que ser relativa a la carpeta ${folder}`;
  if (path.split(/[\\/]/).includes("..")) return `la ruta "${path}" no puede salir de la carpeta ${folder} con ".."`;
  return undefined;
}

const sameCase = (path: string) => (process.platform === "win32" || process.platform === "darwin" ? path.toLowerCase() : path);

/** Whether `path` is `root` or below it; both already real paths. */
export function isInside(path: string, root: string): boolean {
  const rel = relative(sameCase(root), sameCase(path));
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

/** The real path of something inside the package, or why not: it must exist and stay inside, links included. */
function insidePackage(root: string, path: string): { real: string } | { problem: string } {
  const problem = pathProblem(path);
  if (problem) return { problem };
  let real: string;
  try {
    real = realpathSync(join(root, path));
  } catch {
    return { problem: `la ruta "${path}" no existe en el paquete` };
  }
  return isInside(real, root) ? { real } : { problem: `la ruta "${path}" sale de la carpeta del paquete` };
}

/** The first link inside a skill's folder. None is allowed, wherever it points: a link to elsewhere in the package could chain to a link leaving it, and staging must never bring in files from outside. */
function firstLink(root: string, dir: string): string | undefined {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, e.name);
    if (e.isSymbolicLink()) return relative(root, path);
    if (e.isDirectory()) {
      const found = firstLink(root, path);
      if (found) return found;
    }
  }
  return undefined;
}

class Refused extends Error {}

/** The manifest of a folder, valid in every way that does not depend on other packages; throws `Refused` otherwise. */
export function readManifest(dir: string): PackageManifest {
  const file = join(dir, MANIFEST);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Refused(`no existe la carpeta ${dir}`);
  if (!existsSync(file)) throw new Refused(`no tiene ${MANIFEST} en su raíz`);
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Refused(`${MANIFEST} no se puede leer: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
  }
  const version = raw && typeof raw === "object" ? (raw as Record<string, unknown>).interface : undefined;
  if (version !== PACKAGE_INTERFACE) throw new Refused(`pide la interfaz ${JSON.stringify(version) ?? "(ninguna)"} y este zero soporta la interfaz ${PACKAGE_INTERFACE}`);
  const parsed = ManifestSchema.safeParse(raw);
  if (!parsed.success) throw new Refused(`${MANIFEST} no es válido: ${parsed.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`).join("; ")}`);
  return parsed.data;
}

const need = (found: { real: string } | { problem: string }): string => {
  if ("problem" in found) throw new Refused(found.problem);
  return found.real;
};

/** The skills of a package, from its manifest's folders. */
function packageSkills(manifest: PackageManifest, root: string): Skill[] {
  const out: Skill[] = [];
  for (const path of manifest.skills) {
    const dir = need(insidePackage(root, path));
    if (!statSync(dir).isDirectory() || !existsSync(join(dir, "SKILL.md"))) throw new Refused(`la carpeta de skill "${path}" no tiene SKILL.md`);
    const link = firstLink(root, dir);
    if (link) throw new Refused(`la skill "${path}" tiene un enlace, y en una skill no se aceptan: ${link}`);
    const name = basename(dir);
    if (out.some((s) => s.name === name)) throw new Refused(`la skill "${name}" está repetida`);
    const description = skillDescription(readFileSync(join(dir, "SKILL.md"), "utf8"));
    out.push({ name, fullName: `${manifest.name}:${name}`, source: "package", plugin: manifest.name, dir, ...(description && { description }) });
  }
  return out;
}

/** A short name of the package's own skills as its full name; a package's agents and stations use nothing else. */
function ownSkills(refs: string[], skills: Skill[], who: string): string[] {
  return refs.map((ref) => {
    const skill = skills.find((s) => s.name === ref || s.fullName === ref);
    if (!skill) throw new Refused(`${who} pide la skill "${ref}", que el paquete no trae`);
    return skill.fullName;
  });
}

function packageAgents(manifest: PackageManifest, root: string, entry: PackageEntry, skills: Skill[], taken: Set<string>): PackageAgent[] {
  const seen = new Set<string>();
  return manifest.agents.map((a) => {
    const who = `el agente "${a.name}"`;
    const wrong = instructionsProblem(a.instructions);
    if (wrong) throw new Refused(`${who}: ${wrong}`);
    need(insidePackage(root, a.instructions));
    if ((FIXED_STATIONS as readonly string[]).includes(a.name)) throw new Refused(`${who} usa el nombre de una estación fija de zero`);
    if (taken.has(a.name) || seen.has(a.name)) throw new Refused(`${who} usa un nombre que ya tiene otro agente`);
    seen.add(a.name);
    const parsed = CustomAgentSchema.safeParse({ ...a, skills: ownSkills(a.skills, skills, who), ...(entry.engine && { engine: entry.engine }), ...(entry.model && { model: entry.model }) });
    if (!parsed.success) throw new Refused(`${who}: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
    return { ...parsed.data, package: manifest.name, packageDir: root };
  });
}

function packageStations(manifest: PackageManifest, root: string, entry: PackageEntry, skills: Skill[]): PackageStation[] {
  const seen = new Set<string>();
  return manifest.stations.map((s) => {
    const who = `la estación "${s.name}"`;
    if (seen.has(s.name)) throw new Refused(`${who} está repetida`);
    seen.add(s.name);
    const module = need(insidePackage(root, s.module));
    if (!/\.(?:mjs|js)$/i.test(s.module)) throw new Refused(`${who}: el módulo tiene que ser .mjs o .js ("${s.module}")`);
    if (s.instructions) {
      const wrong = instructionsProblem(s.instructions);
      if (wrong) throw new Refused(`${who}: ${wrong}`);
    }
    if (!s.portable && pinnedMachines(entry, s.name).length > 1) throw new Refused(`${who} no es portable (portable: true) y su entrada le da varias máquinas: correría duplicada`);
    return {
      package: manifest.name,
      name: s.name,
      module,
      ...(s.instructions && { instructions: need(insidePackage(root, s.instructions)) }),
      skills: ownSkills(s.skills, skills, who),
      secrets: s.secrets,
      everyMinutes: s.everyMinutes,
      schedule: s.schedule,
      timeoutMinutes: s.timeoutMinutes,
      maxTurns: s.maxTurns,
      ...(s.requests && { requests: s.requests }),
      onDemand: s.onDemand,
      portable: s.portable,
      whenBusy: s.whenBusy,
      ...(s.uploads && { uploads: { maxMb: s.uploads.maxMb, extensions: s.uploads.extensions.map((e) => e.toLowerCase()) } }),
      ...(s.repositories && { repositories: s.repositories }),
      entry,
    };
  });
}

function packageTabs(manifest: PackageManifest): PackageTab[] {
  const seen = new Set<string>();
  return manifest.tabs.map((t) => {
    if (seen.has(t.name)) throw new Refused(`tabs: la pestaña "${t.name}" está repetida`);
    seen.add(t.name);
    return { name: t.name, title: t.title, data: t.data, ...(t.categories && { categories: t.categories }) };
  });
}

/** What the manifest offers to guests, every name checked against its own tabs and stations. */
function packageGuests(manifest: PackageManifest): PackageGuests | undefined {
  if (!manifest.guests) return undefined;
  const { scope, tabs, stations, parts } = manifest.guests;
  let { run, upload } = manifest.guests;
  if (scope && parts) throw new Refused("guests: scope y parts no van juntos, elegí uno");
  for (const [key, names] of Object.entries({ tabs, run, upload, stations: stations ?? [] })) {
    const repeated = names.find((n, i) => names.indexOf(n) !== i);
    if (repeated !== undefined) throw new Refused(`guests.${key}: "${repeated}" está repetido`);
  }
  for (const name of tabs) if (!manifest.tabs.some((t) => t.name === name)) throw new Refused(`guests.tabs: no existe la pestaña "${name}"`);
  const station = (key: string, name: string) => {
    const found = manifest.stations.find((s) => s.name === name);
    if (!found) throw new Refused(`guests.${key}: no existe la estación "${name}"`);
    return found;
  };
  for (const name of run) if (!station("run", name).onDemand) throw new Refused(`guests.run: la estación "${name}" no tiene onDemand: true`);
  for (const name of upload) if (!station("upload", name).uploads) throw new Refused(`guests.upload: la estación "${name}" no tiene uploads`);
  for (const name of stations ?? []) {
    const found = station("stations", name);
    if (!found.onDemand) throw new Refused(`guests.stations: la estación "${name}" no tiene onDemand: true`);
    if (!run.includes(name)) run = [...run, name];
    if (found.uploads && !upload.includes(name)) upload = [...upload, name];
  }
  if (!tabs.length && !run.length && !upload.length) throw new Refused("guests: no ofrece nada, falta al menos un nombre en tabs, stations, run o upload");
  const byPart = parts ? { scope: { name: "parte", title: "Parte" }, parts: true as const } : scope && { scope };
  return { ...byPart, tabs, run, upload, ...(stations && { stations }) };
}

/** A package's own data folder in ZERO_HOME, where its stations write and its tabs read. */
export const packageDataDir = (home: Pick<FactoryHome, "packageData">, name: string): string => join(home.packageData, name);

/** Where an entry's package lives. */
export function packageFolder(entry: PackageEntry, home: Pick<FactoryHome, "config" | "packages">): string {
  return entry.npm ? join(home.packages, "node_modules", entry.npm) : resolve(dirname(home.config), entry.path!);
}

/** How a package is called before its manifest could be read. */
const entryLabel = (entry: PackageEntry) => entry.npm ?? entry.path!;

/** An entry's package name: its manifest's when that can be read, whether or not the package loads. */
export function entryName(entry: PackageEntry, home: Pick<FactoryHome, "config" | "packages">): string {
  try {
    return readManifest(packageFolder(entry, home)).name;
  } catch {
    return entryLabel(entry);
  }
}

/** The only machine the owner lets a station run on, as the file says it; undefined: any. */
export function pinnedMachine(entry: Pick<PackageEntry, "machine" | "machines">, station: string): string | undefined {
  return pinnedMachines(entry, station)[0];
}

/** The machines the file gives a station, in order of preference; empty: any. One name is a pin, several a failover. */
export function pinnedMachines(entry: Pick<PackageEntry, "machine" | "machines">, station: string): string[] {
  const value = entry.machines && Object.hasOwn(entry.machines, station) ? entry.machines[station] : entry.machine;
  return value === undefined ? [] : typeof value === "string" ? [value] : value;
}

/** Why code from this real folder must not be imported: the jobs' agents can write there. */
function codeRefusal(config: Pick<FactoryConfig, "lines">, home: Pick<FactoryHome, "worktrees" | "jobs">, dir: string): string | undefined {
  const real = (p: string) => {
    try {
      return realpathSync(p);
    } catch {
      return resolve(p);
    }
  };
  for (const line of config.lines) if (isInside(dir, real(line.repo))) return `su carpeta está dentro del repositorio de la línea "${line.name}", donde escriben los agentes`;
  for (const work of [home.worktrees, home.jobs]) if (isInside(dir, real(work))) return `su carpeta está dentro de ${work}, donde escriben los agentes`;
  return undefined;
}

const logged = new Set<string>();

/** Once per distinct message: the daemon loads the packages on every turn of its loop. */
export function warnOnce(message: string, fields?: Record<string, unknown>): void {
  if (logged.has(message)) return;
  logged.add(message);
  log.warn(message, fields);
}

/**
 * What the file's `packages` bring. It never throws: a package that cannot be
 * loaded stays out whole, its problem says why, and the others go on. Its names
 * are only taken once it is in.
 */
export function loadPackages(config: Pick<FactoryConfig, "packages" | "agents" | "lines">, home: Pick<FactoryHome, "config" | "packages" | "worktrees" | "jobs">): LoadedPackages {
  const out: LoadedPackages = { packages: [], agents: [], skills: [], stations: [], problems: [] };
  const taken = new Set([...config.agents, ...config.lines.flatMap((l) => l.agents)].map((a) => a.name));
  // Zero's performance and accessibility reviewers hold their names on every line once one turns them on.
  if (config.lines.some((l) => l.performance)) taken.add(PERFORMANCE_AGENT);
  if (config.lines.some((l) => l.accessibility)) taken.add(ACCESSIBILITY_AGENT);
  for (const [index, entry] of (config.packages ?? []).entries()) {
    let label = entryLabel(entry);
    try {
      const dir = packageFolder(entry, home);
      const manifest = readManifest(dir);
      label = manifest.name;
      if (out.packages.some((p) => p.name === manifest.name)) throw new Refused(`hay otro paquete con el nombre "${manifest.name}"`);
      const root = realpathSync(dir);
      const skills = packageSkills(manifest, root);
      const agents = packageAgents(manifest, root, entry, skills, taken);
      const stations = packageStations(manifest, root, entry, skills);
      const tabs = packageTabs(manifest);
      const guests = packageGuests(manifest);
      for (const a of agents) taken.add(a.name);
      out.packages.push({ name: manifest.name, version: manifest.version, dir: root, index, entry, agents: agents.map((a) => a.name), skills: skills.map((s) => s.fullName), stations: stations.map((s) => s.name), tabs, ...(guests && { guests }) });
      out.agents.push(...agents);
      out.skills.push(...skills);
      const unknown = Object.keys(entry.machines ?? {}).filter((name) => !stations.some((s) => s.name === name));
      // A misspelled name would leave the station it meant free to run anywhere, so none of them runs.
      const pins = unknown.length ? `machines fija estaciones que el paquete no trae (${unknown.join(", ")})` : undefined;
      if (!stations.length) {
        if (pins) out.problems.push({ package: manifest.name, reason: pins });
        continue;
      }
      const names = stations.map((s) => s.name).join(", ");
      const refusal = entry.allowCode ? codeRefusal(config, home, root) : `falta allowCode: true en su entrada para correr código`;
      const refusals = [refusal, pins].filter((r) => r !== undefined);
      if (refusals.length) out.problems.push({ package: manifest.name, reason: `sus estaciones (${names}) no corren: ${refusals.join("; ")}` });
      else out.stations.push(...stations);
    } catch (err) {
      out.problems.push({ package: label, reason: err instanceof Refused ? err.message : `no se pudo cargar: ${err instanceof Error ? err.message : String(err)}` });
    }
  }
  for (const p of out.problems) warnOnce(`paquete ${p.package}: ${p.reason}`);
  return out;
}

/** A definition with what its packages bring. */
export function withPackages(config: FactoryConfig, home: FactoryHome): FactoryConfig {
  return { ...config, loadedPackages: loadPackages(config, home) };
}

/** The factory as everything works with it: the file, plus its packages. */
export async function factoryConfig(home: FactoryHome): Promise<FactoryConfig> {
  return withPackages(await loadFactory(home.config), home);
}

