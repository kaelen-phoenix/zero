import type { FactoryContext } from "../app.js";
import { readMachines } from "../coord/pass.js";
import { stationLeasePass, type CoordApi } from "../coord/protocol.js";
import { log } from "../log.js";
import type { MachineIdentity } from "../machine.js";

/** The lease of the remote session: the same record station failover uses, under a name of its own. */
export const REMOTE_LEASE = { package: "zero", station: "remote-session" } as const;
export const REMOTE_LEASE_KEY = "remote-session:lease";

export interface RemotePlace {
  here: boolean;
  /** The machine it runs on when it is not this one. */
  where?: string;
}

interface LeaseMemory {
  holds: boolean;
  machine?: string;
  checkedAt: string;
}

const isMe = (name: string, me: MachineIdentity): boolean => name === me.id || name.toLowerCase() === me.name.trim().toLowerCase();

function memory(ctx: Pick<FactoryContext, "store">): LeaseMemory | undefined {
  try {
    const v = JSON.parse(ctx.store.getKv(REMOTE_LEASE_KEY) ?? "null") as Partial<LeaseMemory> | null;
    return v && typeof v.holds === "boolean" && typeof v.checkedAt === "string" ? (v as LeaseMemory) : undefined;
  } catch {
    return undefined;
  }
}

/** The machines that may run the session, in order of preference; one entry means a single machine. */
export function remoteMachines(ctx: Pick<FactoryContext, "config">, me: MachineIdentity): string[] {
  const cfg = ctx.config.remoteSession;
  if (!cfg) return [];
  const list = [...new Set([...(cfg.machine ? [cfg.machine] : []), ...(cfg.failover ?? [])])];
  return list.length ? list : [me.name];
}

/**
 * Whether this machine runs the session now. One machine: the file's `machine` (default this one).
 * With `failover` and the distributed factory on, the lease decides, at most every `heartbeatSeconds`
 * and failing closed: without the lease read, a machine does not start.
 */
export async function remotePlace(ctx: Pick<FactoryContext, "store" | "config">, me: MachineIdentity, api: CoordApi | undefined, now: Date): Promise<RemotePlace> {
  const cfg = ctx.config.remoteSession;
  const list = remoteMachines(ctx, me);
  if (!cfg) return { here: false };
  if (!(cfg.failover?.length && ctx.config.distributed)) {
    const want = list[0]!;
    return isMe(want, me) ? { here: true } : { here: false, where: want };
  }
  if (!list.some((n) => isMe(n, me))) return { here: false, where: list[0] };
  const last = memory(ctx);
  const terms = ctx.config.distributed;
  const age = last ? now.getTime() - Date.parse(last.checkedAt) : Infinity;
  if (last && age >= 0 && age < terms.heartbeatSeconds * 1000) return last.holds ? { here: true } : { here: false, ...(last.machine && { where: last.machine }) };
  const keep = (m: Omit<LeaseMemory, "checkedAt">) => ctx.store.setKv(REMOTE_LEASE_KEY, JSON.stringify({ ...m, checkedAt: now.toISOString() } satisfies LeaseMemory));
  if (!api) {
    keep({ holds: false });
    return { here: false, where: last?.machine };
  }
  const machines = readMachines(ctx.store) ?? [];
  const ids = list.flatMap((name) => (isMe(name, me) ? me.id : (machines.find((m) => isMe(name, m) && m.capabilities.leases === true)?.id ?? [])));
  try {
    const result = await stationLeasePass(api, { ...REMOTE_LEASE, machines: ids, self: me.id, takeoverMinutes: terms.leaseMinutes ?? 10, returnToPrimary: "when-idle", now });
    const holder = result.lease && !result.holds ? (machines.find((m) => m.id === result.lease!.machine)?.name ?? result.lease.machine) : undefined;
    keep({ holds: result.holds, ...(holder && { machine: holder }) });
    if (result.took) log.info("sesión remota: esta máquina tomó la concesión");
    return result.holds ? { here: true } : { here: false, ...(holder && { where: holder }) };
  } catch (err) {
    keep({ holds: false });
    log.warn("sesión remota: no se pudo revisar la concesión", { error: String(err) });
    return { here: false };
  }
}
