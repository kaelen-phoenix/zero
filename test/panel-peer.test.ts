import { randomBytes } from "node:crypto";
import { createServer, request, type RequestListener, type Server } from "node:http";
import { connect, createServer as createTcpServer, type AddressInfo, type Server as TcpServer } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestWork, type FactoryContext } from "../src/app.js";
import { coordPass, PROBE_KEY, readMachines } from "../src/coord/pass.js";
import { claimJob, memoryCoord } from "../src/coord/protocol.js";
import { endedOn } from "../src/line/finish.js";
import { machineIdentity } from "../src/machine.js";
import { createGuest, guestCookie } from "../src/panel/guests.js";
import { FACTORY_KEY, panelKey, sessionFor } from "../src/panel/key.js";
import { createPeerClient, PEER_WINDOW_MS, signRequest, signResponse, usedNonces, type PeerDial, type PeerEnvelope, type PeerMachine } from "../src/panel/peer.js";
import { createPanelServer } from "../src/panel/server.js";
import { cleanup, gitRepo, testFactory, validSpec } from "./helpers.js";

const servers: (Server | TcpServer)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => ("closeAllConnections" in s && s.closeAllConnections(), s.close(r)))));
  cleanup();
});

const REPOSITORY = "me/zero-coord";
const KEY = randomBytes(32).toString("base64url");
const OTHER_KEY = randomBytes(32).toString("base64url");
const TOKEN = `ghp_${"a1B2".repeat(10)}`;
const urlOf = (name: string) => `http://${name}.mi-red.ts.net:4848`;

const listen = async (server: Server | TcpServer) => {
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return (server.address() as AddressInfo).port;
};

function factory(name: string, key = KEY, over: Record<string, unknown> = {}): FactoryContext {
  const ctx = testFactory({ level: "L2", isolation: "worktree", distributed: { repository: REPOSITORY, machine: name, panelUrl: urlOf(name) }, lines: [{ name: "demo", repo: gitRepo() }], ...over });
  ctx.store.setKv(PROBE_KEY, JSON.stringify({ repository: REPOSITORY, at: new Date().toISOString(), ok: true }));
  if (key) ctx.secrets.set(FACTORY_KEY, key);
  return ctx;
}

const me = (ctx: FactoryContext) => machineIdentity(ctx.store, ctx.config);
const machine = (ctx: FactoryContext): PeerMachine => ({ id: me(ctx).id, panelUrl: ctx.config.distributed?.panelUrl });
const serve = (ctx: FactoryContext, now?: () => number) => listen(createPanelServer(ctx, { key: () => panelKey(ctx.secrets), now }));

/** Two machines that know each other; `dial` takes A's announced address to where its panel listens here. */
async function pair(keyB = KEY) {
  const coord = memoryCoord();
  const a = factory("pc-a");
  const b = factory("pc-b", keyB);
  for (const ctx of [a, b, a]) await coordPass(ctx, coord, undefined, new Date());
  const port = await serve(a);
  const dialed: string[] = [];
  const dial: PeerDial = (url) => (dialed.push(url.host), { host: "127.0.0.1", port });
  return { coord, a, b, port, dial, dialed, client: createPeerClient(b, { dial }), target: readMachines(b.store)!.find((m) => m.id === me(a).id)! };
}

interface Raw {
  body?: string;
  host?: string;
  key?: string;
  sent?: string;
  headers?: Record<string, string>;
  method?: string;
}

const envelope = (to: FactoryContext, over: Partial<PeerEnvelope> = {}): PeerEnvelope => ({ from: "otra", to: me(to).id, at: new Date().toISOString(), nonce: randomBytes(16).toString("base64url"), ...over });

/** A request written by hand: `body` is what was signed and `sent`, what goes out. */
function raw(port: number, e: PeerEnvelope | undefined, o: Raw = {}): Promise<{ status: number; body: string; signature: unknown }> {
  const body = o.body ?? `{"op":"status"}`;
  const signed: Record<string, string> = e ? { "x-zero-from": e.from, "x-zero-to": e.to, "x-zero-at": e.at, "x-zero-nonce": e.nonce, "x-zero-signature": signRequest(o.key ?? KEY, e, body) } : {};
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/peer", method: o.method ?? "POST", agent: false, headers: { Host: o.host ?? "pc-a.mi-red.ts.net:4848", ...signed, ...o.headers } }, (res) => {
      let text = "";
      res.setEncoding("utf8").on("data", (c: string) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode!, body: text, signature: res.headers["x-zero-signature"] }));
    });
    req.on("error", reject);
    req.end(o.sent ?? body);
  });
}

describe("the connection between panels", () => {
  it("gives the status as it is now, without another coordination pass", async () => {
    const { a, client, target, dialed } = await pair();
    const { job } = requestWork(a, { text: "Agregar un buscador" });
    a.store.updateJob(job.id, { costUsd: 1.234 });
    a.store.finishJob(job.id, "failed", { reason: `Falló en ${a.config.lines[0]!.repo} con ${TOKEN}` });
    const r = await client.status(target);
    if (!r.ok) throw new Error(r.kind);
    expect(r.result.id).toBe(me(a).id);
    expect(r.result.jobs).toMatchObject([{ id: job.id, status: "failed", costUsd: 1.23, reason: expect.stringContaining("Falló en") }]);
    expect(JSON.stringify(r.result)).not.toContain(TOKEN);
    expect(dialed).toEqual(["pc-a.mi-red.ts.net:4848"]);
  });

  it("gives a job with its request, delivery, cost and trace, clean of secrets and local paths", async () => {
    const { a, client, target } = await pair();
    const repo = a.config.lines[0]!.repo;
    const { job } = requestWork(a, { text: `Arreglar ${join(repo, "src", "x.ts")}\ncon ${TOKEN}` });
    a.store.updateJob(job.id, { spec: validSpec(), title: "Buscador", costUsd: 2 });
    a.tracer.start("station build", { jobId: job.id }).end("error", { "zero.error": `no pude abrir ${join(repo, "a.txt")} ${TOKEN}` });
    a.store.finishJob(job.id, "delivered", { delivery: { mode: "pull-request", branch: "zero/x", url: "https://github.com/me/demo/pull/7" } });
    const r = await client.job(target, job.id);
    if (!r.ok) throw new Error(r.kind);
    expect(r.result.job).toMatchObject({ id: job.id, title: "Buscador", status: "delivered", costUsd: 2, pullRequest: "https://github.com/me/demo/pull/7" });
    expect(r.result.request).toMatch(/^Arreglar .+\ncon /);
    expect(r.result.delivery).toContain("https://github.com/me/demo/pull/7");
    expect(r.result.trace).toContain("build");
    const all = JSON.stringify(r.result);
    for (const hidden of [TOKEN, repo, JSON.stringify(repo).slice(1, -1), a.home.root]) expect(all).not.toContain(hidden);
  });

  it("bounds what a job tells", async () => {
    const { a, client, target } = await pair();
    const { job } = requestWork(a, { text: "x".repeat(150_000) });
    const r = await client.job(target, job.id);
    expect(r.ok && r.result.request.length).toBe(100_000);
  });

  it("refuses a job another machine has, one that ended elsewhere and one that does not exist", async () => {
    const { coord, a, b, client, target } = await pair();
    const { job } = requestWork(a, { text: "Pasa a otra" });
    expect((await client.job(target, job.id)).ok).toBe(true);
    // Published by A and imported by B, which then takes it.
    for (const ctx of [a, b]) await coordPass(ctx, coord, undefined, new Date());
    expect((await claimJob(coord, job.id, me(b), new Date())).claimed).toBe(true);
    b.store.updateJob(job.id, { status: "running" });
    for (const ctx of [b, a]) await coordPass(ctx, coord, undefined, new Date());
    expect(await client.job(target, job.id)).toEqual({ ok: false, kind: "refused", reason: expect.stringContaining("ya no está en esta máquina") });
    const ended = requestWork(a, { text: "Terminado allá" }).job;
    a.store.finishJob(ended.id, "delivered", { reason: endedOn("pc-c") });
    expect(await client.job(target, ended.id)).toMatchObject({ kind: "refused", reason: expect.stringContaining("ya no está en esta máquina") });
    expect(await client.job(target, "deadbeef")).toEqual({ ok: false, kind: "refused", reason: "No existe el trabajo deadbeef." });
  });
});

describe("who may ask", () => {
  it("rejects without data a wrong signature, a changed body, another machine's request and an old or future one", async () => {
    const { a, port } = await pair();
    requestWork(a, { text: "Reservado" });
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    const nothing = { status: 401, body: "", signature: undefined };
    expect(await raw(port, envelope(a), { key: OTHER_KEY })).toEqual(nothing);
    expect(await raw(port, envelope(a), { sent: `{"op":"status" }` })).toEqual(nothing);
    expect(await raw(port, envelope(a, { to: "otra-maquina" }))).toEqual(nothing);
    expect(await raw(port, envelope(a, { at: at(-6 * 60_000) }))).toEqual(nothing);
    expect(await raw(port, envelope(a, { at: at(6 * 60_000) }))).toEqual(nothing);
    expect(await raw(port, envelope(a, { nonce: "corto" }))).toEqual(nothing);
    expect(await raw(port, envelope(a), { headers: { "x-zero-from": "tercera" } })).toEqual(nothing);
    expect(await raw(port, undefined)).toEqual(nothing);
    // The same one, well made, is answered.
    expect((await raw(port, envelope(a, { at: at(-4 * 60_000) }))).status).toBe(200);
  });

  it("answers a request once, and an operation that does not only read not even after a restart", async () => {
    const { a, port } = await pair();
    const read = envelope(a);
    expect((await raw(port, read)).status).toBe(200);
    expect((await raw(port, read)).status).toBe(401);
    // An operation this version does not know counts as one that changes things.
    const e = envelope(a);
    const body = `{"op":"futura"}`;
    const first = await raw(port, e, { body });
    expect(JSON.parse(first.body)).toEqual({ ok: false, reason: expect.stringContaining("no conoce esa operación") });
    expect(first.signature).toBe(signResponse(KEY, signRequest(KEY, e, body), first.body));
    expect((await raw(await serve(a), e, { body })).status).toBe(401);
  });

  it("forgets a used number only once its request is too old", () => {
    const { store } = testFactory({ lines: [] });
    const now = Date.now();
    const e: PeerEnvelope = { from: "b", to: "a", at: new Date(now).toISOString(), nonce: "n".repeat(22) };
    const kept = () => store.kvWithPrefix("peer-nonce:").length;
    for (const durable of [false, true]) {
      const nonces = usedNonces(store);
      expect(nonces.use(e, durable, now)).toBe(true);
      expect(nonces.use(e, durable, now + PEER_WINDOW_MS)).toBe(false);
      expect(nonces.use({ ...e, from: "c" }, durable, now)).toBe(true);
    }
    expect(kept()).toBe(2);
    expect(usedNonces(store).use({ ...e, at: new Date(now + PEER_WINDOW_MS + 1).toISOString(), nonce: "m".repeat(22) }, true, now + PEER_WINDOW_MS + 1)).toBe(true);
    expect(kept()).toBe(1);
  });

  it("does not exist at any other address, such as the tunnel's", async () => {
    const { a, port } = await pair();
    for (const host of ["algo.trycloudflare.com", "127.0.0.1:4848", "pc-a.mi-red.ts.net", "pc-a.mi-red.ts.net:4849", "x@pc-a.mi-red.ts.net:4848"]) {
      expect(await raw(port, envelope(a), { host }), host).toEqual({ status: 404, body: "", signature: undefined });
    }
    expect((await raw(port, envelope(a), { host: "PC-A.mi-red.ts.net:4848" })).status).toBe(200);
    expect((await raw(port, undefined, { method: "GET", sent: "" })).status).toBe(404);
  });

  it("does not exist without a key of 32 characters or without panelUrl", async () => {
    const short = "k".repeat(31);
    const without: [string, FactoryContext][] = [["", factory("pc-a", "")], [short, factory("pc-a", short)], [KEY, factory("pc-a", KEY, { distributed: { repository: REPOSITORY } })], [KEY, factory("pc-a", KEY, { distributed: undefined })]];
    for (const [key, ctx] of without) expect((await raw(await serve(ctx), envelope(ctx), { key })).status).toBe(404);
  });

  it("takes no session for a signature", async () => {
    const { a, port } = await pair();
    requestWork(a, { text: "Reservado" });
    const created = createGuest(a.store, { name: "Ana", grants: [] })!;
    for (const session of [sessionFor(panelKey(a.secrets)), guestCookie(created.guest, created.key)]) {
      expect(await raw(port, undefined, { headers: { Cookie: `zero_panel=${session}`, "Sec-Fetch-Site": "same-origin" } })).toEqual({ status: 401, body: "", signature: undefined });
    }
  });

  it("reads no more than a small body", async () => {
    const { a, port } = await pair();
    const body = JSON.stringify({ op: "status", x: "x".repeat(70_000) });
    expect((await raw(port, envelope(a), { body })).status).toBe(413);
  });
});

describe("whom to believe", () => {
  /** Something else listening where A announced its panel. */
  async function impostor(answer: RequestListener) {
    const b = factory("pc-b");
    const server = createServer((req, res) => (req.resume(), answer(req, res)));
    const port = await listen(server);
    return createPeerClient(b, { dial: () => ({ host: "127.0.0.1", port }) }).status({ id: "maquina-a", panelUrl: urlOf("pc-a") });
  }
  const status = JSON.stringify({ ok: true, result: { id: "maquina-a", at: new Date().toISOString(), jobs: [], proposals: [] } });
  /** Signs `body` for the request received, as a machine with the key would. */
  const signed = (body: string): RequestListener => (req, res) => res.writeHead(200, { "x-zero-signature": signResponse(KEY, String(req.headers["x-zero-signature"]), body) }).end(body);

  it("takes only an answer signed for this request", async () => {
    expect(await impostor(signed(status))).toMatchObject({ ok: true, result: { id: "maquina-a" } });
    expect(await impostor((_req, res) => res.end(status))).toEqual({ ok: false, kind: "untrusted" });
    // The request's own signature sent back, another key, and an answer to some other request.
    expect(await impostor((req, res) => res.writeHead(200, { "x-zero-signature": String(req.headers["x-zero-signature"]) }).end(status))).toEqual({ ok: false, kind: "untrusted" });
    expect(await impostor((req, res) => res.writeHead(200, { "x-zero-signature": signResponse(OTHER_KEY, String(req.headers["x-zero-signature"]), status) }).end(status))).toEqual({ ok: false, kind: "untrusted" });
    expect(await impostor((_req, res) => res.writeHead(200, { "x-zero-signature": signResponse(KEY, "f".repeat(64), status) }).end(status))).toEqual({ ok: false, kind: "untrusted" });
  });

  it("drops a signed answer that does not read as asked", async () => {
    const wrong = [status.replace("maquina-a", "maquina-c"), status.replace(`"jobs":[]`, `"jobs":[{"id":"x"}]`), "[]", "no es json", `{"ok":true}`];
    for (const body of wrong) expect(await impostor(signed(body)), body).toEqual({ ok: false, kind: "unreachable" });
  });

  it("does not follow a redirection", async () => {
    const reached = vi.fn();
    const elsewhere = await listen(createServer((_req, res) => (reached(), res.end(status))));
    expect(await impostor((_req, res) => res.writeHead(307, { Location: `http://127.0.0.1:${elsewhere}/peer` }).end())).toEqual({ ok: false, kind: "unreachable" });
    expect(reached).not.toHaveBeenCalled();
  });

  it("cuts an answer that is too large", async () => {
    expect(await impostor((_req, res) => res.end(Buffer.alloc(9 * 1024 * 1024, "x")))).toEqual({ ok: false, kind: "unreachable" });
  });

  it("gives up after 3 seconds, also on an answer that never ends", async () => {
    // Monotonic: the wall clock can be stepped back during the wait and make a full timeout look short.
    const started = performance.now();
    const results = await Promise.all([impostor(() => undefined), impostor((_req, res) => void res.write("{"))]);
    expect(results).toEqual([1, 2].map(() => ({ ok: false, kind: "unreachable" })));
    expect(performance.now() - started).toBeGreaterThanOrEqual(2_900);
    expect(performance.now() - started).toBeLessThan(4_900);
  });

  it("sends nothing without a key, or to an address that is not private", async () => {
    const dial = vi.fn<PeerDial>(() => ({ host: "127.0.0.1", port: 1 }));
    const a = { id: "maquina-a", panelUrl: urlOf("pc-a") };
    expect(await createPeerClient(factory("pc-b", "k".repeat(31)), { dial }).status(a)).toEqual({ ok: false, kind: "no-key" });
    const client = createPeerClient(factory("pc-b"), { dial });
    for (const panelUrl of [undefined, "http://169.254.169.254", "https://example.com"]) expect(await client.status({ ...a, panelUrl })).toEqual({ ok: false, kind: "no-address" });
    expect(dial).not.toHaveBeenCalled();
    expect(await client.status(a)).toEqual({ ok: false, kind: "unreachable" });
  });
});

describe("the keys", () => {
  it("are in no request, answer, coordination record or log, also with a wrong key", async () => {
    const written: string[] = [];
    for (const out of ["log", "error", "warn"] as const) vi.spyOn(console, out).mockImplementation((...args) => void written.push(args.map(String).join(" ")));
    for (const keyB of [KEY, OTHER_KEY]) {
      const { coord, a, b, port, target } = await pair(keyB);
      const { job } = requestWork(a, { text: "Agregar un buscador" });
      // Between the two panels, a wire that keeps every byte of both directions.
      const wire: Buffer[] = [];
      const tap = await listen(
        createTcpServer((from) => {
          const to = connect(port, "127.0.0.1");
          for (const [x, y] of [[from, to], [to, from]] as const) x.on("data", (d: Buffer) => wire.push(d)).on("error", () => y.destroy()).pipe(y);
        }),
      );
      const client = createPeerClient(b, { dial: () => ({ host: "127.0.0.1", port: tap }) });
      const answers = [await client.status(target), await client.job(target, job.id)];
      expect(answers.map((r) => (r.ok ? "ok" : r.kind))).toEqual(keyB === KEY ? ["ok", "ok"] : ["rejected", "rejected"]);
      await coordPass(a, coord, undefined, new Date());
      const seen = [Buffer.concat(wire).toString("latin1"), ...[...coord.refs.values()].map((r) => r.data), ...written].join("\n");
      expect(seen).toContain("POST /peer");
      for (const secret of [KEY, OTHER_KEY, ...[a, b].flatMap((c) => [panelKey(c.secrets), sessionFor(panelKey(c.secrets))]), "zero_panel"]) expect(seen).not.toContain(secret);
    }
  });
});
