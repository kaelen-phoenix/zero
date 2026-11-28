import { stringify } from "yaml";
import { afterEach, describe, expect, it, vi } from "vitest";
import { guestLog, inviteGuest, listGuests, revokeGuest, type FactoryContext } from "../src/app.js";
import { formatGuestLog, formatGuests } from "../src/format.js";
import { log } from "../src/log.js";
import { factoryConfig } from "../src/packages.js";
import { GUEST_LOG_MAX, guestForKey, guestForSession, recordGuestActivity } from "../src/panel/guests.js";
import { panelKey, rotatePanelKey, sessionFor } from "../src/panel/key.js";
import { cleanup, gitRepo, tempDir, testFactory, writeTree } from "./helpers.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const NOW = new Date("2026-11-04T12:00:00Z");
const MODULE = "export async function pass() {}\n";

/** A package `hello` with tabs noticias and privada, stations publicar (on demand) and otra, and the given manifest keys. */
function pkg(extra: Record<string, unknown> = {}): string {
  const dir = tempDir("zero-pkg-");
  const manifest = {
    interface: 1,
    name: "hello",
    version: "1.0.0",
    tabs: [
      { name: "noticias", title: "Noticias", data: "items.json" },
      { name: "privada", title: "Privada", data: "privada.json" },
    ],
    stations: [
      { name: "publicar", module: "stations/publicar.mjs", onDemand: true },
      { name: "otra", module: "stations/otra.mjs" },
    ],
    ...extra,
  };
  writeTree(dir, { "zero-package.yaml": stringify(manifest), "stations/publicar.mjs": MODULE, "stations/otra.mjs": MODULE });
  return dir;
}

async function factory(guests: unknown = { tabs: ["noticias"], stations: ["publicar"], parts: true }): Promise<FactoryContext> {
  const ctx = testFactory({ isolation: "worktree", level: "L2", lines: [{ name: "web", repo: gitRepo() }], packages: [{ path: pkg(guests === null ? {} : { guests }), allowCode: true }] }, () => NOW);
  ctx.config = await factoryConfig(ctx.home);
  return ctx;
}

const kvValues = (ctx: FactoryContext) => ctx.store.kvWithPrefix("").map(([, v]) => v);

describe("what a package offers to guests", () => {
  it("loads a valid declaration, with its defaults", async () => {
    const ctx = await factory({ tabs: ["noticias"], parts: true });
    expect(ctx.config.loadedPackages!.problems).toEqual([]);
    expect(ctx.config.loadedPackages!.packages[0]!.guests).toEqual({ tabs: ["noticias"], stations: [], parts: true });
  });

  it("has none when the manifest declares none", async () => {
    const ctx = await factory(null);
    expect(ctx.config.loadedPackages!.packages[0]!.guests).toBeUndefined();
  });

  it("refuses an unknown tab, naming it", async () => {
    const ctx = await factory({ tabs: ["otra"] });
    expect(ctx.config.loadedPackages!.packages).toEqual([]);
    expect(ctx.config.loadedPackages!.problems[0]!.reason).toContain('"otra"');
  });

  it("refuses an unknown station and a station without onDemand", async () => {
    for (const stations of [["nada"], ["otra"]]) {
      const ctx = await factory({ stations });
      expect(ctx.config.loadedPackages!.packages).toEqual([]);
      expect(ctx.config.loadedPackages!.problems[0]!.reason).toContain(`"${stations[0]}"`);
    }
  });

  it("refuses unknown keys", async () => {
    const ctx = await factory({ tabs: ["noticias"], todo: true });
    expect(ctx.config.loadedPackages!.packages).toEqual([]);
    expect(ctx.config.loadedPackages!.problems).toHaveLength(1);
  });
});

describe("creating a guest", () => {
  it("gives the whole package's offer, with a key of its own", async () => {
    const ctx = await factory();
    const r = inviteGuest(ctx, { name: "  Ana ", solo: "hello" });
    if (!r.ok) throw new Error(r.reason);
    expect(r.guest).toMatchObject({ name: "Ana", package: "hello", tabs: ["noticias"], stations: ["publicar"], createdAt: NOW.toISOString() });
    expect(r.guest.id).toMatch(/^[0-9a-f]{8}$/);
    expect(r.guest.part).toBeUndefined();
    expect(r.links.local).toContain("#k=");
    expect(listGuests(ctx)).toEqual([expect.objectContaining({ id: r.guest.id, name: "Ana" })]);
    expect(listGuests(ctx)[0]!.revokedAt).toBeUndefined();
  });

  it("gives a single tab, or a station, and a part", async () => {
    const ctx = await factory();
    const tab = inviteGuest(ctx, { name: "Ana", solo: "hello/noticias" });
    expect(tab.ok && tab.guest).toMatchObject({ tabs: ["noticias"], stations: [] });
    const station = inviteGuest(ctx, { name: "Beto", solo: "hello/publicar", part: "marca-a" });
    expect(station.ok && station.guest).toMatchObject({ tabs: [], stations: ["publicar"], part: "marca-a" });
  });

  it.each([
    [{ name: "", solo: "hello" }, "nombre"],
    [{ name: "x".repeat(61), solo: "hello" }, "60"],
    [{ name: "Ana", solo: "chau" }, "chau"],
    [{ name: "Ana", solo: "hello/privada" }, "privada"],
    [{ name: "Ana", solo: "hello/otra" }, "otra"],
    [{ name: "Ana", solo: "hello/noticias,chau/x" }, "chau"],
    [{ name: "Ana", solo: "" }, "alcance"],
  ])("refuses %o with a reason, storing nothing", async (opts, word) => {
    const ctx = await factory();
    const r = inviteGuest(ctx, opts);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toContain(word);
    expect(listGuests(ctx)).toEqual([]);
  });

  it("refuses a package that offers nothing to guests", async () => {
    const ctx = await factory(null);
    const r = inviteGuest(ctx, { name: "Ana", solo: "hello" });
    expect(!r.ok && r.reason).toContain("guests");
    expect(listGuests(ctx)).toEqual([]);
  });

  it("refuses a part when the package does not allow parts", async () => {
    const ctx = await factory({ tabs: ["noticias"] });
    const r = inviteGuest(ctx, { name: "Ana", solo: "hello", part: "marca-a" });
    expect(r.ok).toBe(false);
    expect(listGuests(ctx)).toEqual([]);
  });

  it("refuses the name of an active guest, not of a revoked one", async () => {
    const ctx = await factory();
    const first = inviteGuest(ctx, { name: "Ana", solo: "hello" });
    expect(inviteGuest(ctx, { name: "Ana", solo: "hello" }).ok).toBe(false);
    revokeGuest(ctx, first.ok ? first.guest.id : "");
    expect(inviteGuest(ctx, { name: "Ana", solo: "hello" }).ok).toBe(true);
  });

  it("keeps its key independent of the panel key", async () => {
    const ctx = await factory();
    const owner = panelKey(ctx.secrets);
    const r = inviteGuest(ctx, { name: "Ana", solo: "hello" });
    if (!r.ok) throw new Error(r.reason);
    const key = new URL(r.links.local!).hash.slice("#k=".length);
    expect(key).not.toBe(owner);
    const rotated = rotatePanelKey(ctx.secrets);
    expect(key).not.toBe(rotated);
    expect(guestForKey(ctx.store, key)?.id).toBe(r.guest.id);
    expect(guestForKey(ctx.store, rotated)).toBeUndefined();
  });

  it("stores no key and no session cookie", async () => {
    const ctx = await factory();
    const r = inviteGuest(ctx, { name: "Ana", solo: "hello" });
    if (!r.ok) throw new Error(r.reason);
    const key = new URL(r.links.local!).hash.slice("#k=".length);
    const values = kvValues(ctx);
    expect(values.some((v) => v.includes(r.guest.id))).toBe(true);
    expect(values.filter((v) => v.includes(key) || v.includes(sessionFor(key)))).toEqual([]);
    expect(JSON.stringify(listGuests(ctx))).not.toContain(key);
    expect(JSON.stringify(listGuests(ctx))).not.toContain(sessionFor(key));
  });
});

describe("revoking a guest", () => {
  it("cuts its session at once", async () => {
    const ctx = await factory();
    const r = inviteGuest(ctx, { name: "Ana", solo: "hello" });
    if (!r.ok) throw new Error(r.reason);
    const session = sessionFor(new URL(r.links.local!).hash.slice("#k=".length));
    expect(guestForSession(ctx.store, session)?.name).toBe("Ana");
    expect(revokeGuest(ctx, r.guest.id)).toBe(true);
    expect(guestForSession(ctx.store, session)).toBeUndefined();
    expect(listGuests(ctx)[0]!.revokedAt).toBe(NOW.toISOString());
    expect(revokeGuest(ctx, r.guest.id)).toBe(false);
  });

  it("returns false for an unknown id, changing nothing", async () => {
    const ctx = await factory();
    inviteGuest(ctx, { name: "Ana", solo: "hello" });
    const before = listGuests(ctx);
    expect(revokeGuest(ctx, "deadbeef")).toBe(false);
    expect(listGuests(ctx)).toEqual(before);
  });
});

describe("a guest's log", () => {
  it("keeps every request, its path without query and whether it was allowed", async () => {
    const ctx = await factory();
    const r = inviteGuest(ctx, { name: "Ana", solo: "hello" });
    if (!r.ok) throw new Error(r.reason);
    recordGuestActivity(ctx.store, r.guest.id, { method: "GET", path: "/packages/hello/noticias?categoria=b", allowed: true }, NOW);
    recordGuestActivity(ctx.store, r.guest.id, { method: "POST", path: "/packages/run", allowed: true, station: "hello/publicar" }, NOW);
    recordGuestActivity(ctx.store, r.guest.id, { method: "GET", path: "/line", allowed: false }, NOW);
    expect(guestLog(ctx, r.guest.id)!.entries).toEqual([
      { at: NOW.toISOString(), method: "GET", path: "/packages/hello/noticias", allowed: true },
      { at: NOW.toISOString(), method: "POST", path: "/packages/run", allowed: true, station: "hello/publicar" },
      { at: NOW.toISOString(), method: "GET", path: "/line", allowed: false },
    ]);
    expect(listGuests(ctx)[0]!.lastActivityAt).toBe(NOW.toISOString());
    expect(guestLog(ctx, "deadbeef")).toBeUndefined();
  });

  it("keeps the newest entries", async () => {
    const ctx = await factory();
    const r = inviteGuest(ctx, { name: "Ana", solo: "hello" });
    if (!r.ok) throw new Error(r.reason);
    for (let i = 0; i < 205; i++) recordGuestActivity(ctx.store, r.guest.id, { method: "GET", path: `/p${i}`, allowed: true }, NOW);
    const entries = guestLog(ctx, r.guest.id)!.entries;
    expect(entries).toHaveLength(GUEST_LOG_MAX);
    expect(entries[0]!.path).toBe("/p5");
    expect(entries.at(-1)!.path).toBe("/p204");
  });

  it("logs a store failure and never throws", async () => {
    const ctx = await factory();
    const warn = vi.spyOn(log, "warn").mockImplementation(() => {});
    vi.spyOn(ctx.store, "setKv").mockImplementation(() => {
      throw new Error("disco lleno");
    });
    expect(() => recordGuestActivity(ctx.store, "deadbeef", { method: "GET", path: "/", allowed: true })).not.toThrow();
    expect(warn).toHaveBeenCalled();
  });
});

describe("formatting guests", () => {
  it("lists each guest with its scope, part and state", async () => {
    const text = formatGuests(
      [{ id: "ab12cd34", name: "Ana", package: "hello", tabs: ["noticias"], stations: [], part: "marca-a", createdAt: "2026-11-04T11:00:00Z", lastActivityAt: "2026-11-04T11:55:00Z" }],
      NOW,
    );
    for (const word of ["Ana", "ab12cd34", "noticias", "marca-a", "activo", "hace 5 min"]) expect(text).toContain(word);
  });

  it("says when there is none, and marks the revoked", () => {
    expect(formatGuests([])).toContain("zero panel invitar");
    const text = formatGuests([{ id: "ab12cd34", name: "Ana", package: "hello", tabs: [], stations: ["publicar"], createdAt: "2026-11-01T12:00:00Z", revokedAt: "2026-11-03T12:00:00Z" }], NOW);
    expect(text).toContain("revocado hace 1 día");
    expect(text).toContain("sin actividad todavía");
  });

  it("shows a log, allowed and refused", () => {
    const guest = { id: "ab12cd34", name: "Ana", package: "hello", tabs: ["noticias"], stations: ["publicar"], createdAt: NOW.toISOString() };
    expect(formatGuestLog(guest, [])).toContain("Todavía no hizo nada");
    const text = formatGuestLog(guest, [
      { at: NOW.toISOString(), method: "POST", path: "/packages/run", allowed: true, station: "hello/publicar" },
      { at: NOW.toISOString(), method: "GET", path: "/line", allowed: false },
    ]);
    expect(text).toContain("POST /packages/run (hello/publicar) · permitido");
    expect(text).toContain("GET /line · sin acceso");
  });
});
