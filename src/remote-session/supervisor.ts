import { SKIPPING_MODE, type RemoteSessionConfig } from "../config.js";
import type { Store } from "../state/store.js";
import type { RemoteClient, RemoteHandle, RemoteStartOptions } from "./client.js";
import { remoteClient, unsupportedMessage } from "./registry.js";

export const REMOTE_STATE_KEY = "remote-session:state";
/** Consecutive failed starts after which zero stops trying and says so. */
export const MAX_ATTEMPTS = 5;
/** The longest wait between two start attempts. */
export const MAX_BACKOFF_MINUTES = 60;

export type RemoteStatus = "running" | "down" | "stuck" | "stopped" | "unsupported" | "elsewhere";

/** Kept in the store: ids, times and fixed messages, never a token or what the client printed. */
export interface RemoteSessionState {
  status: RemoteStatus;
  client: string;
  machine?: string;
  startedAt?: string;
  lastCheckAt?: string;
  /** A session the person opened by hand: watched, never killed. */
  adopted?: boolean;
  handle?: RemoteHandle;
  connect?: string;
  restarts: number;
  /** Consecutive failed starts. */
  failures: number;
  nextAttemptAt?: string;
  reason?: string;
  action?: string;
}

export interface RemotePassDeps {
  store: Store;
  config: { remoteSession?: RemoteSessionConfig };
  /** The folder used when the config names none. */
  defaultCwd: string;
  machine: string;
  now?: () => Date;
  /** Absent: the registry's. */
  client?: RemoteClient;
  /** Where the session may run now; absent: here. */
  place?: { here: boolean; where?: string };
}

export function readRemoteState(store: Pick<Store, "getKv">): RemoteSessionState | undefined {
  const raw = store.getKv(REMOTE_STATE_KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as RemoteSessionState;
  } catch {
    return undefined;
  }
}

const write = (store: Pick<Store, "setKv">, s: RemoteSessionState) => store.setKv(REMOTE_STATE_KEY, JSON.stringify(s));

/** A message that may come from a client, cut short and without anything that looks like a credential. */
export function safeReason(text: string): string {
  return text
    .replace(/\b(?:sk|pk|ghp|gho|xox[a-z])[-_][A-Za-z0-9_-]{8,}/g, "[oculto]")
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[oculto]")
    .slice(0, 300);
}

/** The wait before the next attempt after `failures` failed starts: doubling from the check interval, capped. */
export const backoffMinutes = (checkMinutes: number, failures: number) => Math.min(MAX_BACKOFF_MINUTES, checkMinutes * 2 ** Math.max(0, failures));

export const remoteStartOptions = (c: RemoteSessionConfig, defaultCwd: string, machine: string): RemoteStartOptions => ({
  cwd: c.cwd ?? defaultCwd,
  name: c.name ?? `zero-${machine}`,
  ...(c.permissionMode ? { permissionMode: c.permissionMode } : {}),
});

const minutes = (ms: number) => ms / 60_000;

/**
 * One look at the remote session: starts it, checks it when due and restarts it
 * with a growing wait. Never throws; what goes wrong ends in the state.
 */
export async function remoteSessionPass(deps: RemotePassDeps): Promise<RemoteSessionState | undefined> {
  const cfg = deps.config.remoteSession;
  if (!cfg || !cfg.enabled) return undefined;
  const now = (deps.now ?? (() => new Date()))();
  const stamp = now.toISOString();
  const prev = readRemoteState(deps.store);
  const base: RemoteSessionState = { restarts: 0, failures: 0, ...(prev && prev.client === cfg.client ? prev : {}), client: cfg.client, status: prev?.status ?? "down", machine: deps.machine };
  const save = (s: RemoteSessionState) => {
    write(deps.store, s);
    return s;
  };

  const client = deps.client ?? remoteClient(cfg.client);
  if (!client) return save({ client: cfg.client, machine: deps.machine, status: "unsupported", restarts: 0, failures: 0, reason: unsupportedMessage(cfg.client) });
  if (base.status === "unsupported" || base.status === "stopped" || base.status === "elsewhere") base.status = "down";
  if (deps.place && !deps.place.here) {
    // Another machine holds it (or the file names another): this one's own session goes, a manual one is only left alone.
    if (prev?.handle && !prev.adopted) await client.stop(prev.handle).catch(() => undefined);
    return save({ ...base, status: "elsewhere", machine: deps.place.where ?? base.machine, handle: undefined, startedAt: undefined, adopted: undefined, connect: undefined, nextAttemptAt: undefined, reason: undefined, action: undefined });
  }
  const opts = remoteStartOptions(cfg, deps.defaultCwd, deps.machine);
  if (cfg.permissionMode && SKIPPING_MODE.test(cfg.permissionMode)) {
    return save({ ...base, status: "stuck", reason: "el modo de permisos aprobaría todo sin preguntar", action: "sacá permissionMode de remoteSession en el archivo de la fábrica" });
  }

  if (base.status === "stuck") return base;

  if (base.status === "running" && base.handle) {
    const due = !base.lastCheckAt || minutes(now.getTime() - Date.parse(base.lastCheckAt)) >= cfg.checkMinutes;
    if (!due) return base;
    const alive = await client.isAlive(base.handle).catch(() => false);
    const connected = alive && client.connected ? await client.connected(base.handle).catch(() => false) : alive;
    if (connected) return save({ ...base, lastCheckAt: stamp, failures: 0, reason: undefined, action: undefined, nextAttemptAt: undefined });
    // Gone: an adopted one is replaced by zero's own, which is a plain start below.
    base.reason = base.adopted ? "la sesión que abriste a mano ya no está" : "la sesión remota se cayó";
    base.status = "down";
    base.adopted = undefined;
    base.nextAttemptAt = undefined;
    base.lastCheckAt = stamp;
    save(base);
  }

  if (base.nextAttemptAt && Date.parse(base.nextAttemptAt) > now.getTime()) return base;

  const existing = base.startedAt || base.restarts ? undefined : await client.detect(opts).catch(() => undefined);
  if (existing) {
    return save({ ...base, status: "running", adopted: true, handle: existing, startedAt: stamp, lastCheckAt: stamp, connect: client.describeConnect(opts, existing), failures: 0, reason: undefined, action: undefined, nextAttemptAt: undefined });
  }

  const started = await client.start(opts).catch((err: Error) => ({ ok: false as const, reason: err.message, auth: false }));
  if (started.ok) {
    return save({
      ...base,
      status: "running",
      adopted: undefined,
      handle: started.handle,
      startedAt: stamp,
      lastCheckAt: stamp,
      connect: started.connect ?? client.describeConnect(opts, started.handle),
      restarts: base.startedAt ? base.restarts + 1 : base.restarts,
      failures: 0,
      reason: undefined,
      action: undefined,
      nextAttemptAt: undefined,
    });
  }
  const failures = base.failures + 1;
  const reason = safeReason(started.reason);
  const failed: RemoteSessionState = { ...base, status: "down", handle: undefined, failures, reason, lastCheckAt: stamp };
  if (failures >= MAX_ATTEMPTS || started.auth) {
    return save({
      ...failed,
      status: "stuck",
      nextAttemptAt: undefined,
      reason: started.auth ? reason : `${reason} (${failures} intentos seguidos)`,
      action: started.auth ? client.loginHint : "revisá el cliente y después corré `zero remoto on` para reintentar",
    });
  }
  return save({ ...failed, nextAttemptAt: new Date(now.getTime() + backoffMinutes(cfg.checkMinutes, failures) * 60_000).toISOString() });
}

/** Turns the session off: stops what zero started, only stops watching what the person opened; the state ends `stopped`. */
export async function stopRemoteSession(deps: Pick<RemotePassDeps, "store" | "client"> & { client?: RemoteClient }): Promise<RemoteSessionState | undefined> {
  const s = readRemoteState(deps.store);
  if (!s) return undefined;
  const client = deps.client ?? remoteClient(s.client);
  if (s.handle && !s.adopted && client) await client.stop(s.handle).catch(() => undefined);
  const stopped: RemoteSessionState = { ...s, status: "stopped", handle: undefined, nextAttemptAt: undefined, reason: undefined, action: undefined };
  write(deps.store, stopped);
  return stopped;
}

/** The daemon is ending: what zero started goes down with it and starts again at the next boot; a manual session stays. */
export async function parkRemoteSession(deps: Pick<RemotePassDeps, "store"> & { client?: RemoteClient }): Promise<void> {
  const s = readRemoteState(deps.store);
  if (!s || s.status !== "running") return;
  const client = deps.client ?? remoteClient(s.client);
  if (s.handle && !s.adopted && client) await client.stop(s.handle).catch(() => undefined);
  write(deps.store, { ...s, status: "down", handle: undefined, startedAt: undefined, adopted: undefined, connect: undefined, nextAttemptAt: undefined });
}

/** `zero remoto on` after a stuck or stopped session: the counters start over. */
export function resetRemoteSession(store: Pick<Store, "getKv" | "setKv">) {
  const s = readRemoteState(store);
  // A running (or down but still handled) session is left alone: resetting it would start a second one.
  if (s && s.status !== "running" && s.status !== "down") write(store, { ...s, status: "down", failures: 0, nextAttemptAt: undefined, reason: undefined, action: undefined });
}
