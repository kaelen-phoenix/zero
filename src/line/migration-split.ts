import { posix } from "node:path";
import type { LineConfig } from "../config.js";
import type { ChangedFile } from "../workspace.js";
import { isTestFile } from "./verify.js";

/**
 * Rules to deliver a change's migrations before the code that needs them (`migrations` of a line): when to split,
 * which files go in each part, which migrations are not safe to apply under the published code, and whether a CI
 * log complains about something a migration adds. Nothing here knows a database provider.
 */

export type MigrationOptions = NonNullable<LineConfig["migrations"]>;

const matches = (path: string, globs: string[]) => globs.some((g) => posix.matchesGlob(path, g));

/** Files that do not use a migration: tests, documentation and specifications. */
const isCode = (path: string) => !isTestFile(path) && !/\.md$/i.test(path) && !path.startsWith("openspec/");

export interface SplitParts {
  /** The migrations and what travels with them: the first pull request. */
  first: ChangedFile[];
  /** Everything else: the second one. */
  rest: ChangedFile[];
}

/** The migrations a change adds. */
export const addedMigrations = (files: ChangedFile[], options: MigrationOptions) => files.filter((f) => f.status === "A" && matches(f.path, options.paths)).map((f) => f.path);

/** The two parts of a change that adds a migration and touches code; undefined when it goes in one pull request. */
export function splitChange(files: ChangedFile[], options: MigrationOptions): SplitParts | undefined {
  if (!addedMigrations(files, options).length) return undefined;
  const isFirst = (f: ChangedFile) => matches(f.path, options.paths) || matches(f.path, options.alongside);
  const first = files.filter(isFirst);
  const rest = files.filter((f) => !isFirst(f));
  return rest.some((f) => isCode(f.path)) ? { first, rest } : undefined;
}

interface Token {
  /** `word`: unquoted; `name`: a quoted identifier; `text`: a string literal; `punct`: anything else. */
  kind: "word" | "name" | "text" | "punct";
  value: string;
}

const TOKEN = /(\s+)|(--[^\n]*)|(\/\*[\s\S]*?\*\/)|([eE]'(?:\\[\s\S]|''|[^'\\])*')|('(?:''|[^'])*')|("(?:""|[^"])*"|`(?:``|[^`])*`)|(\$([A-Za-z_]\w*)?\$[\s\S]*?\$\8\$)|([A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*)|(\/\*|['"`]|\$(?:[A-Za-z_]\w*)?\$)|([\s\S])/y;

/**
 * The statements of a migration as tokens, without comments. Undefined when it cannot be read the same way by
 * every database: something left open, a nested or executable comment, a backslash before a closing quote, or a
 * `--` glued to text that hides a `;` (not a comment in MySQL).
 */
function statements(sql: string): Token[][] | undefined {
  const found: Token[][] = [];
  let current: Token[] = [];
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(sql); m; m = TOKEN.exec(sql)) {
    const [, space, line, block, escaped, text, name, dollar, , word, open, punct] = m;
    if (space !== undefined) continue;
    if (line !== undefined) {
      if (/^--[^\s>-].*;/.test(line)) return undefined;
    } else if (block !== undefined) {
      if (block.startsWith("/*!") || block.indexOf("/*", 2) !== -1) return undefined;
    } else if (open !== undefined) return undefined;
    else if (text !== undefined) {
      if (/(?<!\\)(?:\\\\)*\\'$/.test(text)) return undefined;
      current.push({ kind: "text", value: "" });
    } else if (escaped !== undefined || dollar !== undefined) current.push({ kind: "text", value: "" });
    else if (name !== undefined) current.push({ kind: "name", value: name.slice(1, -1) });
    else if (word !== undefined) current.push({ kind: "word", value: word });
    else if (punct === ";") {
      if (current.length) found.push(current);
      current = [];
    } else current.push({ kind: "punct", value: punct! });
  }
  if (current.length) found.push(current);
  return found;
}

/** Reads one statement from left to right. */
class Cursor {
  at = 0;
  constructor(readonly tokens: Token[]) {}

  /** Consumes the words when they come next, in any case. */
  take(...words: string[]): boolean {
    const found = words.every((w, i) => keyword(this.tokens[this.at + i]) === w);
    if (found) this.at += words.length;
    return found;
  }

  /** A possibly qualified name, lower-cased unless quoted, without the `public` schema. */
  name(): string | undefined {
    const parts: string[] = [];
    for (;;) {
      const t = this.tokens[this.at];
      if (t?.kind !== "word" && t?.kind !== "name") return undefined;
      parts.push(t.kind === "word" ? t.value.toLowerCase() : t.value);
      this.at++;
      if (this.tokens[this.at]?.value !== ".") break;
      this.at++;
    }
    if (parts.length > 1 && parts[0] === "public") parts.shift();
    return parts.join(".");
  }

  /** What is left, split at the commas outside parentheses. */
  actions(): Token[][] {
    const found: Token[][] = [[]];
    let depth = 0;
    for (const t of this.tokens.slice(this.at)) {
      if (t.kind === "punct" && t.value === "(") depth++;
      if (t.kind === "punct" && t.value === ")") depth--;
      if (t.kind === "punct" && t.value === "," && depth === 0) found.push([]);
      else found[found.length - 1]!.push(t);
    }
    return found;
  }
}

const keyword = (t: Token | undefined) => (t?.kind === "word" ? t.value.toUpperCase() : undefined);

/** The words of a column definition outside parentheses. */
function topWords(tokens: Token[]): string[] {
  let depth = 0;
  return tokens.map((t) => {
    if (t.value === "(" && t.kind === "punct") depth++;
    if (t.value === ")" && t.kind === "punct") depth--;
    return depth === 0 ? (keyword(t) ?? t.kind) : "";
  });
}

function createdTable(statement: Token[]): string | undefined {
  const c = new Cursor(statement);
  if (!c.take("CREATE")) return undefined;
  if (!c.take("UNLOGGED") && !c.take("TEMP")) c.take("TEMPORARY");
  if (!c.take("TABLE")) return undefined;
  c.take("IF", "NOT", "EXISTS");
  return c.name();
}

/** Why an `ADD COLUMN` action is not additive, if it is not. */
function columnProblem(action: Token[]): string | undefined {
  const c = new Cursor(action);
  if (!c.take("ADD", "COLUMN")) return "cambia una tabla que ya existe con algo que no es ADD COLUMN";
  c.take("IF", "NOT", "EXISTS");
  if (!c.name()) return "tiene un ADD COLUMN que zero no reconoce";
  const words = topWords(action.slice(c.at));
  const forbidden = ["UNIQUE", "PRIMARY", "KEY", "REFERENCES", "CHECK"].find((w) => words.includes(w));
  if (forbidden) return `agrega una columna con ${forbidden}`;
  const notNull = words.some((w, i) => w === "NOT" && words[i + 1] === "NULL");
  const hasDefault = words.some((w, i) => w === "DEFAULT" && words[i + 1] !== "NULL");
  return notNull && !hasDefault ? "agrega una columna NOT NULL sin DEFAULT" : undefined;
}

/** Why a statement is not on the list of additive ones, given the tables the change itself creates. */
function statementProblem(statement: Token[], created: Set<string>): string | undefined {
  // Some databases need no `;`: a destructive statement glued to an allowed one must not pass.
  for (const [i, t] of statement.entries()) {
    const word = keyword(t);
    if (word === "DROP" || word === "TRUNCATE" || word === "RENAME" || (word === "ALTER" && i > 0)) return `tiene una sentencia ${word}`;
    if (word === "DELETE" || word === "UPDATE" || word === "INSERT") {
      const before = statement[i - 1];
      if (!["FOR", "ON", "GRANT"].includes(keyword(before) ?? "") && before?.value !== ",") return `tiene una sentencia ${word}`;
    }
  }
  const c = new Cursor(statement);
  const onNewTable = (what: string) => {
    const table = c.name();
    return table && created.has(table) ? undefined : `${what} sobre una tabla que el cambio no crea`;
  };
  if (c.take("COMMENT", "ON") || c.take("GRANT") || createdTable(statement)) return undefined;
  if (c.take("CREATE")) {
    if (c.take("SCHEMA") || c.take("TYPE") || c.take("SEQUENCE") || c.take("VIEW") || c.take("EXTENSION") || c.take("INDEX")) return undefined;
    const unique = c.take("UNIQUE", "INDEX");
    if (unique || c.take("POLICY")) {
      // Skips the index's or the policy's own name up to `ON <table>`.
      while (c.at < statement.length && !c.take("ON")) c.at++;
      c.take("ONLY");
      return onNewTable(unique ? "crea un índice único" : "crea una política");
    }
  }
  if (c.take("ALTER", "TABLE")) {
    c.take("IF", "EXISTS");
    c.take("ONLY");
    const start = c.at;
    const table = c.name();
    if (c.take("ENABLE", "ROW", "LEVEL", "SECURITY") && c.at === statement.length) {
      c.at = start;
      return onNewTable("activa ROW LEVEL SECURITY");
    }
    if (!table) return "tiene un ALTER TABLE que zero no reconoce";
    return c.actions().map(columnProblem).find((p) => p !== undefined);
  }
  return `tiene una sentencia que no es de las aditivas (${statement.slice(0, 3).map((t) => keyword(t) ?? "…").join(" ")})`;
}

export interface UnsafeMigration {
  path: string;
  /** Shown to the person in charge. */
  why: string;
}

/**
 * The migrations of a change that zero does not split on its own: those already in the base that it touches, and
 * added ones that are not SQL or hold a statement off the additive list. `read` gives a file of the change.
 */
export function unsafeMigrations(files: ChangedFile[], options: MigrationOptions, read: (path: string) => string | undefined): UnsafeMigration[] {
  const migrations = files.filter((f) => matches(f.path, options.paths));
  const parsed = new Map<string, Token[][] | undefined>();
  for (const f of migrations) {
    if (f.status !== "A" || !/\.sql$/i.test(f.path)) continue;
    const sql = read(f.path);
    parsed.set(f.path, sql === undefined ? undefined : statements(sql));
  }
  const created = new Set([...parsed.values()].flatMap((s) => s ?? []).flatMap((s) => createdTable(s) ?? []));
  const problem = (f: ChangedFile): string | undefined => {
    if (f.status !== "A") return "cambia, renombra o borra una migración que ya estaba en la base";
    if (!/\.sql$/i.test(f.path)) return "no es SQL";
    const list = parsed.get(f.path);
    if (!list) return "zero no puede leer su SQL con seguridad";
    return list.map((s) => statementProblem(s, created)).find((p) => p !== undefined);
  };
  return migrations.flatMap((f) => {
    const why = problem(f);
    return why ? [{ path: f.path, why }] : [];
  });
}

/** What follows `ADD` when it does not add a column. */
const NOT_A_COLUMN = new Set(["CONSTRAINT", "PRIMARY", "UNIQUE", "FOREIGN", "CHECK", "INDEX", "KEY", "EXCLUDE", "VALUE"]);

/** The tables and the columns of existing tables that a migration adds, without their schema. */
function addedObjects(sql: string): string[] {
  const bare = (name: string) => name.slice(name.lastIndexOf(".") + 1);
  return (statements(sql) ?? []).flatMap((statement) => {
    const table = createdTable(statement);
    if (table) return [bare(table)];
    const c = new Cursor(statement);
    if (!c.take("ALTER", "TABLE")) return [];
    c.take("IF", "EXISTS");
    c.take("ONLY");
    if (!c.name()) return [];
    return c.actions().flatMap((action) => {
      const a = new Cursor(action);
      if (!a.take("ADD")) return [];
      if (!a.take("COLUMN") && NOT_A_COLUMN.has(keyword(action[a.at]) ?? "")) return [];
      a.take("IF", "NOT", "EXISTS");
      const column = a.name();
      return column ? [column] : [];
    });
  });
}

const MISSING = /does not exist|doesn't exist|no such (?:column|table)|unknown (?:column|table)|could not find|schema cache|invalid (?:column|object) name|undefined (?:column|table)/i;

/**
 * The tables or columns added by these migrations that a line of the log says are missing: the sign of a check
 * that ran against a database where the migration is not applied yet.
 */
export function missingObjects(log: string, migrations: string[]): string[] {
  const lines = log.split(/\r?\n/).filter((l) => MISSING.test(l));
  if (!lines.length) return [];
  return [...new Set(migrations.flatMap(addedObjects))].filter((name) => {
    const whole = new RegExp(`(?<![\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w$])`, "i");
    return lines.some((l) => whole.test(l));
  });
}
