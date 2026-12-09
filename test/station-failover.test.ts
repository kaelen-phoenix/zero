import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { requestStationRun, uploadToStation, type FactoryContext } from "../src/app.js";
import { heartbeat, listMachines, memoryCoord, readStationLeaseOf, stationRef, type CoordApi } from "../src/coord/protocol.js";
import { holdsStation, stationsPass } from "../src/coord/stations.js";
import { onDemandPass, packagesPass, routeStationRuns, runsHere, scheduledPass } from "../src/line/packages.js";
import { machineIdentity } from "../src/machine.js";
import { factoryConfig } from "../src/packages.js";
import { cleanup, fakeAgents, gitRepo, tempDir, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const NOON = new Date(2026, 5, 10, 12, 1);
const at = (base: Date, minutes: number) => new Date(base.getTime() + minutes * 60_000);
const runner = () => fakeAgents({}).runner;
const caps = { platform: "linux" as const, box: false, engines: [], leases: true as const };

/** One package `plus` whose portable station `cm` runs scheduled, on demand and as a regular pass; every call is noted in a file. */
function plus() {
  const dir = tempDir("zero-pkg-");
  const marker = join(tempDir("zero-marker-"), "calls.txt");
  writeTree(dir, {
    "zero-package.yaml": stringify({
      interface: 1,
      name: "plus",
      version: "1.0.0",
      stations: [{ name: "cm", module: "cm.mjs", schedule: ["12:00"], onDemand: true, portable: true, everyMinutes: 10 }],
    }),
    "cm.mjs": `import { appendFileSync } from "node:fs";
const note = (text) => appendFileSync(${JSON.stringify(marker)}, text + "\\n");
export async function pass(ctx, run) {
  if (run?.onDemand) note("onDemand");
  try { await ctx.fence("effect"); note("fenced-ok"); } catch { note("fenced-no"); }
}
export async function scheduled(ctx, slot) { note("scheduled " + slot.at); }
`,
  });
  return { dir, calls: () => (existsSync(marker) ? readFileSync(marker, "utf8").trim().split("\n") : []) };
}

async function machine(dir: string, name: string, api: CoordApi, entry: Record<string, unknown>, clock: { now: Date }): Promise<FactoryContext> {
  const ctx = testFactory({
    isolation: "worktree",
    level: "L2",
    lines: [{ name: "web", repo: gitRepo(), verify: [`node -e "process.exit(0)"`] }],
    packages: [{ path: dir, allowCode: true, ...entry }],
    distributed: { repository: "me/zero-coord", machine: name },
  });
  ctx.config = await factoryConfig(ctx.home);
  ctx.now = () => clock.now;
  ctx.stationCoord = () => api;
  return ctx;
}

/** The heartbeat and the lease pass of every machine, as the daemon's coordination pass does. */
async function beat(api: CoordApi, now: Date, ...ctxs: FactoryContext[]) {
  for (const ctx of ctxs) {
    const m = machineIdentity(ctx.store, ctx.config);
    await heartbeat(api, m, caps, [], now);
  }
  for (const ctx of ctxs) {
    const m = machineIdentity(ctx.store, ctx.config);
    await stationsPass(ctx, api, m, await listMachines(api, now, 10), now);
  }
}

const entry = { machines: { cm: ["pc-casa", "nube"] } };

async function pair(over: Record<string, unknown> = {}) {
  const { dir, calls } = plus();
  const api = memoryCoord();
  const clock = { now: NOON };
  const a = await machine(dir, "pc-casa", api, { ...entry, ...over }, clock);
  const b = await machine(dir, "nube", api, { ...entry, ...over }, clock);
  return { api, a, b, calls, clock };
}

const lease = (api: CoordApi) => readStationLeaseOf(api, "plus", "cm");

describe("station failover at runtime", () => {
  it("runs only on the machine that holds the lease", async () => {
    const { api, a, b, calls } = await pair();
    expect(runsHere(a, a.config.loadedPackages!.stations[0]!)).toBe(false);
    await beat(api, NOON, a, b);
    expect(runsHere(a, a.config.loadedPackages!.stations[0]!)).toBe(true);
    expect(runsHere(b, b.config.loadedPackages!.stations[0]!)).toBe(false);
    await scheduledPass(b, NOON);
    await scheduledPass(a, NOON);
    expect(calls()).toEqual(["scheduled 12:00"]);
  });

  it("fails closed without a reachable coordination and with an old check", async () => {
    const { api, a, b, clock, calls } = await pair();
    await beat(api, NOON, a, b);
    const station = a.config.loadedPackages!.stations[0]!;
    clock.now = at(NOON, 6);
    expect(holdsStation(a, station).holds).toBe(false);
    clock.now = NOON;
    a.stationCoord = () => undefined;
    expect(runsHere(a, station)).toBe(true);
    await onDemandPass(a, runner(), NOON);
    await packagesPass(a, runner(), NOON);
    expect(calls()).toEqual([]);
  });

  it("the backup takes it after an outage and runs the slot late, once", async () => {
    const { api, a, b, calls, clock } = await pair();
    await beat(api, NOON, a, b);
    // The primary goes down before its 12:00 pass; the backup takes over 20 minutes later.
    clock.now = at(NOON, 20);
    await beat(api, clock.now, b);
    expect((await lease(api))).toMatchObject({ machine: machineIdentity(b.store, b.config).id, epoch: 2 });
    await scheduledPass(b, clock.now);
    await scheduledPass(b, at(clock.now, 1));
    expect(calls()).toEqual(["scheduled 12:00"]);
  });

  it("skips a slot missed by more than lateRunMinutes", async () => {
    const { api, a, b, calls, clock } = await pair();
    await beat(api, NOON, a, b);
    clock.now = at(NOON, 90);
    await beat(api, clock.now, b);
    await scheduledPass(b, clock.now);
    expect(calls()).toEqual([]);
  });

  it("does not run a slot the old holder already ran", async () => {
    const { api, a, b, calls, clock } = await pair();
    await beat(api, NOON, a, b);
    await scheduledPass(a, NOON);
    clock.now = at(NOON, 20);
    await beat(api, clock.now, b);
    await scheduledPass(b, clock.now);
    expect(calls()).toEqual(["scheduled 12:00"]);
  });

  it("fences a machine that still believes it holds the lease", async () => {
    const { api, a, b, calls, clock } = await pair();
    await beat(api, NOON, a, b);
    clock.now = at(NOON, 11);
    await beat(api, clock.now, b);
    // A has no network: its check still says it holds epoch 1, and the lease is B's now.
    clock.now = at(NOON, 11);
    a.store.setKv("coord:station:plus/cm", JSON.stringify({ holds: true, epoch: 1, machine: machineIdentity(a.store, a.config).id, checkedAt: clock.now.toISOString() }));
    await packagesPass(a, runner(), clock.now);
    await scheduledPass(a, clock.now);
    expect(calls()).toEqual([]);
  });

  it("ctx.fence records the attempt with the epoch and rejects once the epoch moved", async () => {
    const { api, a, b, calls, clock } = await pair();
    await beat(api, NOON, a, b);
    await packagesPass(a, runner(), NOON);
    expect(calls()).toEqual(["fenced-ok"]);
    expect((await lease(api))?.attempt?.label).toBe("effect");
    expect((await lease(api))?.busy).toBeUndefined();
    clock.now = at(NOON, 11);
    await beat(api, clock.now, b);
    a.store.setKv("coord:station:plus/cm", JSON.stringify({ holds: true, epoch: 1, machine: machineIdentity(a.store, a.config).id, checkedAt: clock.now.toISOString() }));
    await packagesPass(a, runner(), clock.now);
    expect(calls()).toEqual(["fenced-ok"]);
    expect((await lease(api))?.epoch).toBe(2);
  });

  it("the primary does not take the lease back in the middle of a pass", async () => {
    const { api, a, b, calls, clock } = await pair();
    await beat(api, NOON, a, b);
    clock.now = at(NOON, 11);
    await beat(api, clock.now, b);
    clock.now = at(NOON, 12);
    // The primary is back and checks the lease while B's pass is under way.
    const seen: string[] = [];
    const spying: CoordApi = {
      ...api,
      async update(name, data, from) {
        const sha = await api.update(name, data, from);
        if (name === stationRef("plus", "cm") && data.includes('"busy":true')) {
          await beat(api, clock.now, a);
          seen.push((await lease(api))!.machine);
        }
        return sha;
      },
    };
    b.stationCoord = () => spying;
    await packagesPass(b, runner(), clock.now);
    expect(calls()).toEqual(["fenced-ok"]);
    expect([...new Set(seen)]).toEqual([machineIdentity(b.store, b.config).id]);
    // The pass ended: the primary takes it back.
    clock.now = at(NOON, 13);
    await beat(api, clock.now, a);
    expect(await lease(api)).toMatchObject({ machine: machineIdentity(a.store, a.config).id, epoch: 3 });
  });

  it("routes an on-demand run from the machine without the lease to the holder", async () => {
    const { api, a, b, calls } = await pair();
    await beat(api, NOON, a, b);
    const asked = requestStationRun(b, "plus/cm", NOON, "hola");
    expect(asked).toMatchObject({ ok: true });
    await onDemandPass(b, runner(), NOON);
    expect(calls()).toEqual([]);
    await routeStationRuns(b, api, NOON);
    await routeStationRuns(a, api, NOON);
    await onDemandPass(a, runner(), NOON);
    expect(calls()).toEqual(["onDemand", "fenced-ok"]);
    expect([...(api as ReturnType<typeof memoryCoord>).refs.keys()].filter((k) => k.startsWith("stationreq/"))).toEqual([]);
  });

  it("refuses an upload on the machine without the lease", async () => {
    const { api, a, b } = await pair();
    await beat(api, NOON, a, b);
    const res = await uploadToStation(b, "plus/cm", { name: "a.zip", content: new Uint8Array([1]) }, NOON);
    expect(res).toMatchObject({ ok: false, reason: expect.stringContaining("concesión") });
  });

  it("reads and writes no lease without lists", async () => {
    const { dir, calls } = plus();
    const api = memoryCoord();
    const a = await machine(dir, "pc-casa", api, { machines: { cm: "pc-casa" } }, { now: NOON });
    await beat(api, NOON, a);
    await scheduledPass(a, NOON);
    await routeStationRuns(a, api, NOON);
    expect(calls()).toEqual(["scheduled 12:00"]);
    expect(api.calls.filter((c) => /stations|stationreq|stationstate/.test(c))).toEqual([]);
  });
});
