import type { FactoryContext, JobAction } from "../app.js";
import { coordReady, readMachines } from "../coord/pass.js";
import type { StatusRecord } from "../coord/protocol.js";
import { machineIdentity } from "../machine.js";
import { factoryKey } from "./key.js";
import { createPeerClient, PEER_READ_MS, type PeerClient, type PeerJob, type PeerMachine, type PeerResult } from "./peer.js";

/** The oldest a machine's state may be when a page is served with it. */
export const LIVE_MS = 5_000;
/** How long a machine that failed is left alone. */
export const RETRY_MS = 15_000;
/** Past these nobody is looking at the panel: what was heard says nothing any more, and the last pass counts again. */
const KEPT_LIVE_MS = 2 * LIVE_MS;
const KEPT_OFFLINE_MS = RETRY_MS + LIVE_MS;

/** What this machine's panel hears first hand from the others', only in memory. */
export interface LiveFactory {
  /** Asks, all at once, every machine whose state is old. It never throws and takes no longer than one question. */
  refresh(): Promise<void>;
  /** Whether that machine answered or not; undefined when it was not asked lately. */
  state(machine: string): "live" | "offline" | undefined;
  /** What the machines that answered told. */
  records(): StatusRecord[];
  /** A job in detail from a machine that is live; undefined, asking nothing, from any other. */
  job(machine: string, id: string): Promise<PeerResult<PeerJob> | undefined>;
  /** Does something to a job on a machine that is live; undefined, sending nothing, on any other. Never sent twice. */
  act(machine: string, id: string, action: JobAction): Promise<PeerResult<string> | undefined>;
  /** Whether the last refresh found the factory's key; undefined before the first one. */
  hasKey(): boolean | undefined;
}

interface Heard {
  url: string;
  asked: number;
  ended: number;
  record?: StatusRecord;
}

const others = (ctx: Pick<FactoryContext, "store" | "config">) => {
  const own = machineIdentity(ctx.store, ctx.config).id;
  return (readMachines(ctx.store) ?? []).filter((m) => m.id !== own);
};

export function createLiveFactory(ctx: Pick<FactoryContext, "store" | "config">, client: PeerClient, opts: { key: () => string | undefined; now: () => number }): LiveFactory {
  const { now } = opts;
  const heard = new Map<string, Heard>();
  const asking = new Map<string, Promise<void>>();
  let key: boolean | undefined;

  const ask = (machine: PeerMachine & { panelUrl: string }): Promise<void> => {
    const under = asking.get(machine.id);
    if (under) return under;
    const asked = now();
    const run = client.status(machine).then((r) => {
      heard.set(machine.id, { url: machine.panelUrl, asked, ended: now(), ...(r.ok && { record: r.result }) });
    }).finally(() => asking.delete(machine.id));
    asking.set(machine.id, run);
    return run;
  };
  /** What was heard of a machine, while it still says something. */
  const current = (id: string): Heard | undefined => {
    const h = heard.get(id);
    return h && (h.record ? now() - h.asked <= KEPT_LIVE_MS : now() - h.ended <= KEPT_OFFLINE_MS) ? h : undefined;
  };

  return {
    async refresh() {
      if (!coordReady(ctx)) return heard.clear();
      key = opts.key() !== undefined;
      if (!key) return heard.clear();
      const machines = others(ctx).flatMap((m) => (m.panelUrl ? [{ id: m.id, panelUrl: m.panelUrl }] : []));
      for (const [id, h] of heard) if (!machines.some((m) => m.id === id && m.panelUrl === h.url)) heard.delete(id);
      const old = (id: string, max: number) => {
        const h = heard.get(id);
        return !h || (h.record ? now() - h.asked >= max : now() - h.ended >= RETRY_MS);
      };
      if (!machines.some((m) => old(m.id, LIVE_MS))) return;
      // Waiting for one makes the rest older: those that would go over the limit meanwhile are asked too.
      await Promise.all(machines.filter((m) => old(m.id, LIVE_MS - PEER_READ_MS)).map(ask));
    },
    state(machine) {
      const h = current(machine);
      return h && (h.record ? "live" : "offline");
    },
    records: () => [...heard.keys()].flatMap((id) => current(id)?.record ?? []),
    async job(machine, id) {
      const h = current(machine);
      if (!h?.record) return undefined;
      const r = await client.job({ id: machine, panelUrl: h.url }, id);
      // A refusal is that machine answering; anything else is a machine that failed.
      if (!r.ok && r.kind !== "refused") heard.set(machine, { url: h.url, asked: now(), ended: now() });
      return r;
    },
    async act(machine, id, action) {
      const h = current(machine);
      if (!h?.record) return undefined;
      const r = await client.act({ id: machine, panelUrl: h.url }, id, action);
      // What it told before is old now: the next page asks again.
      if (r.ok || r.kind === "refused") heard.delete(machine);
      else heard.set(machine, { url: h.url, asked: now(), ended: now() });
      return r;
    },
    hasKey: () => key,
  };
}

/** What `zero panel fabrica` checks: this machine's address and key, and how each other machine answers. */
export interface ConnectionCheck {
  address?: string;
  key: boolean;
  machines: { name: string; result: "connected" | Exclude<PeerResult<unknown>, { ok: true }> }[];
}

/** Asks every other machine of the last pass once; undefined without `distributed`. */
export async function checkConnection(ctx: FactoryContext, client?: PeerClient): Promise<ConnectionCheck | undefined> {
  const distributed = ctx.config.distributed;
  if (!distributed) return undefined;
  const key = factoryKey(ctx.secrets);
  const asking = client ?? createPeerClient(ctx, { key: () => key });
  const machines = await Promise.all(others(ctx).map(async (m) => {
    const r = await asking.status(m);
    return { name: m.name, result: r.ok ? ("connected" as const) : r };
  }));
  return { ...(distributed.panelUrl && { address: distributed.panelUrl }), key: key !== undefined, machines };
}
