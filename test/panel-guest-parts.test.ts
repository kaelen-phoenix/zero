import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { guestList, guestLog, inviteGuest, packageTabFile, packageTabView, revokeGuest, type FactoryContext } from "../src/app.js";
import { formatGuests } from "../src/format.js";
import { factoryConfig, packageDataDir } from "../src/packages.js";
import { cleanup, tempDir, testFactory, writeTree } from "./helpers.js";

afterEach(cleanup);

const MODULE = { "stations/publicar.mjs": "export async function pass() {}\n" };
const tabs = [
  { name: "noticias", title: "Noticias", data: "items.json" },
  { name: "privada", title: "Privada", data: "privada.json" },
];
const stations = [
  { name: "publicar", module: "stations/publicar.mjs", onDemand: true, uploads: {} },
  { name: "fija", module: "stations/publicar.mjs" },
];

/** A factory with one package `hello` declaring these tabs and stations and the given `guests`. */
async function factory(guests: unknown): Promise<FactoryContext> {
  const dir = tempDir("zero-pkg-");
  writeTree(dir, { "zero-package.yaml": stringify({ interface: 1, name: "hello", version: "1.0.0", tabs, stations, ...(guests !== undefined && { guests }) }), ...MODULE });
  const ctx = testFactory({ packages: [{ path: dir, allowCode: true }] });
  ctx.config = await factoryConfig(ctx.home);
  return ctx;
}

describe("a package that offers stations and parts to guests", () => {
  it("loads with its declaration", async () => {
    const { packages, problems } = (await factory({ tabs: ["noticias"], parts: true })).config.loadedPackages!;
    expect(problems).toEqual([]);
    expect(packages[0]!.guests).toMatchObject({ tabs: ["noticias"], parts: true, run: [], upload: [] });
  });

  it("counts an offered station as its run and, when it takes files, its upload", async () => {
    const { packages } = (await factory({ tabs: ["noticias"], stations: ["publicar"] })).config.loadedPackages!;
    expect(packages[0]!.guests).toEqual({ tabs: ["noticias"], stations: ["publicar"], run: ["publicar"], upload: ["publicar"] });
  });

  it.each<[string, unknown, RegExp]>([
    ["an unknown tab", { tabs: ["otra"] }, /"otra"/],
    ["a station without onDemand", { stations: ["fija"] }, /guests\.stations.*"fija".*onDemand/],
    ["an unknown station", { stations: ["otra"] }, /guests\.stations.*"otra"/],
    ["parts and a scope at once", { tabs: ["noticias"], parts: true, scope: { name: "cuenta", title: "Cuenta" } }, /scope y parts/],
  ])("is left out when it offers %s", async (_what, guests, reason) => {
    const { packages, problems } = (await factory(guests)).config.loadedPackages!;
    expect(packages).toEqual([]);
    expect(problems).toEqual([{ package: expect.any(String), reason: expect.stringMatching(reason) }]);
  });
});

describe("a guest limited to a part", () => {
  async function partsFactory() {
    const ctx = await factory({ tabs: ["noticias"], stations: ["publicar"], parts: true });
    const dir = packageDataDir(ctx.home, "hello");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "items.json"), JSON.stringify({ items: [{ title: "De A", category: "a", file: "a.zip" }, { title: "De B", category: "b", file: "b.zip" }] }));
    for (const name of ["a", "b"]) writeFileSync(join(dir, `${name}.zip`), name);
    return { ctx, dir };
  }

  it("sees only the items of that category, whatever category is asked", async () => {
    const { ctx } = await partsFactory();
    const view = (category?: string) => packageTabView(ctx, "hello", "noticias", category, ["a"])!;
    expect(view("b").items).toEqual([]);
    expect(view("b").categories).toEqual(["a"]);
    expect(view().items.map((i) => i.title)).toEqual(["De A"]);
    expect(packageTabView(ctx, "hello", "noticias")!.items.map((i) => i.title)).toEqual(["De A", "De B"]);
  });

  it("downloads only the files of that part", async () => {
    const { ctx, dir } = await partsFactory();
    expect(packageTabFile(ctx, "hello", "noticias", "a.zip", ["a"])).toBe(join(realpathSync(dir), "a.zip"));
    expect(packageTabFile(ctx, "hello", "noticias", "b.zip", ["a"])).toBeUndefined();
  });

  it("is invited with --solo as a comma list and --parte", async () => {
    const { ctx } = await partsFactory();
    const r = inviteGuest(ctx, { name: "Ana", only: ["hello/noticias,hello/publicar"], values: ["marca-a"] });
    if (!r.ok) throw new Error(r.reason);
    const [ana] = guestList(ctx);
    expect(ana).toMatchObject({ id: expect.stringMatching(/^[0-9a-f]{8}$/), name: "Ana", grants: [{ package: "hello", scope: { values: ["marca-a"] } }] });
    const text = formatGuests(guestList(ctx));
    for (const part of ["Ana", ana!.id, "noticias", "marca-a"]) expect(text).toContain(part);
  });
});

describe("guests by their id", () => {
  async function invited() {
    const ctx = await factory({ tabs: ["noticias"], stations: ["publicar"] });
    const r = inviteGuest(ctx, { name: "Ana", only: ["hello"] });
    if (!r.ok) throw new Error(r.reason);
    return { ctx, id: r.guest.id };
  }

  it("refuses a tab the package does not offer and stores nothing", async () => {
    const ctx = await factory({ tabs: ["noticias"] });
    const r = inviteGuest(ctx, { name: "Ana", only: ["hello/privada"] });
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining("privada") });
    expect(guestList(ctx)).toEqual([]);
  });

  it("refuses a part for a package without parts", async () => {
    const ctx = await factory({ tabs: ["noticias"] });
    expect(inviteGuest(ctx, { name: "Ana", only: ["hello"], values: ["marca-a"] }).ok).toBe(false);
    expect(guestList(ctx)).toEqual([]);
  });

  it("revokes by id, and an unknown id changes nothing", async () => {
    const { ctx, id } = await invited();
    expect(revokeGuest(ctx, "00000000").ok).toBe(false);
    expect(guestList(ctx)).toHaveLength(1);
    expect(revokeGuest(ctx, id).ok).toBe(true);
    expect(guestList(ctx)).toEqual([]);
    expect(revokeGuest(ctx, id).ok).toBe(false);
  });

  it("gives the log by id", async () => {
    const { ctx, id } = await invited();
    revokeGuest(ctx, id);
    expect(guestLog(ctx, id)?.map((e) => e.kind)).toEqual(["revoked", "invited"]);
    expect(guestLog(ctx, "00000000")).toBeUndefined();
  });
});
