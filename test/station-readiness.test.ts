import { join } from "node:path";
import { stringify } from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { factoryStatus, packageList, type FactoryContext } from "../src/app.js";
import { heartbeat, listMachines, memoryCoord, type CoordApi } from "../src/coord/protocol.js";
import { MACHINES_KEY } from "../src/coord/pass.js";
import { stationReadiness, stationsPass } from "../src/coord/stations.js";
import { formatPackages, formatStatus } from "../src/format.js";
import { machineIdentity } from "../src/machine.js";
import { packagesPage } from "../src/panel/html.js";
import { factoryConfig } from "../src/packages.js";
import { cleanup, gitRepo, tempDir, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const NOON = new Date(2026, 5, 10, 12, 1);
const caps = { platform: "linux" as const, box: false, engines: [], leases: true as const };

async function machine(name: string, api: CoordApi, secrets: string[] = []): Promise<FactoryContext> {
  const dir = tempDir("zero-pkg-");
  writeTree(dir, {
    "zero-package.yaml": stringify({ interface: 1, name: "plus", version: "1.2.0", stations: [{ name: "cm", module: "cm.mjs", portable: true, secrets: ["INSTAGRAM_ACCESS_TOKEN"], everyMinutes: 10 }] }),
    "cm.mjs": "export async function pass() {}\n",
  });
  const ctx = testFactory({
    isolation: "worktree",
    level: "L2",
    lines: [{ name: "web", repo: gitRepo(), verify: [`node -e "process.exit(0)"`] }],
    packages: [{ path: dir, allowCode: true, machines: { cm: ["pc-casa", "nube"] } }],
    distributed: { repository: "me/zero-coord", machine: name },
  });
  for (const s of secrets) ctx.secrets.set(s, "x");
  ctx.config = await factoryConfig(ctx.home);
  ctx.now = () => NOON;
  ctx.stationCoord = () => api;
  return ctx;
}

/** One heartbeat with readiness and one lease pass, then the stored machine list the views read. */
async function round(api: CoordApi, ctx: FactoryContext, withCaps = caps) {
  const m = machineIdentity(ctx.store, ctx.config);
  await heartbeat(api, m, withCaps, [], NOON, stationReadiness(ctx));
  const machines = await listMachines(api, NOON, 10);
  await stationsPass(ctx, api, m, machines, NOON);
  ctx.store.setKv(MACHINES_KEY, JSON.stringify(machines));
}

describe("station readiness", () => {
  it("publishes what the machine lacks and reads it back strictly", async () => {
    const api = memoryCoord();
    const b = await machine("nube", api);
    await round(api, b);
    const [m] = await listMachines(api, NOON, 10);
    expect(m!.capabilities.leases).toBe(true);
    expect(m!.stations).toEqual({ "plus/cm": { ready: false, missing: ["INSTAGRAM_ACCESS_TOKEN"], version: "1.2.0" } });
    // A bad readiness entry is dropped, never trusted.
    await api.write(`machines/${m!.id}`, JSON.stringify({ ...m, stations: { "plus/cm": { ready: "yes", missing: [] }, "x/y": { ready: true, missing: [] } } }));
    expect((await listMachines(api, NOON, 10))[0]!.stations).toEqual({ "x/y": { ready: true, missing: [] } });
  });

  it("shows holder, epoch, a missing secret and the warning in list, status and panel", async () => {
    const api = memoryCoord();
    const a = await machine("pc-casa", api, ["INSTAGRAM_ACCESS_TOKEN"]);
    const b = await machine("nube", api);
    await round(api, b);
    await round(api, a);
    await round(api, a);
    const list = formatPackages(packageList(a));
    expect(list).toContain("corre en pc-casa (época 2)");
    expect(list).toContain("nube no listo (falta INSTAGRAM_ACCESS_TOKEN)");
    expect(list).toContain("AVISO: la estación plus/cm tiene failover pero ningún respaldo está listo");
    expect(formatStatus(await factoryStatus(a))).toContain("AVISO: la estación plus/cm tiene failover");
    expect(packagesPage(packageList(a), [], "n")).toContain("nube no listo (falta INSTAGRAM_ACCESS_TOKEN)");
  });

  it("shows a ready backup without a warning", async () => {
    const api = memoryCoord();
    const a = await machine("pc-casa", api, ["INSTAGRAM_ACCESS_TOKEN"]);
    const b = await machine("nube", api, ["INSTAGRAM_ACCESS_TOKEN"]);
    await round(api, b);
    await round(api, a);
    const list = formatPackages(packageList(a));
    expect(list).toContain("nube listo");
    expect(list).not.toContain("AVISO");
  });

  it("shows a machine without the capability as old version and never lets it take the station", async () => {
    const api = memoryCoord();
    const a = await machine("pc-casa", api, ["INSTAGRAM_ACCESS_TOKEN"]);
    const b = await machine("nube", api, ["INSTAGRAM_ACCESS_TOKEN"]);
    await round(api, b, { platform: "linux", box: false, engines: [] } as typeof caps);
    await round(api, a);
    expect(formatPackages(packageList(a))).toContain("nube versión vieja");
    expect(formatPackages(packageList(a))).toContain("AVISO");
  });
});
