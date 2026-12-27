import type { EgressRule } from "../box/egress.js";
import type { SpanRow, Store } from "../state/store.js";

/** Span names the metrics are derived from. */
export const AGENT_SPAN = "gen_ai.invoke_agent";
export const APPROVAL_SPAN = "zero.approval";
/** How long before a period an approval may have started and still count when it ends inside it. */
const APPROVAL_LOOKBACK_MS = 30 * 24 * 3_600_000;

export interface EngineMetrics {
  calls: number;
  costUsd: number;
  unknownCostCalls: number;
}

export interface Metrics {
  from: string;
  to: string;
  delivered: number;
  failed: number;
  stopped: number;
  /** delivered / (delivered + failed); jobs stopped by the owner do not count. Null when nothing finished. */
  successRate: number | null;
  costUsd: number;
  costPerDeliveryUsd: number | null;
  avgDurationMin: number | null;
  /** Agent calls whose engine did not report cost. */
  unknownCostCalls: number;
  pendingQuestions: number;
  /** Time jobs spent waiting for the owner, for questions answered in the window. */
  humanWaitMin: number;
  byEngine: Record<string, EngineMetrics>;
  /** Connections of the box through the egress gate. */
  egress: { connections: number; blocked: number; suspicious: number };
}

/** One site as the egress gate saw it in a period. */
export interface EgressSite {
  host: string;
  port: number;
  connections: number;
  blocked: number;
  /** Refusals with the `suspicious` rule: the ones that hint at a manipulated agent or dependency. */
  suspicious: number;
  bytesUp: number;
  bytesDown: number;
  jobs: string[];
  stations: string[];
  lastAt: string;
  /** Why the last refusal happened. */
  rule?: EgressRule;
  reason?: string;
  /** First seen by this factory inside the period. */
  isNew: boolean;
}

export interface EgressSummary {
  connections: number;
  blocked: number;
  suspicious: number;
  sites: EgressSite[];
}

/**
 * The one definition of what the box reached: per site, with refusals first
 * (suspicious ones on top), then the busiest allowed sites.
 */
export function summarizeEgress(store: Store, filter: { from?: Date; to?: Date; job?: string }): EgressSummary {
  const rows = store.egressSites(filter);
  const origins = new Map<string, { jobs: string[]; stations: string[] }>();
  for (const o of store.egressSiteOrigins(filter)) {
    const entry = origins.get(`${o.host}:${o.port}`) ?? { jobs: [], stations: [] };
    if (o.job && !entry.jobs.includes(o.job)) entry.jobs.push(o.job);
    if (o.station && !entry.stations.includes(o.station)) entry.stations.push(o.station);
    origins.set(`${o.host}:${o.port}`, entry);
  }
  const refusals = store.egressLastRefusals(filter);
  const firstSeen = store.egressFirstSeen([...new Set(rows.map((r) => r.host))]);
  const from = filter.from?.toISOString();
  const sites: EgressSite[] = rows.map((r) => {
    const key = `${r.host}:${r.port}`;
    const why = r.blocked ? refusals.get(key) : undefined;
    return {
      host: r.host,
      port: r.port,
      connections: r.connections,
      blocked: r.blocked,
      suspicious: r.suspicious,
      bytesUp: r.bytesUp,
      bytesDown: r.bytesDown,
      jobs: origins.get(key)?.jobs ?? [],
      stations: origins.get(key)?.stations ?? [],
      lastAt: r.lastAt,
      ...(why?.rule && { rule: why.rule }),
      ...(why?.reason && { reason: why.reason }),
      isNew: from !== undefined && (firstSeen.get(r.host) ?? "") >= from,
    };
  });
  sites.sort((a, b) => b.suspicious - a.suspicious || b.blocked - a.blocked || b.connections - a.connections || a.host.localeCompare(b.host));
  return {
    connections: sites.reduce((n, s) => n + s.connections, 0),
    blocked: sites.reduce((n, s) => n + s.blocked, 0),
    suspicious: sites.reduce((n, s) => n + s.suspicious, 0),
    sites,
  };
}

/**
 * The one definition of every factory metric. `zero status`, the briefing
 * and the MCP tools all call this, so they can never disagree.
 */
export function computeMetrics(store: Store, from: Date, to: Date = new Date()): Metrics {
  const finished = store.finishedSince(from).filter((j) => Date.parse(j.finishedAt!) <= to.getTime());
  const count = (status: string) => finished.filter((j) => j.status === status).length;
  const delivered = count("delivered");
  const failed = count("failed");

  const agents = store.spansSince(AGENT_SPAN, from).filter((s) => Date.parse(s.start) <= to.getTime());
  const byEngine: Record<string, EngineMetrics> = {};
  let costUsd = 0;
  let unknownCostCalls = 0;
  for (const s of agents) {
    const engine = String(s.attrs["zero.engine"] ?? "unknown");
    const cost = Number(s.attrs["zero.cost.usd"] ?? 0);
    const unknown = s.attrs["zero.cost.source"] !== "reported";
    const e = (byEngine[engine] ??= { calls: 0, costUsd: 0, unknownCostCalls: 0 });
    e.calls++;
    e.costUsd += cost;
    if (unknown) e.unknownCostCalls++;
    costUsd += cost;
    if (unknown) unknownCostCalls++;
  }

  const durations = finished.filter((j) => j.status !== "stopped").map((j) => (Date.parse(j.finishedAt!) - Date.parse(j.createdAt)) / 60_000);
  const waits = store
    .spansSince(APPROVAL_SPAN, new Date(from.getTime() - APPROVAL_LOOKBACK_MS))
    .filter((s) => s.end && Date.parse(s.end) >= from.getTime() && Date.parse(s.end) <= to.getTime())
    .map((s) => (Date.parse(s.end!) - Date.parse(s.start)) / 60_000);

  const egress = summarizeEgress(store, { from, to });
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    delivered,
    failed,
    stopped: count("stopped"),
    successRate: delivered + failed ? delivered / (delivered + failed) : null,
    costUsd,
    costPerDeliveryUsd: delivered ? costUsd / delivered : null,
    avgDurationMin: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    unknownCostCalls,
    pendingQuestions: store.listJobs({ status: ["waiting"] }).length,
    humanWaitMin: waits.reduce((a, b) => a + b, 0),
    byEngine,
    egress: { connections: egress.connections, blocked: egress.blocked, suspicious: egress.suspicious },
  };
}

/** Stations that work while the factory is idle (scout, research, the unjam station and the recruiter); they share `limits.usdPerInitiative`. */
const IDLE_STATIONS = new Set(["scout", "research", "unjam", "recruit"]);

/** How an agent called by a package's station is recorded (`package:<package>/<station>`). */
export const PACKAGE_AGENT_PREFIX = "package:";

/** On the span of a research call the person in charge asked for: it has its own cap (`research.usdPerRun`) and takes nothing from the initiative's. */
export const ON_DEMAND_ATTR = "zero.on_demand";

/** Whether an agent call counts against `limits.usdPerInitiative`: one of an idle station or a package, unless it is research on demand. */
export function isIdleCall(s: SpanRow): boolean {
  const agent = String(s.attrs["gen_ai.agent.name"]);
  if (agent === "research" && s.attrs[ON_DEMAND_ATTR]) return false;
  return IDLE_STATIONS.has(agent) || agent.startsWith(PACKAGE_AGENT_PREFIX);
}

/** Local midnight, the boundary of the daily budget. */
export function startOfDay(now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Estimated spend so far today across all agent calls (what is really billed is in src/budget.ts). */
export function spentToday(store: Store, now = new Date()): number {
  return store.spansSince(AGENT_SPAN, startOfDay(now)).reduce((sum, s) => sum + Number(s.attrs["zero.cost.usd"] ?? 0), 0);
}

/** Whether the daily limit stops new jobs. A limit of 0 means "free engines only". */
export function dailyBudgetReached(spent: number, limitUsd: number): boolean {
  return limitUsd === 0 ? spent > 0 : spent >= limitUsd;
}
