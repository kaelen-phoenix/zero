import type { FactoryContext } from "../app.js";
import type { PackageStation } from "../config.js";
import { log } from "../log.js";
import { machineIdentity, type MachineIdentity } from "../machine.js";
import { pinnedMachines } from "../packages.js";
import type { Store } from "../state/store.js";
import { CoordConflict, readStationLeaseOf, recordStationAttempt, setStationBusy, stationLeasePass, stationState, type CoordApi, type MachineView, type StationReadiness, type StationState } from "./protocol.js";

/** What this machine last learned about a station's lease: {holds, epoch?, machine?, checkedAt}. */
export const stationHoldKey = (pkg: string, station: string): string => `coord:station:${pkg}/${station}`;

interface StationHold {
  holds: boolean;
  epoch?: number;
  machine?: string;
  checkedAt: string;
}

/** The machines of a station's list when it has several (failover); empty for a pin or no pin. */
export function failoverMachines(station: Pick<PackageStation, "entry" | "name">): string[] {
  const list = pinnedMachines(station.entry, station.name);
  return list.length > 1 ? list : [];
}

export interface FailoverTerms {
  takeoverMinutes: number;
  returnToPrimary: "when-idle" | "never";
  lateRunMinutes: number;
}

export function failoverTerms(ctx: Pick<FactoryContext, "config">, station: Pick<PackageStation, "entry">): FailoverTerms {
  const f = station.entry.failover;
  return {
    takeoverMinutes: f?.takeoverMinutes ?? ctx.config.distributed?.leaseMinutes ?? 10,
    returnToPrimary: f?.returnToPrimary ?? "when-idle",
    lateRunMinutes: f?.lateRunMinutes ?? 60,
  };
}

const isMe = (name: string, me: Pick<MachineIdentity, "id" | "name">): boolean => name === me.id || name.toLowerCase() === me.name.trim().toLowerCase();

/** Whether the file lists this machine, by name or id. */
export const listsMe = (station: Pick<PackageStation, "entry" | "name">, me: Pick<MachineIdentity, "id" | "name">): boolean => failoverMachines(station).some((n) => isMe(n, me));

function readHold(store: Store, station: PackageStation): StationHold | undefined {
  const raw = store.getKv(stationHoldKey(station.package, station.name));
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as Partial<StationHold> | null;
    return v && typeof v.holds === "boolean" && typeof v.checkedAt === "string" ? (v as StationHold) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether this machine holds the lease of a station with a list, as its last lease pass saw it.
 * An old or missing check counts as not holding (fails closed): the epoch fencing is the real guard.
 */
export function holdsStation(ctx: Pick<FactoryContext, "store" | "config"> & { now?: () => Date }, station: PackageStation): { holds: boolean; epoch?: number } {
  const hold = readHold(ctx.store, station);
  if (!hold?.holds) return { holds: false };
  const age = (ctx.now?.() ?? new Date()).getTime() - Date.parse(hold.checkedAt);
  const fresh = Number.isFinite(age) && age <= (failoverTerms(ctx, station).takeoverMinutes * 60_000) / 2;
  return fresh ? { holds: true, ...(hold.epoch !== undefined && { epoch: hold.epoch }) } : { holds: false };
}

/** The lease holder as the last pass saw it: its machine id and epoch. */
export function knownHolder(store: Store, station: PackageStation): { machine?: string; epoch?: number } {
  const hold = readHold(store, station);
  return { ...(hold?.machine && { machine: hold.machine }), ...(hold?.epoch !== undefined && { epoch: hold.epoch }) };
}

/** The lease pass of every station with a list on this machine; each result is kept for `holdsStation`. A failure never throws. */
export async function stationsPass(ctx: FactoryContext, api: CoordApi, machine: MachineIdentity, machines: MachineView[], now: Date): Promise<void> {
  for (const station of ctx.config.loadedPackages?.stations ?? []) {
    const list = failoverMachines(station);
    if (!list.length) continue;
    const key = stationHoldKey(station.package, station.name);
    const keep = (hold: Omit<StationHold, "checkedAt">) => ctx.store.setKv(key, JSON.stringify({ ...hold, checkedAt: now.toISOString() } satisfies StationHold));
    if (!listsMe(station, machine)) {
      // Not a candidate, but it shows where the station runs.
      const lease = await readStationLeaseOf(api, station.package, station.name).catch(() => undefined);
      keep({ holds: false, ...(lease && { epoch: lease.epoch, machine: lease.machine }) });
      continue;
    }
    // A machine that does not publish the lease capability is an old version: it never takes a failover station.
    const ids = list.flatMap((name) => (isMe(name, machine) ? machine.id : (machines.find((m) => isMe(name, m) && m.capabilities.leases === true)?.id ?? [])));
    try {
      const terms = failoverTerms(ctx, station);
      const result = await stationLeasePass(api, { package: station.package, station: station.name, machines: ids, self: machine.id, now, ...terms });
      keep({ holds: result.holds, ...(result.lease && { epoch: result.lease.epoch, machine: result.lease.machine }) });
      if (result.took) log.info(`${station.package}/${station.name}: esta máquina tomó la estación (época ${result.lease?.epoch})`);
    } catch (err) {
      keep({ holds: false });
      log.warn(`${station.package}/${station.name}: no se pudo revisar la concesión`, { error: String(err) });
    }
  }
}

/** The coordination and epoch a turn of this failover station acts with; undefined when it does not hold the lease now. */
export function stationFence(ctx: FactoryContext, station: PackageStation): { api: CoordApi; epoch: number; self: string } | undefined {
  const api = ctx.stationCoord?.();
  const { holds, epoch } = holdsStation(ctx, station);
  if (!api || !holds || epoch === undefined) return undefined;
  return { api, epoch, self: machineIdentity(ctx.store, ctx.config).id };
}

/** Marks the station busy (a pass under way) or idle in its lease; rejects when the lease is no longer this machine's. */
export async function markStationBusy(ctx: FactoryContext, station: PackageStation, busy: boolean, now: Date): Promise<void> {
  const fence = stationFence(ctx, station);
  if (!fence) throw new Error("la concesión de la estación no es de esta máquina");
  await setStationBusy(fence.api, { package: station.package, station: station.name, self: fence.self, epoch: fence.epoch, busy, now });
}

/** `ctx.fence` and `ctx.shared` of a station: real for a failover station, nothing to fence for any other. */
export function stationSharing(ctx: FactoryContext, station: PackageStation, now: Date): { fence(label: string): Promise<void>; shared: StationState } {
  if (!failoverMachines(station).length) {
    const unavailable = () => Promise.reject(new Error("la estación no tiene failover: no hay estado compartido"));
    return { fence: () => Promise.resolve(), shared: { read: unavailable, write: unavailable } };
  }
  const fence = () => {
    const f = stationFence(ctx, station);
    if (!f) throw new Error("la concesión de la estación no es de esta máquina");
    return f;
  };
  const target = () => ({ package: station.package, station: station.name });
  return {
    fence: async (label) => {
      const f = fence();
      await recordStationAttempt(f.api, { ...target(), self: f.self, epoch: f.epoch, label, now: ctx.now?.() ?? now });
    },
    shared: {
      read: async (key) => {
        const f = fence();
        return stationState(f.api, { ...target(), self: f.self, epoch: f.epoch }).read(key);
      },
      write: async (key, value, version) => {
        const f = fence();
        return stationState(f.api, { ...target(), self: f.self, epoch: f.epoch }).write(key, value, version);
      },
    },
  };
}

/** The shared last-run key of a scheduled time (`09:00` → `sched-0900`). */
const slotKey = (at: string): string => `sched-${at.replace(":", "")}`;

/**
 * Claims a scheduled slot in the shared state before it runs: false when another holder already ran it
 * (the mark is the day), when another write got in first or when the shared state cannot be reached.
 */
export async function claimSlot(ctx: FactoryContext, station: PackageStation, at: string, day: string, now: Date): Promise<boolean> {
  try {
    const { shared } = stationSharing(ctx, station, now);
    const found = await shared.read(slotKey(at));
    if (found && found.value >= day) return false;
    await shared.write(slotKey(at), day, found?.version);
    return true;
  } catch (err) {
    if (!(err instanceof CoordConflict)) log.warn(`${station.package}/${station.name}: no se pudo marcar la hora ${at} en el estado compartido`, { error: String(err) });
    return false;
  }
}

/**
 * What this machine publishes in its heartbeat for each station with a list of machines:
 * whether it can run it (package installed with allow-code, declared secrets present) and the package's version.
 */
export function stationReadiness(ctx: Pick<FactoryContext, "config" | "secrets">): Record<string, StationReadiness> {
  const loaded = ctx.config.loadedPackages;
  const out: Record<string, StationReadiness> = {};
  for (const p of loaded?.packages ?? []) {
    for (const name of p.stations) {
      const station = loaded?.stations.find((s) => s.package === p.name && s.name === name);
      if (!failoverMachines({ entry: p.entry, name }).length) continue;
      const missing = station ? station.secrets.filter((s) => !ctx.secrets.has(s)) : [p.entry.allowCode ? "el paquete" : "--permitir-codigo"];
      out[`${p.name}/${name}`] = { ready: missing.length === 0, missing, version: p.version };
    }
  }
  return out;
}

export interface FailoverMachineView {
  name: string;
  /** `holder` runs the station; the rest are backups. */
  role: "holder" | "backup";
  state: "ready" | "not-ready" | "old" | "silent";
  /** What a not-ready machine lacks. */
  missing: string[];
  alive: boolean;
}

export interface FailoverView {
  /** The holder as the last lease pass saw it. */
  holder?: string;
  epoch?: number;
  machines: FailoverMachineView[];
  /** Set when no backup is ready. */
  warning?: string;
}

/** Where a station with a list runs, its epoch and whether each machine of the list is ready; undefined for a station without a list. */
export function failoverView(ctx: Pick<FactoryContext, "store" | "config">, station: PackageStation, machines: MachineView[]): FailoverView | undefined {
  const list = failoverMachines(station);
  if (!list.length) return undefined;
  const me = machineIdentity(ctx.store, ctx.config);
  const known = knownHolder(ctx.store, station);
  const ref = `${station.package}/${station.name}`;
  const rows = list.map((name) => {
    const self = isMe(name, me);
    const view = machines.find((m) => isMe(name, m) || m.id === (self ? me.id : undefined));
    const id = self ? me.id : view?.id;
    return { name: self ? me.name : (view?.name ?? name), id, view, self };
  });
  const holderId = known.machine;
  const holderRow = rows.find((r) => r.id !== undefined && r.id === holderId);
  const out: FailoverMachineView[] = rows.map((r) => {
    const beat = r.view;
    const base = { name: r.name, role: r === holderRow || (holderRow === undefined && !holderId && r === rows[0]) ? ("holder" as const) : ("backup" as const), alive: r.self || beat?.alive === true };
    if (r.self) {
      const mine = stationReadiness(ctx as Pick<FactoryContext, "config" | "secrets">)[ref];
      return { ...base, ...(mine?.ready ? { state: "ready" as const, missing: [] } : { state: "not-ready" as const, missing: mine?.missing ?? [] }) };
    }
    if (!beat) return { ...base, state: "silent", missing: [] };
    if (beat.capabilities.leases !== true) return { ...base, state: "old", missing: [] };
    const theirs = beat.stations?.[ref];
    return { ...base, ...(theirs?.ready ? { state: "ready" as const, missing: [] } : { state: "not-ready" as const, missing: theirs?.missing ?? (theirs ? [] : ["el paquete"]) }) };
  });
  const backups = out.filter((m) => m.role === "backup");
  const noReady = !backups.some((m) => m.state === "ready" && m.alive);
  return {
    ...(holderId && { holder: holderRow?.name ?? holderId }),
    ...(known.epoch !== undefined && { epoch: known.epoch }),
    machines: out,
    ...(noReady && { warning: `la estación ${ref} tiene failover pero ningún respaldo está listo` }),
  };
}
