import { findLine } from "./config.js";
import { pendingDependencies } from "./line/after.js";
import type { FactoryContext } from "./app.js";
import type { Job, Store } from "./state/store.js";
import { migrationHolds } from "./line/migration-delivery.js";

/** A paused line's kv key; the value is when the pause started (ISO). It lives in state.db, never in the factory file. */
export const linePauseKey = (line: string) => `line-paused:${line}`;

/** When the line was paused, or undefined while it works. */
export function linePaused(store: Store, line: string): string | undefined {
  return store.getKv(linePauseKey(line)) || undefined;
}

/** Why a run asked for on demand cannot look at a paused line. */
export const pausedProblem = (line: string) => `la línea "${line}" está en pausa: reanudala con zero line resume ${line}`;

/**
 * Queued or running jobs that keep the factory busy: queued jobs of a paused line wait for it to resume, ones
 * held by a migration wait for their first pull request and ones with pending dependencies wait for those, so
 * none of them holds back other lines' work, the initiative or the daytime unjam.
 */
export function activeJobs(store: Store, status: ("queued" | "running")[] = ["queued", "running"]): Job[] {
  const paused = new Map<string, boolean>();
  const isPaused = (line: string) => {
    if (!paused.has(line)) paused.set(line, !!linePaused(store, line));
    return paused.get(line)!;
  };
  const held = migrationHolds(store);
  return store.listJobs({ status, limit: -1 }).filter((j) => j.status !== "queued" || (!isPaused(j.line) && !held.has(j.id) && !pendingDependencies(j).length));
}

export interface PausedLine {
  line: string;
  since: string;
  /** Queued jobs of the line waiting for it to resume. */
  queued: number;
}

/** The factory's paused lines, each with when it started and how many queued jobs wait for it. */
export function pausedLines(ctx: FactoryContext): PausedLine[] {
  const paused = ctx.config.lines.flatMap((l) => {
    const since = linePaused(ctx.store, l.name);
    return since ? [{ line: l.name, since }] : [];
  });
  if (!paused.length) return [];
  const queued = ctx.store.listJobs({ status: ["queued"] });
  return paused.map((p) => ({ ...p, queued: queued.filter((j) => j.line === p.line).length }));
}

export interface PauseResult {
  line: string;
  since?: string;
  /** False when the line already was in that state. */
  changed: boolean;
  text: string;
}

/** Pauses a line: no new work starts in it until it is resumed. Pausing it again keeps the first start. */
export function pauseLine(ctx: FactoryContext, name: string, now = new Date()): PauseResult {
  const line = findLine(ctx.config, name).name;
  const before = linePaused(ctx.store, line);
  if (before) return { line, since: before, changed: false, text: `La línea ${line} ya estaba en pausa desde ${before}.` };
  const since = now.toISOString();
  ctx.store.setKv(linePauseKey(line), since);
  return { line, since, changed: true, text: `Línea ${line} en pausa: no empieza trabajos nuevos y los pedidos esperan en la cola hasta que la reanudes con zero line resume ${line}.` };
}

/** Resumes a paused line; its queued jobs start as usual. Resuming a working line changes nothing. */
export function resumeLine(ctx: FactoryContext, name: string): PauseResult {
  const line = findLine(ctx.config, name).name;
  if (!linePaused(ctx.store, line)) return { line, changed: false, text: `La línea ${line} no estaba en pausa.` };
  ctx.store.deleteKv(linePauseKey(line));
  return { line, changed: true, text: `Línea ${line} reanudada: sus trabajos en cola empiezan con normalidad.` };
}
