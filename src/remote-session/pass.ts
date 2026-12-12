import type { FactoryContext } from "../app.js";
import type { CoordApi } from "../coord/protocol.js";
import { log } from "../log.js";
import { machineIdentity } from "../machine.js";
import { remotePlace } from "./placement.js";
import { parkRemoteSession, readRemoteState, remoteSessionPass, stopRemoteSession } from "./supervisor.js";
import type { RemoteClient } from "./client.js";

export interface RemotePassOptions {
  now: Date;
  /** The coordination for the lease of a session with `failover`; absent: none reachable. */
  api?: CoordApi;
  client?: RemoteClient;
  defaultCwd: string;
}

/** One look at the remote session from the daemon: placement, then the supervisor. Never throws. */
export async function remoteDaemonPass(ctx: FactoryContext, o: RemotePassOptions): Promise<void> {
  try {
    const cfg = ctx.config.remoteSession;
    if (!cfg?.enabled) {
      // Turned off by hand in the file: what zero started goes down.
      const s = readRemoteState(ctx.store);
      if (s && (s.status === "running" || s.status === "down")) await stopRemoteSession({ store: ctx.store, client: o.client });
      return;
    }
    const me = machineIdentity(ctx.store, ctx.config);
    const place = await remotePlace(ctx, me, o.api, o.now);
    await remoteSessionPass({ store: ctx.store, config: ctx.config, defaultCwd: o.defaultCwd, machine: me.name, now: () => o.now, client: o.client, place });
  } catch (err) {
    log.warn("remote session pass failed", { error: String(err) });
  }
}

/** The daemon is ending: the child zero started goes down with it. */
export async function remoteDaemonPark(ctx: FactoryContext, client?: RemoteClient): Promise<void> {
  await parkRemoteSession({ store: ctx.store, client }).catch((err) => log.warn("remote session park failed", { error: String(err) }));
}
