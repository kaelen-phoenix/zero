import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { requestWork } from "../src/app.js";
import { parseFactory } from "../src/config.js";
import { panelKey, sessionFor } from "../src/panel/key.js";
import { createPanelServer } from "../src/panel/server.js";
import { cleanup, gitRepo, testFactory } from "./helpers.js";

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => (s.closeAllConnections(), s.close(r)))));
  cleanup();
});

async function panel() {
  const ctx = testFactory({
    level: "L2",
    isolation: "worktree",
    lines: [
      { name: "web", repo: gitRepo(), verify: ["true"] },
      { name: "shop", repo: gitRepo(), package: "tienda" },
    ],
  });
  const server = createPanelServer(ctx, { key: () => panelKey(ctx.secrets) });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const cookie = `zero_panel=${sessionFor(panelKey(ctx.secrets))}`;
  const get = async (path: string) => (await fetch(base + path, { headers: { cookie } })).text();
  const post = (path: string, body: Record<string, string>) =>
    fetch(base + path, { method: "POST", headers: { cookie, origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString(), redirect: "manual" });
  const factory = () => parseFactory(readFileSync(ctx.home.config, "utf8"));
  return { ctx, get, post, factory };
}

describe("archivar una línea desde el panel", () => {
  it("muestra Archivar solo en las líneas que no son de un paquete", async () => {
    const p = await panel();
    const html = await p.get("/agents");
    const card = (name: string) => html.split(`data-line="${name}"`)[1]!.split('<div class="card')[0]!;
    expect(card("web")).toContain('action="/lines/archive"');
    expect(card("shop")).not.toContain('action="/lines/archive"');
  });

  it("pide confirmación primero y archiva con confirm=1", async () => {
    const p = await panel();
    const queued = requestWork(p.ctx, { text: "pedido", line: "web" }).job;
    const first = await p.post("/lines/archive", { line: "web" });
    expect(first.status).toBe(200);
    const html = await first.text();
    expect(html).toContain("¿Archivar la línea web?");
    expect(html).toContain('name="confirm" value="1"');
    expect(p.factory().lines.map((l) => l.name)).toContain("web");
    expect(p.ctx.store.getJob(queued.id)?.status).toBe("queued");

    const second = await p.post("/lines/archive", { line: "web", confirm: "1" });
    expect(second.status).toBe(303);
    expect(second.headers.get("location")).toMatch(/^\/agents/);
    expect(p.factory().archivedLines.map((l) => l.name)).toEqual(["web"]);
    expect(p.factory().lines.map((l) => l.name)).toEqual(["shop"]);
    expect(p.ctx.store.getJob(queued.id)?.status).toBe("stopped");
  });

  it("se niega antes de preguntar con trabajo en marcha", async () => {
    const p = await panel();
    const running = requestWork(p.ctx, { text: "pedido", line: "web" }).job;
    p.ctx.store.updateJob(running.id, { status: "running" });
    const r = await p.post("/lines/archive", { line: "web" });
    expect(r.status).toBe(303);
    expect(decodeURIComponent(r.headers.get("location")!)).toContain("zero stop");
    expect(p.factory().lines.map((l) => l.name)).toContain("web");
  });
});
