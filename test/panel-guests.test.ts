import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { stringify } from "yaml";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANDON_KEY, guestLog, inviteGuest, revokeGuest, setRemoteMcp, type FactoryContext } from "../src/app.js";
import { stationOnDemandKey } from "../src/line/packages.js";
import { log } from "../src/log.js";
import { factoryConfig, packageDataDir } from "../src/packages.js";
import { panelKey, rotatePanelKey, sessionFor } from "../src/panel/key.js";
import { createPanelServer } from "../src/panel/server.js";
import { REMOTE_URL_KEY } from "../src/panel/tunnel.js";
import { cleanup, gitRepo, tempDir, testFactory, writeTree } from "./helpers.js";

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => (s.closeAllConnections(), s.close(r)))));
  cleanup();
  vi.restoreAllMocks();
});

const MODULE = "export async function pass() {}\n";
const NOTICIAS = "/packages/hello/noticias";
const ITEMS = [
  { title: "Nota de A", category: "a", file: "a.txt" },
  { title: "Nota de B", category: "b", file: "b.txt" },
];

/**
 * A panel whose factory has a package `hello` with tabs noticias (offered to guests), privada and otra (not offered),
 * on-demand stations publicar (offered) and otra (not offered), and data with items of categories a and b.
 */
async function panel() {
  const dir = tempDir("zero-pkg-");
  const manifest = {
    interface: 1,
    name: "hello",
    version: "1.0.0",
    tabs: [
      { name: "noticias", title: "Noticias", data: "items.json" },
      { name: "privada", title: "Privada", data: "items.json" },
      { name: "otra", title: "Otra", data: "items.json" },
    ],
    stations: [
      { name: "publicar", module: "a.mjs", onDemand: true, uploads: { maxMb: 1 } },
      { name: "otra", module: "a.mjs", onDemand: true },
    ],
    guests: { tabs: ["noticias"], stations: ["publicar"], parts: true },
  };
  writeTree(dir, { "zero-package.yaml": stringify(manifest), "a.mjs": MODULE });
  const ctx = testFactory({ level: "L2", isolation: "worktree", lines: [{ name: "tienda", repo: gitRepo() }], packages: [{ path: dir, allowCode: true }] });
  ctx.config = await factoryConfig(ctx.home);
  expect(ctx.config.loadedPackages!.problems).toEqual([]);
  const data = packageDataDir(ctx.home, "hello");
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, "items.json"), JSON.stringify({ items: ITEMS }));
  writeFileSync(join(data, "a.txt"), "contenido a");
  writeFileSync(join(data, "b.txt"), "contenido b");
  const server = createPanelServer(ctx, { key: () => panelKey(ctx.secrets) });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const owner = `zero_panel=${sessionFor(panelKey(ctx.secrets))}`;
  const get = (path: string, cookie: string) => fetch(base + path, { headers: { cookie }, redirect: "manual" });
  const post = (path: string, form: Record<string, string>, headers: Record<string, string>) =>
    fetch(base + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: base, ...headers }, body: new URLSearchParams(form).toString(), redirect: "manual" });
  return { ctx, base, owner, get, post };
}

/** A guest of the panel and its session cookie. */
function invite(ctx: FactoryContext, solo = "hello", part?: string) {
  const r = inviteGuest(ctx, { name: "Ana", solo, ...(part && { part }) });
  if (!r.ok) throw new Error(r.reason);
  const key = new URLSearchParams(r.links.local!.split("#")[1]).get("k")!;
  return { guest: r.guest, key, cookie: `zero_panel=${sessionFor(key)}` };
}

const nav = (html: string) => /<nav class="side"[\s\S]*?<\/nav>/.exec(html)![0];

describe("signing in with a guest key", () => {
  it("sets the session of the guest's own key", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    const r = await p.post("/login", { k: g.key }, {});
    expect(r.status).toBe(303);
    expect(r.headers.get("set-cookie")).toContain(`zero_panel=${sessionFor(g.key)};`);
  });

  it("refuses a revoked key", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    revokeGuest(p.ctx, g.guest.id);
    const r = await p.post("/login", { k: g.key }, {});
    expect(r.status).toBe(401);
    expect(r.headers.get("set-cookie")).toBeNull();
  });

  it("still works after the panel key rotates", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    rotatePanelKey(p.ctx.secrets);
    expect(g.key).not.toBe(panelKey(p.ctx.secrets));
    expect((await p.post("/login", { k: g.key }, {})).status).toBe(303);
    expect((await p.get("/", g.cookie)).status).toBe(200);
  });

  it("keeps the owner's login working", async () => {
    const p = await panel();
    invite(p.ctx);
    const r = await p.post("/login", { k: panelKey(p.ctx.secrets) }, {});
    expect(r.headers.get("set-cookie")).toContain(`zero_panel=${sessionFor(panelKey(p.ctx.secrets))};`);
    expect((await p.get("/line", p.owner)).status).toBe(200);
  });
});

describe("what a guest reaches", () => {
  it("gets its home and is refused the owner's pages", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    const home = await p.get("/", g.cookie);
    expect(home.status).toBe(200);
    const html = await home.text();
    expect(html).toContain("Hola, Ana");
    expect(html).toContain(`href="${NOTICIAS}"`);
    expect(html).toContain(`value="hello/publicar"`);
    expect(html).not.toContain("hello/otra");
    for (const path of ["/line", "/egress", "/requests", "/job/00000000", "/proposals", "/research", "/monitor", "/control-room", "/briefing", "/report", "/about", "/agents", "/remote-chat", "/packages", "/line/events", "/control-room/events", "/guests"]) {
      const r = await p.get(path, g.cookie);
      expect(r.status, path).toBe(403);
      expect(nav(await r.text()), path).not.toContain(`href="/line"`);
    }
  });

  it("is refused owner actions without running them", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    const r = await p.post("/andon", { state: "on" }, { cookie: g.cookie });
    expect(r.status).toBe(403);
    expect(p.ctx.store.getKv(ANDON_KEY)).toBeUndefined();
    for (const path of ["/request", "/requests", "/unjam", "/research", "/egress/rule", "/egress/mode", "/job/00000000/merge", "/agents/catalog/add"]) {
      expect((await p.post(path, { text: "x", site: "a.com", action: "allow", mode: "open" }, { cookie: g.cookie })).status, path).toBe(403);
    }
    expect(p.ctx.store.listJobs()).toEqual([]);
  });

  it("is refused a tab out of its scope", async () => {
    const p = await panel();
    const g = invite(p.ctx, "hello/noticias");
    expect((await p.get("/packages/hello/otra", g.cookie)).status).toBe(403);
    expect((await p.get("/packages/hello/privada", g.cookie)).status).toBe(403);
    expect((await p.get("/packages/hello/otra/files/a.txt", g.cookie)).status).toBe(403);
    expect((await p.get(NOTICIAS, g.cookie)).status).toBe(200);
  });

  it("is not signed in on the remote chat's approval page", async () => {
    const p = await panel();
    setRemoteMcp(p.ctx, true);
    p.ctx.store.setKv(REMOTE_URL_KEY, "https://ab-cd.trycloudflare.com");
    const g = invite(p.ctx);
    const registered = await fetch(`${p.base}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] }) });
    const client = ((await registered.json()) as { client_id: string }).client_id;
    const challenge = createHash("sha256").update("v".repeat(50)).digest("base64url");
    const params = new URLSearchParams({ client_id: client, redirect_uri: "https://claude.ai/api/mcp/auth_callback", response_type: "code", code_challenge: challenge, code_challenge_method: "S256", scope: "zero:read", state: "s" });
    const r = await p.get(`/oauth/authorize?${params}`, g.cookie);
    expect(r.status).toBe(401);
    expect(await r.text()).toContain(`action="/login"`);
    const owner = await p.get(`/oauth/authorize?${params}`, p.owner);
    expect(owner.status).toBe(200);
  });

  it("signs out", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    const r = await p.post("/logout", {}, { cookie: g.cookie });
    expect(r.status).toBe(303);
    expect(r.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});

describe("a guest's pages", () => {
  it("show only the guest's tabs in the menu", async () => {
    const p = await panel();
    const g = invite(p.ctx, "hello/noticias");
    const html = await (await p.get(NOTICIAS, g.cookie)).text();
    const menu = nav(html);
    expect(menu).toContain(`href="${NOTICIAS}"`);
    expect(menu).toContain(`action="/logout"`);
    for (const href of ["/line", "/egress", "/packages", "/packages/hello/otra", "/packages/hello/privada"]) expect(html).not.toContain(`href="${href}"`);
  });

  it("keep the owner's menu for the owner", async () => {
    const p = await panel();
    invite(p.ctx);
    const html = await (await p.get(NOTICIAS, p.owner)).text();
    expect(html).toContain(`href="/line"`);
    expect(html).toContain(`href="/packages/hello/otra"`);
  });
});

describe("a guest with a part", () => {
  it("sees only the items of its part, whatever the filter asks", async () => {
    const p = await panel();
    const g = invite(p.ctx, "hello", "a");
    const html = await (await p.get(`${NOTICIAS}?categoria=b`, g.cookie)).text();
    expect(html).toContain("Nota de A");
    expect(html).not.toContain("Nota de B");
    expect(html).not.toContain(`<option value="b"`);
  });

  it("downloads only files of its part", async () => {
    const p = await panel();
    const g = invite(p.ctx, "hello", "a");
    const own = await p.get(`${NOTICIAS}/files/a.txt`, g.cookie);
    expect(own.status).toBe(200);
    expect(await own.text()).toBe("contenido a");
    expect((await p.get(`${NOTICIAS}/files/b.txt`, g.cookie)).status).toBe(404);
    // The owner still gets every file.
    expect((await p.get(`${NOTICIAS}/files/b.txt`, p.owner)).status).toBe(200);
  });
});

describe("revoking a guest", () => {
  it("cuts the next request", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    expect((await p.get("/", g.cookie)).status).toBe(200);
    revokeGuest(p.ctx, g.guest.id);
    const r = await p.get("/", g.cookie);
    expect(r.status).toBe(401);
    expect(await r.text()).toContain(`action="/login"`);
  });
});

describe("a guest's station runs", () => {
  it("asks a run of a station in scope", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    const r = await p.post("/packages/run", { station: "hello/publicar", pedido: "subir" }, { cookie: g.cookie });
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toMatch(/^\/\?msg=/);
    expect(p.ctx.store.getKv(stationOnDemandKey("hello", "publicar"))).toBeDefined();
  });

  it("is refused a station out of scope", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    const r = await p.post("/packages/run", { station: "hello/otra" }, { cookie: g.cookie });
    expect(r.status).toBe(403);
    expect(p.ctx.store.getKv(stationOnDemandKey("hello", "otra"))).toBeUndefined();
    const up = await fetch(`${p.base}/packages/upload?station=hello%2Fotra`, { method: "POST", headers: { cookie: g.cookie, origin: p.base }, body: new FormData(), redirect: "manual" });
    expect(up.status).toBe(403);
  });
});

describe("a guest's log", () => {
  it("records allowed and refused requests, without the query", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    await p.get(`${NOTICIAS}?categoria=a`, g.cookie);
    await p.get("/line", g.cookie);
    await p.post("/packages/run", { station: "hello/otra" }, { cookie: g.cookie });
    const entries = guestLog(p.ctx, g.guest.id)!.entries;
    expect(entries.map(({ method, path, allowed, station }) => ({ method, path, allowed, station }))).toEqual([
      { method: "GET", path: NOTICIAS, allowed: true, station: undefined },
      { method: "GET", path: "/line", allowed: false, station: undefined },
      { method: "POST", path: "/packages/run", allowed: false, station: "hello/otra" },
    ]);
  });

  it("keeps the newest 200", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    for (let i = 0; i < 205; i++) await p.get(`/x${i}`, g.cookie);
    const entries = guestLog(p.ctx, g.guest.id)!.entries;
    expect(entries).toHaveLength(200);
    expect(entries[0]!.path).toBe("/x5");
    expect(entries.at(-1)!.path).toBe("/x204");
  });

  it("never breaks the request when the store fails", async () => {
    const p = await panel();
    const g = invite(p.ctx);
    const warn = vi.spyOn(log, "warn").mockImplementation(() => {});
    const setKv = p.ctx.store.setKv.bind(p.ctx.store);
    vi.spyOn(p.ctx.store, "setKv").mockImplementation((key, value) => {
      if (key.startsWith("panel-guest-log:")) throw new Error("disco lleno");
      setKv(key, value);
    });
    expect((await p.get("/", g.cookie)).status).toBe(200);
    expect(warn).toHaveBeenCalled();
  });
});
