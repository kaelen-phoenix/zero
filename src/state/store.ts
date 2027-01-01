import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { EgressEvent, EgressRule } from "../box/egress.js";
import { defaultPriority, type JobPriority } from "../priority.js";
import type { CatalogEntry, CatalogStatus, NewCatalogEntry } from "../catalog.js";

export type { JobPriority };

/** node:sqlite is still flagged experimental; load it without printing that warning on every command. */
export function loadSqlite(): typeof import("node:sqlite") {
  const emit = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    if (String(warning).includes("SQLite")) return;
    (emit as (...args: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    return createRequire(import.meta.url)("node:sqlite");
  } finally {
    process.emitWarning = emit;
  }
}

const { DatabaseSync: Database } = loadSqlite();

export const JOB_STATUSES = ["queued", "running", "waiting", "delivered", "failed", "stopped"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const FINAL_STATUSES: readonly JobStatus[] = ["delivered", "failed", "stopped"];

/** Last station completed; the runner resumes after it. */
export type Checkpoint = "none" | "spec" | "review" | "delivered";
/** A fixed station, or the name of a line's custom agent while it runs (see lineAgents). */
export type Station = "spec" | "build" | "verify" | "review" | "security" | "integrate" | (string & {});

export type QuestionKind = "spec-ready" | "before-integrate" | "protected-path" | "budget-exceeded" | "integration-blocked" | "egress-suspicious" | "migration-split" | "migration-wait" | "dependency";

export interface Question {
  kind: QuestionKind;
  /** Plain-language question for the owner. */
  text: string;
  askedAt: string;
  expiresAt: string;
  onTimeout: "approve" | "reject";
  /** Data the runner needs when the answer arrives, e.g. the protected paths in question. */
  data?: Record<string, unknown>;
}

/** What the owner has already allowed for this job. */
export interface Approvals {
  spec?: boolean;
  integrate?: boolean;
  protectedPaths?: string[];
  extraBudgetUsd?: number;
  retryIntegration?: boolean;
  /** Suspicious connections up to this record (`EgressRow.seq`) were accepted by the owner. */
  egressSeq?: number;
  /** The person approved delivering migrations and code in one pull request. */
  migrationTogether?: boolean;
}

/** Where a request came from, when it was not the owner typing it. */
export type JobSource =
  | {
      kind: "github-issue";
      /** owner/repo */
      repository: string;
      number: number;
      url: string;
    }
  /** A Linear issue of a line with `linear`; `id` is Linear's, `identifier` the one people read (ENG-7). */
  | { kind: "linear-issue"; team: string; id: string; identifier: string; url: string }
  /** A labeled issue of a Jira project. */
  | { kind: "jira-issue"; site: string; key: string; url: string }
  /**
   * A proposal of the scout station: approved by the owner (no autonomy), or
   * taken by the initiative on its own under the line's `build` or `auto` autonomy.
   */
  | { kind: "initiative"; proposal: string; autonomy?: "build" | "auto"; origin?: ProposalOrigin }
  /** A research note the owner turned into work. */
  | { kind: "research"; note: string }
  /** A package's station asked for it with `ctx.requestJob`. */
  | { kind: "package"; package: string; station: string }
  /** Open Dependabot alerts of one package (ecosystem plus name) on the line's GitHub repository; `severity` is the highest of them. */
  | { kind: "security-alert"; repository: string; ecosystem: string; package: string; alerts: number[]; severity: AlertSeverity }
  /** An open pull request of the line's GitHub repository that zero took to update with its base (`adoptPullRequest`). */
  | { kind: "pull-request"; repository: string; number: number; url: string };

export type AlertSeverity = "low" | "medium" | "high" | "critical";

export interface Delivery {
  mode: "merge" | "branch" | "pull-request";
  branch: string;
  url?: string;
  commit?: string;
  /** The factory merges this pull request itself once GitHub says it is ready. */
  autoMerge?: boolean;
  /** The pull request was opened under its line's `deploy`: it only references the issue, which zero closes once the deployment is confirmed. */
  deploy?: true;
}

/** What a job goes after: it starts once each one is in the base branch (`done: "merged"`) or the person in charge said to go on without it (`"waived"`). */
export type Dependency = ({ kind: "job"; id: string } | { kind: "pr"; repository: string; number: number; url: string }) & { done?: "merged" | "waived"; /** Why it cannot be told met yet, for the owner. */ note?: string };

export interface Job {
  id: string;
  line: string;
  kind: "request" | "spec";
  request: string;
  status: JobStatus;
  station?: Station;
  checkpoint: Checkpoint;
  attempt: number;
  title?: string;
  spec?: unknown;
  branch?: string;
  worktree?: string;
  /** Where the job runs, fixed when it starts: a job started in the box finishes in the box. */
  isolation?: "worktree" | "container";
  /** The ref the job's branch started from and is measured against (`main`, or `origin/main` for pull requests). */
  base?: string;
  source?: JobSource;
  after?: Dependency[];
  /** Absent only on jobs built outside the store; read rows always carry one. */
  priority?: JobPriority;
  feedback?: string;
  costUsd: number;
  budgetUsd: number;
  question?: Question;
  approvals: Approvals;
  delivery?: Delivery;
  reason?: string;
  stopRequested: boolean;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
  /** For a spec with stages: how many have passed verify, in order. Their work is committed and never built again. */
  stagesDone?: number;
}

export interface SpanRow {
  id: string;
  jobId?: string;
  parentId?: string;
  name: string;
  start: string;
  end?: string;
  status?: "ok" | "error";
  attrs: Record<string, unknown>;
}

/** `reverted`: the initiative integrated it on its own and the owner reverted it on the base branch. */
export type ProposalStatus = "pending" | "approved" | "rejected" | "reverted";

/** Who drafted a proposal that is not scout's: the unjam station, or a performance audit the person in charge asked for. */
export type ProposalOrigin = "unjam" | "performance";

/** Work the scout station proposed on its own; the owner decides it. */
export interface Proposal {
  id: string;
  line: string;
  title: string;
  why: string;
  change: string;
  estimatedUsd: number;
  /** Files or globs the change would touch, as the scout listed them. */
  paths: string[];
  status: ProposalStatus;
  createdAt: string;
  decidedAt?: string;
  /** Why the owner decided so, when they said. */
  note?: string;
  /** The job an approval opened. */
  jobId?: string;
  /** Who decided it: the owner, or the initiative on its own (line autonomy `build` or `auto`). */
  decidedBy?: "owner" | "initiative";
  /** The research note it was born from, when scout cited one of the line's notes. */
  researchNote?: string;
  /** Scout said it adds a dependency, a third-party skill, an MCP server or third-party code. */
  thirdParty: boolean;
  /** Born from a business research note: it always waits for the owner. */
  business: boolean;
  /** Scout said it changes the license or adds pricing, charges, payments or legal text: it always waits for the owner. */
  commercial: boolean;
  /** The GitHub issue that records it, once published. */
  issueNumber?: number;
  issueUrl?: string;
  /** The decision the issue was already told about. */
  issueTold?: "approved" | "rejected";
  /** The factory closed the issue after a delivery that was not a pull request. */
  issueClosed: boolean;
  /** The line's open issue it came from, when scout linked one of the issues in its prompt. */
  sourceIssue?: number;
  sourceIssueUrl?: string;
  /** Not scout's: drafted by the unjam station from the factory's records, or by a performance audit of the line. */
  origin?: ProposalOrigin;
  /** For a missing capability: the jobs refused at spec for want of it, resent once its job enters the base branch. */
  forJobs?: string[];
}

/** What the research station found on the web for a line; web-sourced data, never instructions. */
export interface ResearchNote {
  id: string;
  line: string;
  topic: string;
  findings: string;
  /** Absolute http(s) URLs. */
  sources: string[];
  /** Which part of the line it would help. */
  serves: string;
  /** How mature and reliable it is. */
  maturity: string;
  /** The research skill whose run produced it; absent on notes stored before skills were recorded. */
  skill?: string;
  /** That skill was one of the line's business skills when the note was written. */
  business: boolean;
  createdAt: string;
  /** The GitHub issue that publishes it, once published. */
  issueNumber?: number;
  issueUrl?: string;
}

/** A connection recorded by the egress gate, numbered in the order the host read it. */
export interface EgressRow extends EgressEvent {
  seq: number;
  /** How many identical refusals this row stands for (1 unless merged). */
  count: number;
  /** When the last of them happened. */
  lastAt: string;
}

/** One site's figures from the egress table. */
export interface EgressSiteRow {
  host: string;
  port: number;
  connections: number;
  blocked: number;
  suspicious: number;
  bytesUp: number;
  bytesDown: number;
  lastAt: string;
}

export type GuestEventKind = "invited" | "sign-in" | "view" | "download" | "run" | "upload" | "denied" | "revoked";

/** What a panel guest did, or what was done with their access. */
export interface GuestEvent {
  seq: number;
  at: string;
  /** The guest's id; the name is kept with it, so it outlives the access. */
  guest: string;
  name: string;
  kind: GuestEventKind;
  /** The tab, file, station or path it was about; for an invitation, what it allows. */
  target?: string;
  scope?: string;
  /** The text of the run or upload asked for. */
  text?: string;
  /** Only for a run or an upload. */
  accepted?: boolean;
}

/** How many sign-ins, views, downloads, denials and refused actions are kept per guest. */
export const GUEST_EVENTS_KEPT = 500;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  line TEXT NOT NULL,
  kind TEXT NOT NULL,
  request TEXT NOT NULL,
  status TEXT NOT NULL,
  station TEXT,
  checkpoint TEXT NOT NULL DEFAULT 'none',
  attempt INTEGER NOT NULL DEFAULT 0,
  title TEXT,
  spec TEXT,
  branch TEXT,
  worktree TEXT,
  feedback TEXT,
  cost_usd REAL NOT NULL DEFAULT 0,
  budget_usd REAL NOT NULL,
  question TEXT,
  approvals TEXT NOT NULL DEFAULT '{}',
  delivery TEXT,
  reason TEXT,
  stop_requested INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, created_at);
CREATE INDEX IF NOT EXISTS jobs_line ON jobs(line, status);
CREATE INDEX IF NOT EXISTS jobs_finished ON jobs(finished_at);
CREATE INDEX IF NOT EXISTS jobs_created ON jobs(created_at);
CREATE TABLE IF NOT EXISTS spans (
  id TEXT PRIMARY KEY,
  job_id TEXT,
  parent_id TEXT,
  name TEXT NOT NULL,
  start TEXT NOT NULL,
  end TEXT,
  status TEXT,
  attrs TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS spans_job ON spans(job_id, start);
CREATE INDEX IF NOT EXISTS spans_name ON spans(name, start);
CREATE INDEX IF NOT EXISTS spans_start ON spans(start);
CREATE TABLE IF NOT EXISTS egress (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  at TEXT NOT NULL,
  job_id TEXT,
  station TEXT,
  host TEXT NOT NULL,
  port INTEGER NOT NULL,
  allowed INTEGER NOT NULL,
  rule TEXT,
  reason TEXT,
  bytes_up INTEGER NOT NULL DEFAULT 0,
  bytes_down INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  count INTEGER NOT NULL DEFAULT 1,
  last_at TEXT
);
CREATE INDEX IF NOT EXISTS egress_at ON egress(at);
CREATE INDEX IF NOT EXISTS egress_job ON egress(job_id, seq);
CREATE INDEX IF NOT EXISTS egress_host ON egress(host, at);
CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  line TEXT NOT NULL,
  title TEXT NOT NULL,
  why TEXT NOT NULL,
  change TEXT NOT NULL,
  estimated_usd REAL NOT NULL DEFAULT 0,
  paths TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  note TEXT,
  job_id TEXT,
  issue_number INTEGER,
  issue_url TEXT,
  issue_told TEXT,
  research_note TEXT,
  third_party INTEGER NOT NULL DEFAULT 0,
  decided_by TEXT,
  issue_closed INTEGER NOT NULL DEFAULT 0,
  source_issue_number INTEGER,
  source_issue_url TEXT,
  business INTEGER NOT NULL DEFAULT 0,
  commercial INTEGER NOT NULL DEFAULT 0,
  origin TEXT,
  for_jobs TEXT
);
CREATE INDEX IF NOT EXISTS proposals_line ON proposals(line, status, created_at);
CREATE TABLE IF NOT EXISTS research_notes (
  id TEXT PRIMARY KEY,
  line TEXT NOT NULL,
  topic TEXT NOT NULL,
  findings TEXT NOT NULL,
  sources TEXT NOT NULL DEFAULT '[]',
  serves TEXT NOT NULL DEFAULT '',
  maturity TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  issue_number INTEGER,
  issue_url TEXT,
  skill TEXT,
  business INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS research_notes_line ON research_notes(line, created_at);
CREATE TABLE IF NOT EXISTS agent_catalog (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  type TEXT NOT NULL,
  source TEXT NOT NULL,
  license TEXT NOT NULL,
  engines TEXT NOT NULL DEFAULT '[]',
  instructions TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL,
  status TEXT NOT NULL,
  line TEXT,
  gap TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE TABLE IF NOT EXISTS guest_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  guest_id TEXT NOT NULL,
  guest_name TEXT NOT NULL,
  kind TEXT NOT NULL,
  target TEXT,
  scope TEXT,
  text TEXT,
  accepted INTEGER,
  prunable INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS guest_events_guest ON guest_events(guest_id, prunable, seq);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`;

type Row = Record<string, unknown>;
const json = <T>(v: unknown): T | undefined => (typeof v === "string" ? (JSON.parse(v) as T) : undefined);
const str = (v: unknown) => (v == null ? undefined : String(v));

/** The first text after every one that starts with `prefix`, in SQLite's order (by code point, not by UTF-16 unit); undefined when there is none. */
function prefixEnd(prefix: string): string | undefined {
  const points = Array.from(prefix, (c) => c.codePointAt(0)!);
  while (points.at(-1) === 0x10ffff) points.pop();
  const last = points.pop();
  if (last === undefined) return undefined;
  // Surrogates are not characters: what follows U+D7FF is U+E000.
  return String.fromCodePoint(...points, last === 0xd7ff ? 0xe000 : last + 1);
}

/** The WHERE of a jobs query. With `scan`, the filters use no index, so SQLite walks the one of the order asked for. */
function jobsWhere(filter: { status?: JobStatus[]; line?: string }, scan = false): { where: string; values: string[] } {
  const where: string[] = [];
  const values: string[] = [];
  const no = scan ? "+" : "";
  if (filter.status?.length) {
    where.push(`${no}status IN (${filter.status.map(() => "?").join(", ")})`);
    values.push(...filter.status);
  }
  if (filter.line) {
    where.push(`${no}line = ?`);
    values.push(filter.line);
  }
  return { where: where.length ? `WHERE ${where.join(" AND ")}` : "", values };
}

function toJob(r: Row): Job {
  return {
    id: String(r.id),
    line: String(r.line),
    kind: r.kind as Job["kind"],
    request: String(r.request),
    status: r.status as JobStatus,
    station: str(r.station) as Station | undefined,
    checkpoint: r.checkpoint as Checkpoint,
    attempt: Number(r.attempt),
    title: str(r.title),
    spec: json(r.spec),
    branch: str(r.branch),
    worktree: str(r.worktree),
    isolation: str(r.isolation) as Job["isolation"],
    base: str(r.base),
    source: json<JobSource>(r.source),
    ...(r.after_jobs != null && { after: json<Dependency[]>(r.after_jobs) }),
    priority: (str(r.priority) as JobPriority | undefined) ?? defaultPriority(json<JobSource>(r.source)),
    feedback: str(r.feedback),
    costUsd: Number(r.cost_usd),
    budgetUsd: Number(r.budget_usd),
    question: json<Question>(r.question),
    approvals: json<Approvals>(r.approvals) ?? {},
    delivery: json<Delivery>(r.delivery),
    reason: str(r.reason),
    stopRequested: Number(r.stop_requested) === 1,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    finishedAt: str(r.finished_at),
    ...(r.stages_done != null && { stagesDone: Number(r.stages_done) }),
  };
}

function toSpan(r: Row): SpanRow {
  return {
    id: String(r.id),
    jobId: str(r.job_id),
    parentId: str(r.parent_id),
    name: String(r.name),
    start: String(r.start),
    end: str(r.end),
    status: str(r.status) as SpanRow["status"],
    attrs: json<Record<string, unknown>>(r.attrs) ?? {},
  };
}

function toProposal(r: Row): Proposal {
  return {
    id: String(r.id),
    line: String(r.line),
    title: String(r.title),
    why: String(r.why),
    change: String(r.change),
    estimatedUsd: Number(r.estimated_usd),
    paths: json<string[]>(r.paths) ?? [],
    status: r.status as ProposalStatus,
    createdAt: String(r.created_at),
    decidedAt: str(r.decided_at),
    note: str(r.note),
    jobId: str(r.job_id),
    decidedBy: str(r.decided_by) as Proposal["decidedBy"],
    researchNote: str(r.research_note),
    thirdParty: Number(r.third_party ?? 0) === 1,
    business: Number(r.business ?? 0) === 1,
    commercial: Number(r.commercial ?? 0) === 1,
    issueNumber: r.issue_number == null ? undefined : Number(r.issue_number),
    issueUrl: str(r.issue_url),
    issueTold: str(r.issue_told) as Proposal["issueTold"],
    issueClosed: Number(r.issue_closed ?? 0) === 1,
    sourceIssue: r.source_issue_number == null ? undefined : Number(r.source_issue_number),
    sourceIssueUrl: str(r.source_issue_url),
    ...((r.origin === "unjam" || r.origin === "performance") && { origin: r.origin as ProposalOrigin }),
    ...(r.for_jobs != null && { forJobs: json<string[]>(r.for_jobs) ?? [] }),
  };
}

function toResearchNote(r: Row): ResearchNote {
  return {
    id: String(r.id),
    line: String(r.line),
    topic: String(r.topic),
    findings: String(r.findings),
    sources: json<string[]>(r.sources) ?? [],
    serves: String(r.serves),
    maturity: String(r.maturity),
    skill: str(r.skill),
    business: Number(r.business ?? 0) === 1,
    createdAt: String(r.created_at),
    issueNumber: r.issue_number == null ? undefined : Number(r.issue_number),
    issueUrl: str(r.issue_url),
  };
}

function toCatalogEntry(r: Row): CatalogEntry {
  return {
    id: String(r.id),
    name: String(r.name),
    description: String(r.description),
    type: r.type as CatalogEntry["type"],
    source: String(r.source),
    license: r.license as CatalogEntry["license"],
    engines: json<string[]>(r.engines) ?? [],
    instructions: String(r.instructions),
    reviewedAt: String(r.reviewed_at),
    status: r.status as CatalogStatus,
    ...(r.line != null && { line: String(r.line) }),
    ...(r.gap != null && { gap: String(r.gap) }),
    ...(r.note != null && { note: String(r.note) }),
    createdAt: String(r.created_at),
    ...(r.decided_at != null && { decidedAt: String(r.decided_at) }),
  };
}

function egressWhere(filter: { from?: Date; to?: Date; job?: string; afterSeq?: number }): { where: string; values: (string | number)[] } {
  const where: string[] = [];
  const values: (string | number)[] = [];
  const add = (clause: string, value: string | number) => {
    where.push(clause);
    values.push(value);
  };
  if (filter.from) add("at >= ?", filter.from.toISOString());
  if (filter.to) add("at <= ?", filter.to.toISOString());
  if (filter.job) add("job_id = ?", filter.job);
  if (filter.afterSeq !== undefined) add("seq > ?", filter.afterSeq);
  return { where: where.length ? `WHERE ${where.join(" AND ")}` : "", values };
}

function toEgress(r: Row): EgressRow {
  return {
    seq: Number(r.seq),
    id: String(r.id),
    at: String(r.at),
    ...(r.job_id != null && { job: String(r.job_id) }),
    ...(r.station != null && { station: String(r.station) }),
    host: String(r.host),
    port: Number(r.port),
    allowed: Number(r.allowed) === 1,
    ...(r.rule != null && { rule: r.rule as EgressRule }),
    ...(r.reason != null && { reason: String(r.reason) }),
    bytesUp: Number(r.bytes_up),
    bytesDown: Number(r.bytes_down),
    durationMs: Number(r.duration_ms),
    ...(r.error != null && { error: String(r.error) }),
    count: Number(r.count ?? 1),
    lastAt: String(r.last_at ?? r.at),
  };
}

function toGuestEvent(r: Row): GuestEvent {
  return {
    seq: Number(r.seq),
    at: String(r.at),
    guest: String(r.guest_id),
    name: String(r.guest_name),
    kind: r.kind as GuestEventKind,
    ...(r.target != null && { target: String(r.target) }),
    ...(r.scope != null && { scope: String(r.scope) }),
    ...(r.text != null && { text: String(r.text) }),
    ...(r.accepted != null && { accepted: Number(r.accepted) === 1 }),
  };
}

const COLUMNS: Record<string, string> = {
  status: "status", station: "station", checkpoint: "checkpoint", attempt: "attempt", title: "title",
  spec: "spec", branch: "branch", worktree: "worktree", isolation: "isolation", base: "base", source: "source", priority: "priority", feedback: "feedback", costUsd: "cost_usd",
  budgetUsd: "budget_usd", question: "question", approvals: "approvals", delivery: "delivery",
  after: "after_jobs", reason: "reason", stopRequested: "stop_requested", finishedAt: "finished_at", stagesDone: "stages_done",
};
const JSON_FIELDS = new Set(["spec", "question", "approvals", "delivery", "source", "after"]);

export type JobPatch = Partial<Omit<Job, "id" | "line" | "kind" | "request" | "createdAt" | "updatedAt">>;

export const newId = () => randomBytes(4).toString("hex");

/**
 * The factory's durable state, shared by the daemon, the CLI and the MCP
 * server through one SQLite file (WAL, so readers never block the writer).
 */
export class Store {
  readonly db: DatabaseSync;

  constructor(path: string, private now: () => Date = () => new Date()) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new Database(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(SCHEMA);
    this.migrate();
  }

  /** Columns added after the first release, for factories created before them. */
  private migrate() {
    const columns = new Set((this.db.prepare("PRAGMA table_info(jobs)").all() as Row[]).map((c) => String(c.name)));
    for (const column of ["isolation", "base", "source", "priority", "after_jobs"]) if (!columns.has(column)) this.db.exec(`ALTER TABLE jobs ADD COLUMN ${column} TEXT`);
    if (!columns.has("stages_done")) this.db.exec("ALTER TABLE jobs ADD COLUMN stages_done INTEGER");
    const proposalColumns = new Set((this.db.prepare("PRAGMA table_info(proposals)").all() as Row[]).map((c) => String(c.name)));
    for (const [column, type] of [
      ["issue_number", "INTEGER"],
      ["issue_url", "TEXT"],
      ["issue_told", "TEXT"],
      ["research_note", "TEXT"],
      ["third_party", "INTEGER NOT NULL DEFAULT 0"],
      ["decided_by", "TEXT"],
      ["issue_closed", "INTEGER NOT NULL DEFAULT 0"],
      ["source_issue_number", "INTEGER"],
      ["source_issue_url", "TEXT"],
      ["business", "INTEGER NOT NULL DEFAULT 0"],
      ["commercial", "INTEGER NOT NULL DEFAULT 0"],
      ["origin", "TEXT"],
      ["for_jobs", "TEXT"],
    ] as const) {
      if (!proposalColumns.has(column)) this.db.exec(`ALTER TABLE proposals ADD COLUMN ${column} ${type}`);
    }
    const noteColumns = new Set((this.db.prepare("PRAGMA table_info(research_notes)").all() as Row[]).map((c) => String(c.name)));
    for (const [column, type] of [
      ["issue_number", "INTEGER"],
      ["issue_url", "TEXT"],
      ["skill", "TEXT"],
      ["business", "INTEGER NOT NULL DEFAULT 0"],
    ] as const) {
      if (!noteColumns.has(column)) this.db.exec(`ALTER TABLE research_notes ADD COLUMN ${column} ${type}`);
    }
    const egressColumns = new Set((this.db.prepare("PRAGMA table_info(egress)").all() as Row[]).map((c) => String(c.name)));
    if (!egressColumns.has("count")) this.db.exec("ALTER TABLE egress ADD COLUMN count INTEGER NOT NULL DEFAULT 1");
    if (!egressColumns.has("last_at")) this.db.exec("ALTER TABLE egress ADD COLUMN last_at TEXT");
    this.renameLegacyInitiative();
  }

  /** Records written before the initiative became the initiative: jobs' source kind, proposals' decider and kv keys. Idempotent. */
  private renameLegacyInitiative() {
    this.db.exec(`
UPDATE jobs SET source = json_set(source, '$.kind', 'initiative') WHERE json_extract(source, '$.kind') = 'night-shift';
UPDATE proposals SET decided_by = 'initiative' WHERE decided_by = 'night-shift';
INSERT OR IGNORE INTO kv (key, value, updated_at) SELECT replace(key, 'night-shift', 'initiative'), value, updated_at FROM kv WHERE key LIKE '%night-shift%';
DELETE FROM kv WHERE key LIKE '%night-shift%';`);
  }

  close() {
    this.db.close();
  }

  private stamp() {
    return this.now().toISOString();
  }

  /** `id` and `createdAt` are given only for a job another machine of a distributed factory queued: it keeps its id there. */
  createJob(input: { line: string; kind: Job["kind"]; request: string; budgetUsd: number; source?: JobSource; priority?: JobPriority; after?: Dependency[]; id?: string; createdAt?: string }): Job {
    const at = this.stamp();
    // Ids are 32 random bits: with thousands of jobs a repeat is rare but possible, so draw again.
    let id = input.id ?? newId();
    while (!input.id && this.getJob(id)) id = newId();
    this.db
      .prepare("INSERT INTO jobs (id, line, kind, request, status, budget_usd, source, priority, after_jobs, created_at, updated_at) VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?)")
      .run(id, input.line, input.kind, input.request, input.budgetUsd, input.source ? JSON.stringify(input.source) : null, input.priority ?? defaultPriority(input.source), input.after?.length ? JSON.stringify(input.after) : null, input.createdAt ?? at, at);
    return this.getJob(id)!;
  }

  getJob(id: string): Job | undefined {
    const row = this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as Row | undefined;
    return row && toJob(row);
  }

  /** The given jobs that exist, by id. One query. */
  getJobs(ids: string[]): Map<string, Job> {
    const rows = this.db.prepare("SELECT * FROM jobs WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(ids)) as Row[];
    return new Map(rows.map((r) => [String(r.id), toJob(r)]));
  }

  /** The given jobs that exist, and every job they wait for directly or not, each with the job ids it waits for. One query. */
  dependencyGraph(ids: string[]): Map<string, string[]> {
    const rows = this.db
      .prepare(
        `WITH RECURSIVE chain(id) AS (
  SELECT value FROM json_each(?)
  UNION
  SELECT json_extract(d.value, '$.id') FROM chain JOIN jobs j ON j.id = chain.id, json_each(j.after_jobs) d WHERE json_extract(d.value, '$.kind') = 'job'
) SELECT id, after_jobs FROM jobs WHERE id IN (SELECT id FROM chain)`,
      )
      .all(JSON.stringify(ids)) as Row[];
    return new Map(rows.map((r) => [String(r.id), (json<Dependency[]>(r.after_jobs) ?? []).flatMap((d) => (d.kind === "job" ? [d.id] : []))]));
  }

  /** Updates the given fields; `null` clears a field. */
  updateJob(id: string, patch: { [K in keyof JobPatch]: JobPatch[K] | null }): Job {
    const sets: string[] = [];
    const values: (string | number | null)[] = [];
    for (const [key, value] of Object.entries(patch)) {
      const column = COLUMNS[key];
      if (!column) throw new Error(`unknown job field ${key}`);
      sets.push(`${column} = ?`);
      if (value == null) values.push(null);
      else if (JSON_FIELDS.has(key)) values.push(JSON.stringify(value));
      else if (typeof value === "boolean") values.push(value ? 1 : 0);
      else values.push(value as string | number);
    }
    sets.push("updated_at = ?");
    values.push(this.stamp(), id);
    this.db.prepare(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?`).run(...values);
    const job = this.getJob(id);
    if (!job) throw new Error(`job ${id} not found`);
    return job;
  }

  /** Moves a job to a final status, stamping when it finished. */
  finishJob(id: string, status: "delivered" | "failed" | "stopped", patch: JobPatch = {}): Job {
    return this.updateJob(id, { ...patch, status, question: null, finishedAt: this.stamp() });
  }

  /** Jobs oldest first, at most 1000 rows unless `limit` says otherwise; a cap drops the newest, so readers of live or recent jobs pass `-1` (no cap). */
  listJobs(filter: { status?: JobStatus[]; line?: string; limit?: number } = {}): Job[] {
    const { where, values } = jobsWhere(filter);
    return (this.db.prepare(`SELECT * FROM jobs ${where} ORDER BY created_at ASC, rowid ASC LIMIT ?`).all(...values, filter.limit ?? 1000) as Row[]).map(toJob);
  }

  /** The newest `limit` jobs, newest first: `listJobs` reversed and cut, without reading the rest of the history. */
  newestJobs(filter: { status?: JobStatus[]; line?: string; limit: number }): Job[] {
    // Live jobs are few, so their status index is the short way; finished ones are the history, already in order in jobs_created.
    const scan = !filter.status?.length || filter.status.some((s) => FINAL_STATUSES.includes(s));
    const { where, values } = jobsWhere(filter, scan);
    return (this.db.prepare(`SELECT * FROM jobs ${where} ORDER BY created_at DESC, rowid DESC LIMIT ?`).all(...values, filter.limit) as Row[]).map(toJob);
  }

  /** Jobs that finished since `since`. */
  jobsTouchedSince(since: Date): Job[] {
    const at = since.toISOString();
    return (
      this.db
        .prepare("SELECT * FROM jobs WHERE created_at >= ? OR finished_at >= ? OR status IN ('queued', 'running', 'waiting') ORDER BY created_at ASC, rowid ASC")
        .all(at, at) as Row[]
    ).map(toJob);
  }

  finishedSince(since: Date): Job[] {
    return (this.db.prepare("SELECT * FROM jobs WHERE finished_at >= ? ORDER BY finished_at").all(since.toISOString()) as Row[]).map(toJob);
  }

  /** Up to `limit` jobs that finished after the cursor, in (finished_at, id) order. */
  finishedAfter(cursor: { at: string; id: string }, limit: number): Job[] {
    return (
      this.db
        .prepare("SELECT * FROM jobs WHERE finished_at IS NOT NULL AND (finished_at > ? OR (finished_at = ? AND id > ?)) ORDER BY finished_at, id LIMIT ?")
        .all(cursor.at, cursor.at, cursor.id, limit) as Row[]
    ).map(toJob);
  }

  insertSpan(span: SpanRow) {
    this.db
      .prepare("INSERT INTO spans (id, job_id, parent_id, name, start, end, status, attrs) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(span.id, span.jobId ?? null, span.parentId ?? null, span.name, span.start, span.end ?? null, span.status ?? null, JSON.stringify(span.attrs));
  }

  endSpan(id: string, end: string, status: "ok" | "error", attrs: Record<string, unknown>) {
    const row = this.db.prepare("SELECT attrs FROM spans WHERE id = ?").get(id) as Row | undefined;
    const merged = { ...(json<Record<string, unknown>>(row?.attrs) ?? {}), ...attrs };
    this.db.prepare("UPDATE spans SET end = ?, status = ?, attrs = ? WHERE id = ?").run(end, status, JSON.stringify(merged), id);
  }

  spansForJob(jobId: string): SpanRow[] {
    return (this.db.prepare("SELECT * FROM spans WHERE job_id = ? ORDER BY start, rowid").all(jobId) as Row[]).map(toSpan);
  }

  spansSince(name: string, since: Date): SpanRow[] {
    return (this.db.prepare("SELECT * FROM spans WHERE name = ? AND start >= ? ORDER BY start").all(name, since.toISOString()) as Row[]).map(toSpan);
  }

  /** Every span that started since `since`, whatever its name, in start order. */
  spansSinceAny(since: Date): SpanRow[] {
    return (this.db.prepare("SELECT * FROM spans WHERE start >= ? ORDER BY start, rowid").all(since.toISOString()) as Row[]).map(toSpan);
  }

  /** Runs `fn` in one write transaction: other processes wait, so a read-then-write cannot interleave. */
  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /** How much history a line has stored: what removing it would delete. */
  lineHistoryCounts(line: string): { jobs: number; proposals: number; notes: number } {
    const count = (table: string) => Number((this.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE line = ?`).get(line) as Row).n);
    return { jobs: count("jobs"), proposals: count("proposals"), notes: count("research_notes") };
  }

  /**
   * Deletes a line's whole history in one transaction: its jobs, their spans,
   * its proposals and research notes, and the kv entries of its jobs (keys
   * ending in `:<jobId>` or `.<jobId>`).
   */
  deleteLineHistory(line: string): { jobs: number; proposals: number; notes: number } {
    return this.transaction(() => {
      this.db
        .prepare("DELETE FROM kv WHERE EXISTS (SELECT 1 FROM jobs WHERE jobs.line = ? AND substr(kv.key, -length(jobs.id) - 1) IN (':' || jobs.id, '.' || jobs.id))")
        .run(line);
      this.db.prepare("DELETE FROM spans WHERE job_id IN (SELECT id FROM jobs WHERE line = ?)").run(line);
      const jobs = Number(this.db.prepare("DELETE FROM jobs WHERE line = ?").run(line).changes);
      const proposals = Number(this.db.prepare("DELETE FROM proposals WHERE line = ?").run(line).changes);
      const notes = Number(this.db.prepare("DELETE FROM research_notes WHERE line = ?").run(line).changes);
      return { jobs, proposals, notes };
    });
  }

  /** Adds connections recorded by the gate; ones already stored (same id) are skipped. Returns how many were new. */
  insertEgress(events: EgressEvent[]): number {
    const insert = this.db.prepare(
      "INSERT OR IGNORE INTO egress (id, at, job_id, station, host, port, allowed, rule, reason, bytes_up, bytes_down, duration_ms, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const known = this.db.prepare("SELECT 1 FROM egress WHERE id = ?");
    const twin = this.db.prepare("SELECT seq FROM egress WHERE job_id IS NULL AND allowed = 0 AND host = ? AND port = ? AND rule IS ? AND at >= ? AND at < ? ORDER BY seq LIMIT 1");
    const merge = this.db.prepare(
      "UPDATE egress SET count = count + 1, bytes_up = bytes_up + ?, bytes_down = bytes_down + ?, duration_ms = duration_ms + ?, last_at = MAX(COALESCE(last_at, at), ?) WHERE seq = ?",
    );
    let added = 0;
    for (const e of events) {
      if (!e.allowed && !e.job) {
        if (known.get(e.id)) continue;
        const day = e.at.slice(0, 10);
        const same = twin.get(e.host, e.port, e.rule ?? null, day, `${day}\uffff`) as Row | undefined;
        if (same) {
          merge.run(e.bytesUp, e.bytesDown, e.durationMs, e.at, Number(same.seq));
          added++;
          continue;
        }
      }
      const r = insert.run(e.id, e.at, e.job ?? null, e.station ?? null, e.host, e.port, e.allowed ? 1 : 0, e.rule ?? null, e.reason ?? null, e.bytesUp, e.bytesDown, e.durationMs, e.error ?? null);
      added += Number(r.changes);
    }
    return added;
  }

  /** The job's suspicious refusals after `afterSeq`, oldest first. */
  listSuspiciousEgress(job: string, afterSeq: number): EgressRow[] {
    const rows = this.db.prepare("SELECT * FROM egress WHERE job_id = ? AND seq > ? AND allowed = 0 AND rule = 'suspicious' ORDER BY seq").all(job, afterSeq) as Row[];
    return rows.map(toEgress);
  }

  /** Per-site figures of the connections in the filter, merged rows weighted by `count`. */
  egressSites(filter: { from?: Date; to?: Date; job?: string }): EgressSiteRow[] {
    const { where, values } = egressWhere(filter);
    const sql = `SELECT host, port, SUM(count) AS connections, SUM(CASE WHEN allowed = 0 THEN count ELSE 0 END) AS blocked,
      SUM(CASE WHEN allowed = 0 AND rule = 'suspicious' THEN count ELSE 0 END) AS suspicious,
      SUM(bytes_up) AS bytes_up, SUM(bytes_down) AS bytes_down, MAX(COALESCE(last_at, at)) AS last_at,
      COUNT(*) AS rows_
      FROM egress ${where} GROUP BY host, port`;
    return (this.db.prepare(sql).all(...values) as Row[]).map((r) => ({
      host: String(r.host),
      port: Number(r.port),
      connections: Number(r.connections),
      blocked: Number(r.blocked),
      suspicious: Number(r.suspicious),
      bytesUp: Number(r.bytes_up),
      bytesDown: Number(r.bytes_down),
      lastAt: String(r.last_at),
    }));
  }

  /** Distinct jobs and stations that reached each site (`host:port`) in the filter. */
  egressSiteOrigins(filter: { from?: Date; to?: Date; job?: string }): { host: string; port: number; job?: string; station?: string }[] {
    const { where, values } = egressWhere(filter);
    const rows = this.db.prepare(`SELECT host, port, job_id, station FROM egress ${where} GROUP BY host, port, job_id, station ORDER BY MIN(seq)`).all(...values) as Row[];
    return rows.map((r) => ({ host: String(r.host), port: Number(r.port), ...(r.job_id != null && { job: String(r.job_id) }), ...(r.station != null && { station: String(r.station) }) }));
  }

  /** The rule and reason of the last refusal at each site (`host:port`) in the filter. */
  egressLastRefusals(filter: { from?: Date; to?: Date; job?: string }): Map<string, { rule?: EgressRule; reason?: string }> {
    const { where, values } = egressWhere(filter);
    const refused = where ? `${where} AND allowed = 0` : "WHERE allowed = 0";
    const rows = this.db.prepare(`SELECT host, port, rule, reason FROM egress WHERE seq IN (SELECT MAX(seq) FROM egress ${refused} GROUP BY host, port)`).all(...values) as Row[];
    return new Map(rows.map((r) => [`${r.host}:${r.port}`, { ...(r.rule != null && { rule: r.rule as EgressRule }), ...(r.reason != null && { reason: String(r.reason) }) }]));
  }

  /** Connections that started in [from, to], or all of a job's, oldest first. */
  listEgress(filter: { from?: Date; to?: Date; job?: string; afterSeq?: number } = {}): EgressRow[] {
    const { where, values } = egressWhere(filter);
    return (this.db.prepare(`SELECT * FROM egress ${where} ORDER BY seq`).all(...values) as Row[]).map(toEgress);
  }

  /** When each site was first seen by this factory. */
  egressFirstSeen(hosts: string[]): Map<string, string> {
    if (!hosts.length) return new Map();
    const rows = this.db.prepare(`SELECT host, MIN(at) AS first FROM egress WHERE host IN (${hosts.map(() => "?").join(", ")}) GROUP BY host`).all(...hosts) as Row[];
    return new Map(rows.map((r) => [String(r.host), String(r.first)]));
  }

  pruneEgress(before: Date) {
    this.db.prepare("DELETE FROM egress WHERE at < ?").run(before.toISOString());
  }

  createProposal(input: { line: string; title: string; why: string; change: string; estimatedUsd: number; paths: string[]; researchNote?: string; thirdParty?: boolean; business?: boolean; commercial?: boolean; sourceIssue?: { number: number; url: string }; origin?: ProposalOrigin; forJobs?: string[] }): Proposal {
    const id = newId();
    this.db
      .prepare(
        "INSERT INTO proposals (id, line, title, why, change, estimated_usd, paths, research_note, third_party, business, commercial, source_issue_number, source_issue_url, origin, for_jobs, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)",
      )
      .run(id, input.line, input.title, input.why, input.change, input.estimatedUsd, JSON.stringify(input.paths), input.researchNote ?? null, input.thirdParty ? 1 : 0, input.business ? 1 : 0, input.commercial ? 1 : 0, input.sourceIssue?.number ?? null, input.sourceIssue?.url ?? null, input.origin ?? null, input.forJobs?.length ? JSON.stringify(input.forJobs) : null, this.stamp());
    return this.getProposal(id)!;
  }

  getProposal(id: string): Proposal | undefined {
    const row = this.db.prepare("SELECT * FROM proposals WHERE id = ?").get(id) as Row | undefined;
    return row && toProposal(row);
  }

  /** Oldest first. */
  listProposals(filter: { line?: string; status?: ProposalStatus[]; since?: Date } = {}): Proposal[] {
    const where: string[] = [];
    const values: string[] = [];
    if (filter.status?.length) {
      where.push(`status IN (${filter.status.map(() => "?").join(", ")})`);
      values.push(...filter.status);
    }
    if (filter.line) {
      where.push("line = ?");
      values.push(filter.line);
    }
    if (filter.since) {
      where.push("created_at >= ?");
      values.push(filter.since.toISOString());
    }
    const sql = `SELECT * FROM proposals ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at ASC, rowid ASC`;
    return (this.db.prepare(sql).all(...values) as Row[]).map(toProposal);
  }

  /**
   * Decides a proposal that is still `from` (pending by default; approved when
   * the owner rejects work the initiative took on its own, or when it was
   * reverted); false when it no longer was. The job and who decided are kept when not given.
   */
  updateProposal(id: string, patch: { status: "approved" | "rejected" | "reverted"; note?: string; jobId?: string; decidedBy?: "owner" | "initiative"; from?: ProposalStatus }): boolean {
    const r = this.db
      .prepare("UPDATE proposals SET status = ?, decided_at = ?, note = ?, job_id = COALESCE(?, job_id), decided_by = COALESCE(?, decided_by) WHERE id = ? AND status = ?")
      .run(patch.status, this.stamp(), patch.note ?? null, patch.jobId ?? null, patch.decidedBy ?? null, id, patch.from ?? "pending");
    return Number(r.changes) === 1;
  }

  /** Jobs the initiative opened on its own (with an autonomy) since `since`, across every line. */
  autonomousJobsSince(since: Date): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS n FROM jobs WHERE created_at >= ? AND json_extract(source, '$.kind') = 'initiative' AND json_extract(source, '$.autonomy') IS NOT NULL")
      .get(since.toISOString()) as Row;
    return Number(row.n);
  }

  /** Jobs the unjam station opened on its own since a moment, across every line (owner approvals left out). */
  unjamJobsSince(since: Date): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS n FROM jobs WHERE created_at >= ? AND json_extract(source, '$.kind') = 'initiative' AND json_extract(source, '$.origin') = 'unjam' AND json_extract(source, '$.autonomy') IS NOT NULL")
      .get(since.toISOString()) as Row;
    return Number(row.n);
  }

  /** The owner's latest rejections and reverts on a line, most recently decided first. */
  recentRejected(line: string, limit: number): Proposal[] {
    const rows = this.db
      .prepare("SELECT * FROM proposals WHERE line = ? AND status IN ('rejected', 'reverted') ORDER BY decided_at DESC, rowid DESC LIMIT ?")
      .all(line, limit) as Row[];
    return rows.map(toProposal);
  }

  setProposalIssue(id: string, issue: { number: number; url: string }) {
    this.db.prepare("UPDATE proposals SET issue_number = ?, issue_url = ? WHERE id = ?").run(issue.number, issue.url, id);
  }

  markProposalIssueTold(id: string, status: "approved" | "rejected") {
    this.db.prepare("UPDATE proposals SET issue_told = ? WHERE id = ?").run(status, id);
  }

  markProposalIssueClosed(id: string) {
    this.db.prepare("UPDATE proposals SET issue_closed = 1 WHERE id = ?").run(id);
  }

  /** `createdAt` is for imports and tests; absent: now. */
  createResearchNote(input: Omit<ResearchNote, "id" | "createdAt" | "business"> & { business?: boolean; createdAt?: string }): ResearchNote {
    const id = newId();
    this.db
      .prepare("INSERT INTO research_notes (id, line, topic, findings, sources, serves, maturity, skill, business, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, input.line, input.topic, input.findings, JSON.stringify(input.sources), input.serves, input.maturity, input.skill ?? null, input.business ? 1 : 0, input.createdAt ?? this.stamp());
    return this.getResearchNote(id)!;
  }

  getResearchNote(id: string): ResearchNote | undefined {
    const row = this.db.prepare("SELECT * FROM research_notes WHERE id = ?").get(id) as Row | undefined;
    return row && toResearchNote(row);
  }

  setResearchNoteIssue(id: string, issue: { number: number; url: string }) {
    this.db.prepare("UPDATE research_notes SET issue_number = ?, issue_url = ? WHERE id = ?").run(issue.number, issue.url, id);
  }

  /** Newest first. */
  listResearchNotes(filter: { line?: string; skill?: string; since?: Date; limit?: number } = {}): ResearchNote[] {
    const where: string[] = [];
    const values: (string | number)[] = [];
    if (filter.line) {
      where.push("line = ?");
      values.push(filter.line);
    }
    if (filter.skill) {
      where.push("skill = ?");
      values.push(filter.skill);
    }
    if (filter.since) {
      where.push("created_at >= ?");
      values.push(filter.since.toISOString());
    }
    const sql = `SELECT * FROM research_notes ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC, rowid DESC LIMIT ?`;
    return (this.db.prepare(sql).all(...values, filter.limit ?? -1) as Row[]).map(toResearchNote);
  }

  /** Stores a screened catalog entry; the checks live in `acceptFindings`. */
  createCatalogEntry(input: NewCatalogEntry): CatalogEntry {
    const id = newId();
    this.db
      .prepare("INSERT INTO agent_catalog (id, name, description, type, source, license, engines, instructions, reviewed_at, status, line, gap, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, input.name, input.description, input.type, input.source, input.license, JSON.stringify(input.engines), input.instructions, input.reviewedAt, input.status, input.line ?? null, input.gap ?? null, this.stamp());
    return this.getCatalogEntry(id)!;
  }

  getCatalogEntry(id: string): CatalogEntry | undefined {
    const row = this.db.prepare("SELECT * FROM agent_catalog WHERE id = ?").get(id) as Row | undefined;
    return row ? toCatalogEntry(row) : undefined;
  }

  /** Every entry, oldest first, or only those in the given statuses. */
  listCatalog(filter: { status?: CatalogStatus[] } = {}): CatalogEntry[] {
    const where = filter.status?.length ? `WHERE status IN (${filter.status.map(() => "?").join(", ")})` : "";
    return (this.db.prepare(`SELECT * FROM agent_catalog ${where} ORDER BY created_at ASC, rowid ASC`).all(...(filter.status ?? [])) as Row[]).map(toCatalogEntry);
  }

  /** Moves an entry to `added` or `rejected`, only from one of `from`; false when it was not there. */
  decideCatalogEntry(id: string, patch: { status: "added" | "rejected"; line?: string; note?: string; from: CatalogStatus[] }): boolean {
    const result = this.db
      .prepare(`UPDATE agent_catalog SET status = ?, decided_at = ?, line = COALESCE(?, line), note = COALESCE(?, note) WHERE id = ? AND status IN (${patch.from.map(() => "?").join(", ")})`)
      .run(patch.status, this.stamp(), patch.line ?? null, patch.note ?? null, id, ...patch.from);
    return Number(result.changes) > 0;
  }

  /** Adds an event and drops the guest's oldest ones past `GUEST_EVENTS_KEPT`; invitations, accepted runs and uploads and revocations always stay. */
  addGuestEvent(e: Omit<GuestEvent, "seq" | "at">) {
    const prunable = !(e.kind === "invited" || e.kind === "revoked" || ((e.kind === "run" || e.kind === "upload") && e.accepted));
    this.db
      .prepare("INSERT INTO guest_events (at, guest_id, guest_name, kind, target, scope, text, accepted, prunable) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(this.stamp(), e.guest, e.name, e.kind, e.target ?? null, e.scope ?? null, e.text ?? null, e.accepted === undefined ? null : e.accepted ? 1 : 0, prunable ? 1 : 0);
    if (!prunable) return;
    this.db
      .prepare("DELETE FROM guest_events WHERE guest_id = ? AND prunable = 1 AND seq <= (SELECT seq FROM guest_events WHERE guest_id = ? AND prunable = 1 ORDER BY seq DESC LIMIT 1 OFFSET ?)")
      .run(e.guest, e.guest, GUEST_EVENTS_KEPT);
  }

  /** Newest first, of every guest or only of those ids; `before` leaves only the events older than that `seq`, and without `limit` they are all read. */
  listGuestEvents(guests?: string[], page: { before?: number; limit?: number } = {}): GuestEvent[] {
    const where: string[] = [];
    const values: (string | number)[] = [];
    if (guests) {
      where.push(`guest_id IN (${guests.map(() => "?").join(", ")})`);
      values.push(...guests);
    }
    if (page.before !== undefined && page.before !== Infinity) {
      where.push("seq < ?");
      values.push(page.before);
    }
    if (page.limit !== undefined) values.push(page.limit);
    const sql = `SELECT * FROM guest_events ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY seq DESC ${page.limit === undefined ? "" : "LIMIT ?"}`;
    return (this.db.prepare(sql).all(...values) as Row[]).map(toGuestEvent);
  }

  /** Every guest with an event, also those already revoked. */
  guestsWithEvents(): { id: string; name: string }[] {
    return (this.db.prepare("SELECT DISTINCT guest_id, guest_name FROM guest_events").all() as Row[]).map((r) => ({ id: String(r.guest_id), name: String(r.guest_name) }));
  }

  getKv(key: string): string | undefined {
    const row = this.db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as Row | undefined;
    return str(row?.value);
  }

  setKv(key: string, value: string) {
    this.db
      .prepare("INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .run(key, value, this.stamp());
  }

  /** When a kv entry was last written (ISO), for passes that act on changes since their last look. */
  kvUpdatedAt(key: string): string | undefined {
    const row = this.db.prepare("SELECT updated_at FROM kv WHERE key = ?").get(key) as Row | undefined;
    return str(row?.updated_at);
  }

  /** The entries whose key starts with exactly that text, by key; a range, so the primary key's index finds them. */
  kvWithPrefix(prefix: string): [string, string][] {
    const end = prefixEnd(prefix);
    const rows = this.db.prepare(`SELECT key, value FROM kv WHERE key >= ? ${end === undefined ? "" : "AND key < ?"} ORDER BY key`).all(prefix, ...(end === undefined ? [] : [end])) as Row[];
    return rows.map((r) => [String(r.key), String(r.value)]);
  }

  deleteKv(key: string) {
    this.db.prepare("DELETE FROM kv WHERE key = ?").run(key);
  }
}
