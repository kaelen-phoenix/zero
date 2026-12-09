import { describe, expect, it } from "vitest";
import { CoordConflict, heartbeat, memoryCoord, readStationLeaseOf, recordStationAttempt, setStationBusy, StationFenced, stationLeasePass, stationRef, stationState, STATION_STATE_MAX_BYTES, type StationLeaseOptions } from "../src/coord/protocol.js";

const caps = { platform: "linux" as const, box: false, engines: [] };
const t0 = new Date("2026-11-15T09:00:00Z");
const later = (m: number): Date => new Date(t0.getTime() + m * 60_000);
const base = { package: "social", station: "post", machines: ["id-a", "id-b", "id-c"], takeoverMinutes: 10, returnToPrimary: "when-idle" as const };
const as = (self: string, now: Date, extra: Partial<StationLeaseOptions> = {}): StationLeaseOptions => ({ ...base, self, now, ...extra });

describe("station lease", () => {
  it("creates it at epoch 1 and renews it", async () => {
    const api = memoryCoord();
    expect(await stationLeasePass(api, as("id-a", t0))).toMatchObject({ holds: true, took: true, lease: { epoch: 1, machine: "id-a" } });
    expect(await stationLeasePass(api, as("id-a", later(5)))).toMatchObject({ holds: true, took: false, lease: { epoch: 1, at: later(5).toISOString() } });
  });

  it("does not take it while the holder renewed in time", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    expect(await stationLeasePass(api, as("id-b", later(10)))).toMatchObject({ holds: false });
    expect((await readStationLeaseOf(api, "social", "post"))?.machine).toBe("id-a");
  });

  it("is taken by the backup after an outage, with epoch + 1", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    expect(await stationLeasePass(api, as("id-b", later(11)))).toMatchObject({ holds: true, took: true, lease: { epoch: 2, machine: "id-b" } });
  });

  it("counts the holder's machine heartbeat as a sign of life", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    await heartbeat(api, { id: "id-a", name: "a" }, caps, [], later(15));
    expect(await stationLeasePass(api, as("id-b", later(20)))).toMatchObject({ holds: false });
  });

  it("lets exactly one of two racing takes win", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    const [b, c] = await Promise.all([stationLeasePass(api, as("id-b", later(30))), stationLeasePass(api, as("id-c", later(30)))]);
    expect([b.holds, c.holds].filter(Boolean)).toHaveLength(1);
    expect((await readStationLeaseOf(api, "social", "post"))?.epoch).toBe(2);
  });

  it("never gives it to a machine outside the list", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    expect(await stationLeasePass(api, as("id-z", later(60)))).toEqual({ holds: false });
    expect((await readStationLeaseOf(api, "social", "post"))?.machine).toBe("id-a");
  });

  it("returns to the primary only when the pass is idle", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    const took = await stationLeasePass(api, as("id-b", later(11)));
    await setStationBusy(api, { package: "social", station: "post", self: "id-b", epoch: took.lease!.epoch, busy: true, now: later(12) });
    expect(await stationLeasePass(api, as("id-a", later(13)))).toMatchObject({ holds: false });
    await setStationBusy(api, { package: "social", station: "post", self: "id-b", epoch: 2, busy: false, now: later(14) });
    expect(await stationLeasePass(api, as("id-a", later(15)))).toMatchObject({ holds: true, lease: { epoch: 3, machine: "id-a" } });
  });

  it("never returns to the primary in never mode while the holder lives", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    await stationLeasePass(api, as("id-b", later(11)));
    expect(await stationLeasePass(api, as("id-a", later(12), { returnToPrimary: "never" }))).toMatchObject({ holds: false });
    expect(await stationLeasePass(api, as("id-a", later(40), { returnToPrimary: "never" }))).toMatchObject({ holds: true, lease: { epoch: 3 } });
  });

  it("does not take a lease that does not read", async () => {
    const api = memoryCoord();
    await api.create(stationRef("social", "post"), "not json");
    expect(await stationLeasePass(api, as("id-a", later(60)))).toEqual({ holds: false });
  });
});

describe("epoch fencing", () => {
  const attempt = (api: ReturnType<typeof memoryCoord>, self: string, epoch: number) => recordStationAttempt(api, { package: "social", station: "post", self, epoch, label: "publish", now: later(20) });

  it("accepts the current epoch and stores the attempt", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    await attempt(api, "id-a", 1);
    expect((await readStationLeaseOf(api, "social", "post"))?.attempt).toMatchObject({ label: "publish" });
  });

  it("refuses an old epoch after another machine took over", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    await stationLeasePass(api, as("id-b", later(11)));
    await expect(attempt(api, "id-a", 1)).rejects.toBeInstanceOf(StationFenced);
  });

  it("fails closed when the coordination cannot be reached", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    const down = { ...api, read: async () => Promise.reject(new Error("sin red")) };
    await expect(attempt(down, "id-a", 1)).rejects.toThrow("sin red");
  });
});

describe("station shared state", () => {
  const state = (api: ReturnType<typeof memoryCoord>, self = "id-a", epoch = 1) => stationState(api, { package: "social", station: "post", self, epoch });

  it("writes by compare-and-swap", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    const s = state(api);
    const v1 = await s.write("last-run", "1");
    expect(await s.read("last-run")).toEqual({ value: "1", version: v1 });
    await expect(s.write("last-run", "x")).rejects.toBeInstanceOf(CoordConflict);
    await s.write("last-run", "2", v1);
    await expect(s.write("last-run", "3", v1)).rejects.toBeInstanceOf(CoordConflict);
    expect((await s.read("last-run"))?.value).toBe("2");
  });

  it("refuses a value over the limit", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    await expect(state(api).write("big", "x".repeat(STATION_STATE_MAX_BYTES + 1))).rejects.toThrow("límite");
  });

  it("refuses writes from a machine without the lease", async () => {
    const api = memoryCoord();
    await stationLeasePass(api, as("id-a", t0));
    await expect(state(api, "id-b").write("k", "1")).rejects.toBeInstanceOf(StationFenced);
    await stationLeasePass(api, as("id-b", later(11)));
    await expect(state(api, "id-a").write("k", "1")).rejects.toBeInstanceOf(StationFenced);
    await state(api, "id-b", 2).write("k", "1");
  });
});
