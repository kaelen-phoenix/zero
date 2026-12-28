import { AGENT_STATIONS, customAgentChain, stationChain, type ChainLink, type CustomAgent, type FactoryConfig, type StationName } from "./config.js";
import { othersJobUsd, othersPlans, othersSpentSince } from "./coord/spend.js";
import type { QuotaReport, QuotaWindow } from "./engines/index.js";
import { minVersion, signInHint } from "./engines/sign-in.js";
import type { SpanRow, Store } from "./state/store.js";
import { AGENT_SPAN, dailyBudgetReached, spentToday, startOfDay } from "./telemetry/metrics.js";

/** Plan readings older than the longest window (a week) say nothing about now. */
const READING_MAX_AGE_MS = 8 * 86_400_000;
/** How long new work waits when a plan refuses calls without saying when it renews. */
const UNKNOWN_RESET_MS = 15 * 60_000;

const DAY_LIMIT = "se alcanzó el límite de gasto del día";

export interface PlanWindow extends QuotaWindow {
  engine: string;
}

/** Where one engine stands: whether stations may use it now, and why not. */
export interface EngineBudget {
  engine: string;
  /** From its latest reported call; `unknown` until it reports one. */
  billing: QuotaReport["billing"] | "unknown";
  paused: boolean;
  /** When it can work again (ISO); absent for the daily dollar cap, which resets tomorrow. */
  until?: string;
  /** Why it is paused, for the owner. */
  reason?: string;
  /** The version found, when it is paused for being older than zero needs. */
  outdated?: string;
}

/** A station working with a replacement because its own engine is paused. */
export interface Replacement {
  /** The paused engine. */
  engine: string;
  until?: string;
  reason?: string;
  /** The replacement doing its work. */
  with: string;
}

export interface BudgetState {
  /** How the default engine is billed, from its latest reported call. */
  billing: QuotaReport["billing"] | "unknown";
  /** Real spend today: calls billed per use. Subscription calls cost nothing extra. */
  spentUsd: number;
  /** What every call today would have cost per use, as the engines estimate it. */
  estimatedUsd: number;
  limitUsd: number;
  /** Share of each plan window the factory leaves to the owner, 0 to 99. */
  reservePercent: number;
  /** Current windows of subscription plans; renewed ones are left out. */
  windows: PlanWindow[];
  /** In a distributed factory, when other machines' spend or plan readings are part of this: the spend and the limits are the whole factory's. */
  shared?: true;
  /** Every engine the stations may use, their replacements included. */
  engines: EngineBudget[];
  /** The latest expiry (ISO) each engine reported for its stored session. */
  credentialExpiries?: { engine: string; expiresAt: string }[];
  /** Paused engines whose stations keep working with a replacement. */
  replacements: Replacement[];
  /** True when new work must wait. */
  reached: boolean;
  /** Why it waits, for the owner. */
  reason?: string;
  /** When the plan lets work resume (ISO), if it is what stops it. */
  until?: string;
}

interface Reading {
  engine: string;
  billing: QuotaReport["billing"];
  windows: QuotaWindow[];
  limited: boolean;
  /** ISO time the engine's stored session expires; kept from an earlier call when a later one does not say. */
  credentialExpiresAt?: string;
  at: Date;
}

/** The latest reading of each engine on this machine, from its agent spans. It alone tells how calls are billed here. */
function readings(store: Store, now: Date): Map<string, Reading> {
  const latest = new Map<string, Reading>();
  for (const s of store.spansSince(AGENT_SPAN, new Date(now.getTime() - READING_MAX_AGE_MS))) {
    const billing = s.attrs["zero.billing"];
    const engine = String(s.attrs["zero.engine"] ?? "");
    if (billing !== "subscription" && billing !== "api") continue;
    let windows: QuotaWindow[] = [];
    try {
      windows = JSON.parse(String(s.attrs["zero.quota"] ?? "[]")) as QuotaWindow[];
    } catch {
      // a malformed reading only loses its windows
    }
    // Spans come in start order; a later call's reading replaces an earlier one.
    const reported = s.attrs["zero.credential.expires_at"];
    const credentialExpiresAt = typeof reported === "string" ? reported : billing === "subscription" ? latest.get(engine)?.credentialExpiresAt : undefined;
    latest.set(engine, { engine, billing, windows, limited: s.attrs["zero.quota.limited"] === true || s.attrs["zero.quota.limited"] === 1, ...(credentialExpiresAt && { credentialExpiresAt }), at: new Date(s.end ?? s.start) });
  }
  return latest;
}

/** How an engine refused its latest call on this machine: its session expired, or it is older than zero needs (the version found). */
interface Refusal {
  at: Date;
  outdated?: string;
}

/** When each engine's latest call on this machine ended, if the engine refused that call itself. */
function refusals(store: Store, now: Date): Map<string, Refusal> {
  const latest = new Map<string, Refusal | undefined>();
  for (const s of store.spansSince(AGENT_SPAN, new Date(now.getTime() - UNKNOWN_RESET_MS))) {
    const mark = s.attrs["zero.engine.signed_out"];
    const outdated = s.attrs["zero.engine.outdated"];
    const at = new Date(s.end ?? s.start);
    // Spans come in start order; a later call without a mark means the engine answers again.
    latest.set(String(s.attrs["zero.engine"] ?? ""), typeof outdated === "string" && outdated ? { at, outdated } : mark === true || mark === 1 ? { at } : undefined);
  }
  const out = new Map<string, Refusal>();
  for (const [engine, refusal] of latest) if (refusal) out.set(engine, refusal);
  return out;
}

/** This machine's own subscription readings, as they are published for the others. */
export function planReadings(store: Store, now: Date): { engine: string; at: Date; limited: boolean; windows: QuotaWindow[] }[] {
  return [...readings(store, now).values()].filter((r) => r.billing === "subscription");
}

/**
 * The newest subscription reading another machine of the distributed factory
 * published for an engine: there is one plan per account. None for an engine
 * paid per use here.
 */
function otherPlan(store: Store, config: BudgetConfig, engine: string, own: Reading | undefined, now: Date): Reading | undefined {
  if (own?.billing === "api") return undefined;
  const plan = othersPlans(store, config, new Date(now.getTime() - READING_MAX_AGE_MS), now).get(engine);
  return plan && { ...plan, billing: "subscription", at: new Date(plan.at) };
}

/** When a plan window renews, in the owner's time: "18:30" today, "lun 09:00" another day. */
export function resetTime(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const time = at.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (at.toDateString() === now.toDateString()) return time;
  return `${at.toLocaleDateString("es-AR", { weekday: "short" }).replace(".", "")} ${time}`;
}

/** How a call is billed: its own reading, else its engine's latest one (calls made before engines reported their plan). */
const billingOf = (s: SpanRow, all: Map<string, Reading>) => s.attrs["zero.billing"] ?? all.get(String(s.attrs["zero.engine"] ?? ""))?.billing;

/** How each call was billed, with what is known at `now`. */
export function callBilling(store: Store, now = new Date()): (s: SpanRow) => EngineBudget["billing"] {
  const all = readings(store, now);
  return (s) => {
    const billing = billingOf(s, all);
    return billing === "api" || billing === "subscription" ? billing : "unknown";
  };
}

/**
 * What today's calls really cost, for every engine or only one, the other
 * machines of a distributed factory included. A call billed like its engine's
 * latest reading is not counted while that is unknown: the next call tells.
 */
function billedToday(store: Store, config: BudgetConfig, all: Map<string, Reading>, now: Date, engine?: string): number {
  const own = store
    .spansSince(AGENT_SPAN, startOfDay(now))
    .filter((s) => (engine === undefined || String(s.attrs["zero.engine"] ?? "") === engine) && billingOf(s, all) === "api")
    .reduce((sum, s) => sum + Number(s.attrs["zero.cost.usd"] ?? 0), 0);
  return own + othersSpentSince(store, config, startOfDay(now), (s) => (engine === undefined || s.engine === engine) && s.billing === "api");
}

/**
 * What these calls cost that is really charged. Subscription calls cost
 * nothing extra; calls whose billing is still unknown count.
 */
export function billedUsd(store: Store, spans: SpanRow[], now = new Date()): number {
  const all = readings(store, now);
  return spans.filter((s) => billingOf(s, all) !== "subscription").reduce((sum, s) => sum + Number(s.attrs["zero.cost.usd"] ?? 0), 0);
}

/** What a job's calls really cost, for its `usdPerJob` cap: here and on the machines of a distributed factory that had it before. */
export function jobBilledUsd(store: Store, config: Pick<FactoryConfig, "distributed">, jobId: string, now = new Date()): number {
  return billedUsd(store, store.spansForJob(jobId).filter((s) => s.name === AGENT_SPAN), now) + othersJobUsd(store, config, jobId);
}

type BudgetConfig = Pick<FactoryConfig, "engine" | "limits" | "stations" | "fallback" | "distributed"> & {
  agents?: Pick<CustomAgent, "engine" | "model">[];
  lines?: { agents?: Pick<CustomAgent, "engine" | "model">[] }[];
  loadedPackages?: { agents: Pick<CustomAgent, "engine" | "model">[] };
};

/** The chains of every custom agent: global, per line and from packages. */
function customAgentChains(config: BudgetConfig): ChainLink[][] {
  const agents = [...(config.agents ?? []), ...(config.lines ?? []).flatMap((l) => l.agents ?? []), ...(config.loadedPackages?.agents ?? [])];
  return agents.map((a) => customAgentChain(config, a));
}

/**
 * Where one engine stands. A subscription waits while one of its windows is
 * used up (or past the owner's reserve) or after it refused a call, by the
 * newest reading of every machine; per-use billing waits a little after its key
 * ran out of credit, and once that engine's own spend today reaches the daily
 * dollar cap. With no reading here, another machine's plan may only pause it.
 */
function engineBudget(store: Store, config: BudgetConfig, engine: string, all: Map<string, Reading>, now: Date, windows: PlanWindow[], refused: Map<string, Refusal>): EngineBudget {
  const r = all.get(engine);
  // Its session expired or it is too old: wait a little for the person in charge to sign in again or update it, then try again.
  const out = refused.get(engine);
  if (out) {
    const until = new Date(out.at.getTime() + UNKNOWN_RESET_MS);
    const hint = signInHint(engine);
    const reason = out.outdated
      ? `${engine} ${out.outdated} es anterior a la versión ${minVersion(engine) ?? "mínima"} que necesita zero: actualizalo`
      : `falta iniciar sesión en el motor ${engine}${hint ? `: ${hint}` : ""}`;
    if (until > now) return { engine, billing: r?.billing ?? "unknown", paused: true, until: until.toISOString(), reason, ...(out.outdated && { outdated: out.outdated }) };
  }
  const other = otherPlan(store, config, engine, r, now);
  if (!r) {
    const pause = other && planPause(config, other, now, windows);
    // Its own calls do not count until one tells how it is billed; what the other machines were charged does.
    if (dailyBudgetReached(billedToday(store, config, all, now, engine), config.limits.usdPerDay)) return { engine, billing: "unknown", paused: true, reason: DAY_LIMIT };
    return { engine, billing: "unknown", paused: false, ...pause };
  }
  if (r.billing === "api") {
    const until = new Date(r.at.getTime() + UNKNOWN_RESET_MS);
    if (r.limited && until > now) return { engine, billing: "api", paused: true, until: until.toISOString(), reason: "la clave de API se quedó sin saldo" };
    return dailyBudgetReached(billedToday(store, config, all, now, engine), config.limits.usdPerDay)
      ? { engine, billing: "api", paused: true, reason: DAY_LIMIT }
      : { engine, billing: "api", paused: false };
  }
  const pause = planPause(config, other && other.at > r.at ? other : r, now, windows);
  return { engine, billing: "subscription", paused: false, ...pause };
}

/** The pause a subscription's reading asks for, if any; its current windows are added to `windows`. */
function planPause(config: BudgetConfig, r: Reading, now: Date, windows: PlanWindow[]): { paused: true; until: string; reason: string } | undefined {
  const { engine } = r;
  const reservePercent = config.limits.reservePercent;
  let stopAt: Date | undefined;
  let stopBy: PlanWindow | undefined;
  for (const w of r.windows) {
    if (w.resetsAt && new Date(w.resetsAt) <= now) continue;
    const window = { ...w, engine };
    windows.push(window);
    const overReserve = reservePercent > 0 && (w.utilization ?? 0) >= 1 - reservePercent / 100;
    if (w.status !== "exhausted" && !overReserve) continue;
    const until = w.resetsAt ? new Date(w.resetsAt) : new Date(r.at.getTime() + UNKNOWN_RESET_MS);
    if (until > now && (!stopAt || until > stopAt)) {
      stopAt = until;
      stopBy = window;
    }
  }
  // Refused without saying which window: wait a little and try again.
  if (r.limited && !stopBy) {
    const until = new Date(r.at.getTime() + UNKNOWN_RESET_MS);
    if (until > now) stopAt = until;
  }
  if (!stopAt) return undefined;
  const reason = stopBy
    ? stopBy.status === "exhausted"
      ? `se usó todo el cupo de ${stopBy.label} de la suscripción`
      : `se llegó al ${100 - reservePercent}% del cupo de ${stopBy.label}; el resto queda para vos`
    : "la suscripción no acepta más pedidos por ahora";
  return { paused: true, until: stopAt.toISOString(), reason };
}

/** Every engine of the stations' and custom agents' chains, by name. */
function engineBudgets(store: Store, config: BudgetConfig, now: Date, windows: PlanWindow[] = []): Map<string, EngineBudget> {
  const all = readings(store, now);
  const refused = refusals(store, now);
  const out = new Map<string, EngineBudget>();
  const chains = [...AGENT_STATIONS.map((station) => stationChain(config, station)), ...customAgentChains(config)];
  for (const chain of chains) {
    for (const { engine } of chain) {
      if (!out.has(engine)) out.set(engine, engineBudget(store, config, engine, all, now, windows, refused));
    }
  }
  return out;
}

/** "claude pausado hasta 23:20", or why when it waits until tomorrow. */
export function pausedText(e: Pick<EngineBudget, "engine" | "until" | "reason">, now = new Date()): string {
  return e.until ? `${e.engine} pausado hasta ${resetTime(e.until, now)}` : `${e.engine} pausado (${e.reason ?? "sin cupo"})`;
}

/** The engine a station's next call runs on. */
export interface EngineChoice {
  engine: string;
  model?: string;
  billing: EngineBudget["billing"];
  /** False when every engine of the chain is paused; the station's own is chosen then. */
  available: boolean;
  /** The station's own engine, when this is a replacement. */
  replaces?: string;
  /** Why the replacement, for the trace and the panel. */
  reason?: string;
}

/**
 * The first engine of the station's chain that is not paused, or the
 * station's own engine when all are. Only engines the owner configured are
 * ever chosen.
 */
export function pickEngine(store: Store, config: BudgetConfig, station: StationName, now = new Date()): EngineChoice {
  return pickFromChain(store, config, stationChain(config, station), now);
}

/** pickEngine for a custom agent, on its own chain (see customAgentChain). */
export function pickAgentEngine(store: Store, config: BudgetConfig, agent: Pick<CustomAgent, "engine" | "model">, now = new Date()): EngineChoice {
  return pickFromChain(store, config, customAgentChain(config, agent), now);
}

function pickFromChain(store: Store, config: BudgetConfig, chain: ChainLink[], now: Date): EngineChoice {
  const budgets = engineBudgets(store, config, now);
  const missing = chain.filter((l) => !budgets.has(l.engine));
  if (missing.length) {
    const all = readings(store, now);
    const refused = refusals(store, now);
    for (const { engine } of missing) if (!budgets.has(engine)) budgets.set(engine, engineBudget(store, config, engine, all, now, [], refused));
  }
  const own = chain[0]!;
  const ownBudget = budgets.get(own.engine)!;
  const index = chain.findIndex((l) => !budgets.get(l.engine)!.paused);
  if (index <= 0) return { ...own, billing: ownBudget.billing, available: index === 0 };
  const link = chain[index]!;
  return { ...link, billing: budgets.get(link.engine)!.billing, available: true, replaces: own.engine, reason: ownBudget.outdated ? ownBudget.reason : pausedText(ownBudget, now) };
}

/** Whether an engine runs on a subscription, so per-job dollar caps do not apply to it. */
export function onSubscription(store: Store, engine: string, now = new Date()): boolean {
  return readings(store, now).get(engine)?.billing === "subscription";
}

/** The stations every queued job needs; `reply` only answers comments. */
const LINE_AGENTS: readonly StationName[] = ["spec", "build", "review", "security"];

const when = (e: EngineBudget) => (e.until ? Date.parse(e.until) : Number.POSITIVE_INFINITY);

/**
 * The single answer to "can the factory start more work now?". Each engine is
 * paused on its own (see engineBudget); work waits only while some station a
 * job needs (or some custom agent) has every engine of its chain paused, and
 * resumes once every such station has one again.
 */
export function budgetState(store: Store, config: BudgetConfig, now = new Date()): BudgetState {
  const all = readings(store, now);
  const windows: PlanWindow[] = [];
  const budgets = engineBudgets(store, config, now, windows);
  const replacements: Replacement[] = [];
  let stop: EngineBudget | undefined;
  const chains = [...LINE_AGENTS.map((station) => stationChain(config, station)), ...customAgentChains(config)];
  for (const links of chains) {
    const chain = links.map((l) => budgets.get(l.engine)!);
    const own = chain[0]!;
    const working = chain.find((e) => !e.paused);
    if (working) {
      if (working !== own && !replacements.some((r) => r.engine === own.engine && r.with === working.engine)) {
        replacements.push({ engine: own.engine, until: own.until, reason: own.reason, with: working.engine });
      }
      continue;
    }
    // The station works again with the first of its engines to renew (tomorrow for a daily cap).
    const first = chain.reduce((a, b) => (when(b) < when(a) ? b : a));
    if (!stop || when(first) > when(stop)) stop = first;
  }

  const othersUsd = othersSpentSince(store, config, startOfDay(now));
  const shared = othersUsd > 0 || [...budgets.keys()].some((engine) => otherPlan(store, config, engine, all.get(engine), now));
  const base = {
    billing: all.get(config.engine)?.billing ?? ("unknown" as const),
    spentUsd: billedToday(store, config, all, now),
    estimatedUsd: spentToday(store, now) + othersUsd,
    limitUsd: config.limits.usdPerDay,
    reservePercent: config.limits.reservePercent,
    windows,
    ...(shared && { shared: true as const }),
    engines: [...budgets.values()],
    credentialExpiries: [...all.values()].filter((r) => r.credentialExpiresAt).map((r) => ({ engine: r.engine, expiresAt: r.credentialExpiresAt! })),
    replacements,
  };
  if (stop) return { ...base, reached: true, reason: stop.reason, ...(stop.until && { until: stop.until }) };
  return { ...base, reached: false };
}
