import { randomBytes } from "node:crypto";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { factoryStatus, requestWork, type FactoryContext } from "../src/app.js";
import { coordPass, PROBE_KEY } from "../src/coord/pass.js";
import { decisionRef, memoryCoord } from "../src/coord/protocol.js";
import { formatConnection, formatStatus } from "../src/format.js";
import { askOwner } from "../src/line/finish.js";
import { machineIdentity } from "../src/machine.js";
import { createGuest, guestCookie } from "../src/panel/guests.js";
import { FACTORY_KEY, panelKey, sessionFor } from "../src/panel/key.js";
import { checkConnection, createLiveFactory } from "../src/panel/live.js";
import { createPeerClient, type PeerClient, type PeerDial, type PeerMachine } from "../src/panel/peer.js";
import { createPanelServer } from "../src/panel/server.js";
import { cleanup, gitRepo, testFactory } from "./helpers.js";

const servers: Server[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => (s.closeAllConnections(), s.close(r)))));
  cleanup();
});

const REPOSITORY = "me/zero-coord";
const KEY = randomBytes(32).toString("base64url");
const urlOf = (name: string) => `http://${name}.mi-red.ts.net:4848`;
type Coord = ReturnType<typeof memoryCoord>;

/** A machine with a line of its own, so only it can take what is asked there. */
function factory(name: string, o: { key?: string; panelUrl?: string | null; distributed?: false } = {}): FactoryContext {
  const { key = KEY, panelUrl = urlOf(name) } = o;
  const distributed = { repository: REPOSITORY, machine: name, ...(panelUrl && { panelUrl }) };
  const ctx = testFactory({ level: "L2", isolation: "worktree", ...(o.distributed !== false && { distributed }), lines: [{ name: `linea-${name}`, repo: gitRepo() }] });
  if (o.distributed !== false) ctx.store.setKv(PROBE_KEY, JSON.stringify({ repository: REPOSITORY, at: new Date().toISOString(), ok: true }));
  if (key) ctx.secrets.set(FACTORY_KEY, key);
  return ctx;
}

const me = (ctx: FactoryContext) => machineIdentity(ctx.store, ctx.config);
const listen = async (server: Server) => {
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return (server.address() as AddressInfo).port;
};
const passes = async (coord: Coord, ...ctxs: FactoryContext[]) => {
  for (const ctx of ctxs) await coordPass(ctx, coord, undefined, new Date());
};

/** Machine B's panel in a browser. `ports` says where each announced host listens here; without one, nothing does. */
async function panel(b: FactoryContext, ports: Record<string, number>) {
  const dialed: string[] = [];
  const clock = { skew: 0 };
  const dial: PeerDial = (url) => (dialed.push(url.hostname.split(".")[0]!), { host: "127.0.0.1", port: ports[url.hostname.split(".")[0]!] ?? 1 });
  const port = await listen(createPanelServer(b, { key: () => panelKey(b.secrets), now: () => Date.now() + clock.skew, dial }));
  const base = `http://127.0.0.1:${port}`;
  const owner = `zero_panel=${sessionFor(panelKey(b.secrets))}`;
  return {
    dialed,
    clock,
    get: async (path: string, headers: Record<string, string> = {}) => {
      const r = await fetch(base + path, { headers: { cookie: owner, ...headers } });
      return { status: r.status, html: await r.text() };
    },
    post: (path: string, body: Record<string, string>, cookie = owner) =>
      fetch(base + path, { method: "POST", headers: { cookie, origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString(), redirect: "manual" }),
  };
}

const serve = (ctx: FactoryContext) => listen(createPanelServer(ctx, { key: () => panelKey(ctx.secrets) }));

/** A and B know each other, both with their panel up. */
async function pair() {
  const coord = memoryCoord();
  const a = factory("pc-a");
  const b = factory("pc-b");
  await passes(coord, a, b);
  const ports: Record<string, number> = { "pc-a": await serve(a) };
  return { coord, a, b, ports, web: await panel(b, ports) };
}

describe("the whole factory live", () => {
  it("shows a change on another machine without a coordination pass, with its reason and cost, escaped", async () => {
    const { a, web } = await pair();
    const { job } = requestWork(a, { text: "Buscador <i>nuevo</i>" });
    const before = (await web.get("/")).html;
    expect(before).toContain(`href="/job/${job.id}"`);
    expect(before).toContain("en pc-a (en vivo)");
    a.store.updateJob(job.id, { costUsd: 1.5 });
    a.store.finishJob(job.id, "failed", { reason: "Falló <img src=x>" });
    // Within 5 seconds, what was told a moment ago is used again.
    expect((await web.get("/")).html).not.toContain("Falló");
    expect(web.dialed).toHaveLength(1);
    web.clock.skew = 5_000;
    for (const path of ["/", "/requests"]) {
      const { html } = await web.get(path);
      expect(html, path).toContain(`href="/job/${job.id}"`);
      expect(html, path).toContain("en pc-a (en vivo)");
      expect(html, path).toContain("fall");
      expect(html, path).not.toMatch(/<img src=x>|<i>nuevo/);
    }
    const { html } = await web.get("/");
    expect(html).toContain("Falló &lt;img src=x&gt;");
    expect(html).toContain("costo $1.50");
    expect(web.dialed).toHaveLength(2);
  });

  it("shows another machine's proposals and questions live, and takes what is decided on them before zero-coord knows of either", async () => {
    const { coord, a, b, web } = await pair();
    const { job } = requestWork(a, { text: "Con pregunta" });
    askOwner(a, a.store.getJob(job.id)!, { kind: "spec-ready", text: "¿Sigo?" });
    const proposal = a.store.createProposal({ line: "linea-pc-a", title: "Cubrir egress", why: "falla", change: "tests", estimatedUsd: 0.5, paths: [] });
    expect((await web.get("/proposals")).html).toContain("Cubrir egress");
    expect((await web.get("/")).html).toContain("¿Sigo?");
    const r = await web.post(`/job/${job.id}/answer`, { decision: "approve" });
    expect(decodeURIComponent(r.headers.get("location")!)).toContain(`Aprobado: el trabajo ${job.id} sigue.`);
    await web.post(`/proposals/${proposal.id}/reject`, {});
    // B's pass runs a minute later, before A published either: nothing there denies it.
    web.clock.skew = 60_000;
    await passes(coord, b);
    expect(coord.refs.has(decisionRef({ proposal: proposal.id }))).toBe(true);
    await passes(coord, a);
    expect(a.store.getJob(job.id)).toMatchObject({ status: "queued", approvals: { spec: true } });
    expect(a.store.getProposal(proposal.id)?.status).toBe("rejected");
  });

  it("gives the job's request, delivery, cost and trace as its machine has them now, escaped", async () => {
    const { a, web } = await pair();
    const { job } = requestWork(a, { text: "Pedido <b>largo</b>\nen dos renglones" });
    a.tracer.start("station build", { jobId: job.id }).end("error", { "zero.error": "<script>malo</script>" });
    a.store.updateJob(job.id, { costUsd: 2 });
    a.store.finishJob(job.id, "delivered", { delivery: { mode: "pull-request", branch: "zero/x", url: "https://github.com/me/demo/pull/7" } });
    const { status, html } = await web.get(`/job/${job.id}`);
    expect(status).toBe(200);
    expect(html).toContain("Pedido &lt;b&gt;largo&lt;/b&gt;\nen dos renglones");
    expect(html).toContain("Entrega: ");
    expect(html).toContain("costo $2.00");
    expect(html).toMatch(/<h2>Traza<\/h2><pre>[^<]*build/);
    expect(html).not.toMatch(/<b>largo|<script>malo/);
  });

  it("says why there is no trace: the job is not there any more, or its machine is not", async () => {
    const { coord, a, b, ports, web } = await pair();
    const { job } = requestWork(a, { text: "Se fue" });
    await passes(coord, a, b);
    await web.get("/");
    a.store.finishJob(job.id, "delivered", { reason: "x" });
    vi.spyOn(a.store, "getJob").mockReturnValue(undefined);
    const gone = (await web.get(`/job/${job.id}`)).html;
    expect(gone).toContain("Se fue");
    expect(gone).toContain("No se pudo traer la traza");
    expect(gone).toContain(`No existe el trabajo ${job.id}.`);
    vi.restoreAllMocks();
    // Cut between the state and the detail.
    ports["pc-a"] = 1;
    const cut = (await web.get(`/job/${job.id}`)).html;
    expect(cut).toContain("está sin conexión");
    expect(cut).toContain("Se fue");
    expect(cut).toContain("sin conexión, último resumen");
  });
});

describe("a machine that does not answer", () => {
  /** A's address answers with `answer`, and its last summary is in zero-coord; C is up. */
  async function three(answer: RequestListener) {
    const coord = memoryCoord();
    const [a, b, c] = [factory("pc-a"), factory("pc-b"), factory("pc-c")];
    const known = requestWork(a, { text: "Lo último de A" }).job;
    await passes(coord, a, c, b);
    const fresh = requestWork(c, { text: "Recién pedido en C" }).job;
    const ports: Record<string, number> = { "pc-a": await listen(createServer((req, res) => (req.resume(), answer(req, res)))), "pc-c": await serve(c) };
    return { a, b, c, known, fresh, ports, web: await panel(b, ports) };
  }

  it("does not hold up the others, shows what it last published and is asked again after 15 seconds", async () => {
    const { a, known, fresh, ports, web } = await three(() => undefined);
    const started = Date.now();
    const { html } = await web.get("/");
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(html).toContain(`href="/job/${fresh.id}"`);
    expect(html).toContain("en pc-c (en vivo)");
    expect(html).toContain(`href="/job/${known.id}"`);
    expect(html).toMatch(/<span class="bad"> · en pc-a \(sin conexión, último resumen [^)]+\)<\/span>/);
    expect(html).toMatch(/pc-a · viva · [^<]* · sin conexión, último resumen/);
    const asked = () => web.dialed.filter((h) => h === "pc-a").length;
    expect(asked()).toBe(1);

    ports["pc-a"] = await serve(a);
    web.clock.skew = 10_000;
    expect((await web.get("/")).html).toContain("en pc-a (sin conexión");
    expect(asked()).toBe(1);
    web.clock.skew = 15_000;
    expect((await web.get("/")).html).toContain("en pc-a (en vivo)");
    expect(asked()).toBe(2);
  });

  it("follows no redirection and believes no unsigned answer", async () => {
    const reached = vi.fn();
    const elsewhere = await listen(createServer((_req, res) => (reached(), res.end("{}"))));
    const lie = JSON.stringify({ ok: true, result: { id: "x", at: new Date().toISOString(), jobs: [], proposals: [] } });
    const answers: RequestListener[] = [(_req, res) => res.writeHead(307, { Location: `http://127.0.0.1:${elsewhere}/peer` }).end(), (_req, res) => res.end(lie)];
    for (const answer of answers) {
      const { known, web } = await three(answer);
      const { html } = await web.get("/");
      expect(html).toContain("en pc-a (sin conexión");
      expect(html).toContain("Lo último de A");
      expect((await web.get(`/job/${known.id}`)).html).toContain("está sin conexión");
      expect(web.dialed.filter((h) => h === "pc-a")).toHaveLength(1);
    }
    expect(reached).not.toHaveBeenCalled();
  });
});

describe("the state kept of each machine", () => {
  const at = new Date().toISOString();
  /** The hub alone, over a client that answers when told to. */
  async function hub() {
    const coord = memoryCoord();
    const [a, b, c] = [factory("pc-a"), factory("pc-b"), factory("pc-c")];
    await passes(coord, a, c, b);
    const clock = { now: 1_000_000 };
    const asked: string[] = [];
    const wait: { gate?: Promise<void> } = {};
    const client: PeerClient = {
      status: async (m: PeerMachine) => {
        asked.push(m.id === me(a).id ? "a" : "c");
        await wait.gate;
        return { ok: true, result: { id: m.id, at, jobs: [], proposals: [] } };
      },
      job: async () => ({ ok: false, kind: "unreachable" }),
      act: async () => ({ ok: false, kind: "unreachable" }),
    };
    return { a, b, clock, asked, wait, live: createLiveFactory(b, client, { key: () => KEY, now: () => clock.now }) };
  }

  it("asks once for pages opened together, and forgets what nobody renewed", async () => {
    const { a, clock, asked, wait, live } = await hub();
    let open = () => {};
    wait.gate = new Promise((r) => (open = r));
    const both = [live.refresh(), live.refresh()];
    open();
    await Promise.all(both);
    expect(asked.sort()).toEqual(["a", "c"]);
    expect(live.state(me(a).id)).toBe("live");
    clock.now += 60_000;
    expect(live.state(me(a).id)).toBeUndefined();
    expect(live.records()).toEqual([]);
  });

  it("never serves a state over 5 seconds old for having waited for another machine", async () => {
    const { a, clock, asked, live } = await hub();
    await live.refresh();
    // A failed at its job's detail, so it is asked again before C's state is 5 seconds old.
    await live.job(me(a).id, "abc12345");
    expect(live.state(me(a).id)).toBe("offline");
    asked.length = 0;
    clock.now += 12_000;
    await live.refresh();
    expect(asked).toEqual(["c"]);
    clock.now += 3_000;
    await live.refresh();
    expect(asked).toEqual(["c", "a", "c"]);
  });
});

describe("what is missing to connect", () => {
  it("asks nobody without the key, and says so", async () => {
    const coord = memoryCoord();
    const a = factory("pc-a");
    const b = factory("pc-b", { key: "k".repeat(31) });
    requestWork(a, { text: "De A" });
    await passes(coord, a, b);
    const web = await panel(b, {});
    const { html } = await web.get("/");
    expect(html).toContain("Falta la clave de la fábrica (ZERO_FACTORY_KEY)");
    expect(html).toContain("De A");
    expect(html).not.toMatch(/en vivo|sin conexión/);
    expect(web.dialed).toEqual([]);
  });

  it("keeps showing a machine without an address by its last summary, and sends the answer through zero-coord", async () => {
    const coord = memoryCoord();
    const a = factory("pc-a", { panelUrl: null });
    const b = factory("pc-b");
    const { job } = requestWork(a, { text: "De A" });
    askOwner(a, a.store.getJob(job.id)!, { kind: "spec-ready", text: "¿Sigo?" });
    await passes(coord, a, b);
    const web = await panel(b, {});
    const { html } = await web.get("/");
    expect(html).toContain("¿Sigo?");
    expect(html).toMatch(/pc-a · viva · [^<]* · sin dirección de panel/);
    expect(html).toContain("distributed.panelUrl");
    expect((await web.get(`/job/${job.id}`)).html).toContain("La traza está en la máquina pc-a.");
    await web.post(`/job/${job.id}/answer`, { decision: "approve" });
    await passes(coord, b, a);
    expect(a.store.getJob(job.id)?.status).toBe("queued");
    expect(web.dialed).toEqual([]);
  });

  it("changes nothing on a single machine", async () => {
    const alone = factory("pc-a", { distributed: false });
    const { job } = requestWork(alone, { text: "Solo" });
    const web = await panel(alone, {});
    for (const path of ["/", "/requests", "/proposals", `/job/${job.id}`]) expect((await web.get(path)).html, path).not.toMatch(/en vivo|sin conexión|ZERO_FACTORY_KEY|Máquinas/);
    expect(web.dialed).toEqual([]);
    expect(factoryStatus(alone)).not.toHaveProperty("panels");
    expect(formatStatus(factoryStatus(alone))).not.toContain("en vivo");
  });
});

describe("from outside, on one machine only", () => {
  it("shows another machine's data through the tunnel with nothing that points at it", async () => {
    const { a, web } = await pair();
    const { job } = requestWork(a, { text: "De A" });
    const tunnel = { "x-forwarded-proto": "https", "cf-visitor": `{"scheme":"https"}` };
    for (const path of ["/", `/job/${job.id}`]) {
      const { html } = await web.get(path, tunnel);
      expect(html).toContain("De A");
      expect(html).not.toMatch(/pc-a\.mi-red|ts\.net|:4848/);
      for (const [, target] of html.matchAll(/(?:action|href|src)="([^"]*)"/g)) expect(target).toMatch(/^\/(?!\/)/);
    }
  });

  it("gives a guest the same 404 and asks the other machine nothing", async () => {
    const { a, b, web } = await pair();
    const { job } = requestWork(a, { text: "De A" });
    const created = createGuest(b.store, { name: "Ana", grants: [] })!;
    const cookie = `zero_panel=${guestCookie(created.guest, created.key)}`;
    const page = await web.get(`/job/${job.id}`, { cookie });
    expect(page.status).toBe(404);
    expect(page.html).not.toContain("De A");
    expect((await web.post(`/job/${job.id}/answer`, { decision: "approve" }, cookie)).status).toBe(404);
    for (const path of ["/", "/requests", "/proposals"]) await web.get(path, { cookie });
    expect(web.dialed).toEqual([]);
  });
});

describe("zero panel fabrica", () => {
  it("tells how each machine answers, and never the key", async () => {
    const coord = memoryCoord();
    const other = randomBytes(32).toString("base64url");
    const [a, b, c, d, e] = [factory("pc-a"), factory("pc-b"), factory("pc-c", { key: other }), factory("pc-d", { panelUrl: null }), factory("pc-e")];
    await passes(coord, a, c, d, e, b);
    const ports: Record<string, number> = { "pc-a": await serve(a), "pc-c": await serve(c) };
    const client = createPeerClient(b, { dial: (url) => ({ host: "127.0.0.1", port: ports[url.hostname.split(".")[0]!] ?? 1 }) });
    const text = formatConnection(await checkConnection(b, client));
    expect(text).toContain(`Dirección de esta máquina: ${urlOf("pc-b")}`);
    expect(text).toContain("Clave de la fábrica: guardada");
    expect(text).toContain("- pc-a · conectada");
    expect(text).toMatch(/- pc-c · rechazó la firma: .*ZERO_FACTORY_KEY sea la misma .*relojes estén en hora/);
    expect(text).toContain("- pc-d · sin dirección");
    expect(text).toContain("- pc-e · sin respuesta");
    expect(text).not.toContain("pc-b ·");
    for (const secret of [KEY, other]) expect(text).not.toContain(secret);
  });

  it("says what this machine lacks", async () => {
    const text = formatConnection(await checkConnection(factory("pc-b", { key: "", panelUrl: null })));
    expect(text).toContain("sin configurar (distributed.panelUrl");
    expect(text).toContain("zero panel fabrica clave");
    expect(formatConnection(await checkConnection(factory("pc-b", { distributed: false })))).toContain("una sola máquina");
  });
});
