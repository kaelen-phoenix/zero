import { randomBytes } from "node:crypto";
import { createServer, request, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestWork, type FactoryContext } from "../src/app.js";
import { outbox } from "../src/coord/outbox.js";
import { coordPass, PROBE_KEY } from "../src/coord/pass.js";
import { claimJob, decisionRef, memoryCoord } from "../src/coord/protocol.js";
import type { MergeApi } from "../src/line/automerge.js";
import { askOwner, endedOn } from "../src/line/finish.js";
import { machineIdentity } from "../src/machine.js";
import { FACTORY_KEY, panelKey, sessionFor } from "../src/panel/key.js";
import { createPanelServer } from "../src/panel/server.js";
import type { Job } from "../src/state/store.js";
import { cleanup, gitRepo, testFactory, validSpec } from "./helpers.js";

const servers: Server[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => (s.closeAllConnections(), s.close(r)))));
  cleanup();
});

const REPOSITORY = "me/zero-coord";
const KEY = randomBytes(32).toString("base64url");
const OTHER_KEY = randomBytes(32).toString("base64url");

function factory(name: string, over: Record<string, unknown> = {}, key = KEY): FactoryContext {
  const ctx = testFactory({ level: "L2", isolation: "worktree", distributed: { repository: REPOSITORY, machine: name, panelUrl: `http://${name}.mi-red.ts.net:4848` }, lines: [{ name: `linea-${name}`, repo: gitRepo() }], ...over });
  ctx.store.setKv(PROBE_KEY, JSON.stringify({ repository: REPOSITORY, at: new Date().toISOString(), ok: true }));
  ctx.secrets.set(FACTORY_KEY, key);
  return ctx;
}

const me = (ctx: FactoryContext) => machineIdentity(ctx.store, ctx.config);
const listen = async (server: Server) => {
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return (server.address() as AddressInfo).port;
};

interface Sent {
  headers: IncomingHttpHeaders;
  body: string;
  answer?: string;
}

/** Sends the request as it was to a panel that listens on `port`. */
const forward = (port: number, { headers, body }: Sent) =>
  new Promise<{ status: number; headers: IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/peer", method: "POST", agent: false, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8").on("data", (c: string) => (text += c)).on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: text }));
    });
    req.on("error", reject).end(body);
  });

const serve = (ctx: FactoryContext, merges?: () => MergeApi) => listen(createPanelServer(ctx, { key: () => panelKey(ctx.secrets), merges }));

/** A and B know each other. B's panel reaches A's through a wire that can lose what A answers to an action, or everything. */
async function pair(o: { merges?: () => MergeApi; key?: string } = {}) {
  const coord = memoryCoord();
  const a = factory("pc-a", {}, o.key);
  const b = factory("pc-b");
  const pass = async (...ctxs: FactoryContext[]) => {
    for (const ctx of ctxs) await coordPass(ctx, coord, undefined, new Date());
  };
  await pass(a, b);
  const port = await serve(a, o.merges);
  const wire: { mode: "up" | "down" | "loses-answers"; acts: Sent[]; seen: string[] } = { mode: "up", acts: [], seen: [] };
  const tap = await listen(
    createServer((req, res) => {
      let body = "";
      req.setEncoding("utf8").on("data", (c: string) => (body += c)).on("end", () => {
        if (wire.mode === "down") return void res.destroy();
        const sent: Sent = { headers: req.headers, body };
        const acts = body.includes(`"op":"act"`);
        if (acts) wire.acts.push(sent);
        void forward(port, sent).then((r) => {
          wire.seen.push(JSON.stringify([req.headers, body, r.headers, r.body]));
          if (acts && wire.mode === "loses-answers") return void res.destroy();
          res.writeHead(r.status, r.headers).end(r.body);
        });
      });
    }),
  );
  const clock = { skew: 0 };
  const base = `http://127.0.0.1:${await listen(createPanelServer(b, { key: () => panelKey(b.secrets), now: () => Date.now() + clock.skew, dial: () => ({ host: "127.0.0.1", port: tap }) }))}`;
  const cookie = `zero_panel=${sessionFor(panelKey(b.secrets))}`;
  const post = async (path: string, body: Record<string, string> = {}) => {
    const r = await fetch(base + path, { method: "POST", headers: { cookie, origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString(), redirect: "manual" });
    const to = new URL(r.headers.get("location") ?? "/", base);
    return { status: r.status, path: to.pathname, msg: to.searchParams.get("msg") ?? "", html: await r.text() };
  };
  const get = async (path: string) => (await fetch(base + path, { headers: { cookie } })).text();
  const jobOn = (ctx: FactoryContext, over: Partial<Job> = {}) => ctx.store.updateJob(requestWork(ctx, { text: "Un buscador" }).job.id, { spec: validSpec(), ...over });
  const failed = (ctx: FactoryContext) => ctx.store.finishJob(jobOn(ctx).id, "failed", { reason: "se rompió" });
  const asking = (ctx: FactoryContext) => askOwner(ctx, jobOn(ctx), { kind: "spec-ready", text: "¿Sigo?" });
  return { coord, a, b, port, wire, clock, pass, post, get, jobOn, failed, asking };
}
const statusOf = (ctx: FactoryContext, id: string) => ctx.store.getJob(id)?.status;

describe("acting on a job of a machine that is connected", () => {
  it("answers its question there at once, with nothing left in zero-coord", async () => {
    const { coord, a, b, wire, post, get, asking } = await pair();
    const [yes, no] = [await asking(a), await asking(a)];
    const html = await get(`/job/${yes.id}`);
    expect(html).toContain(`name="askedAt" value="${yes.question!.askedAt}"`);
    expect(await post(`/job/${yes.id}/answer`, { decision: "approve", askedAt: yes.question!.askedAt })).toMatchObject({ status: 303, path: `/job/${yes.id}`, msg: `Aprobado: el trabajo ${yes.id} sigue.` });
    expect(a.store.getJob(yes.id)).toMatchObject({ status: "queued", approvals: { spec: true } });
    // Without the question's time, the one just told counts; the note arrives.
    expect(await post(`/requests/${no.id}/answer`, { decision: "reject", note: "todavía no" })).toMatchObject({ path: "/requests", msg: `Rechazado: el trabajo ${no.id} se detuvo.` });
    expect(a.store.getJob(no.id)).toMatchObject({ status: "stopped", reason: expect.stringContaining("todavía no") });
    expect(wire.acts).toHaveLength(2);
    expect(outbox(b.store)).toEqual([]);
    expect([...coord.refs.keys()].filter((r) => r.startsWith("decisions/"))).toEqual([]);
    expect(await get("/")).not.toContain("¿Sigo?");
  });

  it("retries, discards and stops there, and makes no copy here", async () => {
    const did: string[] = [];
    const merges = () => ({ pullRequest: async () => ({ open: true, merged: false, mergeable: true, headSha: "abc", base: "main" }), checks: async () => [], merge: async () => undefined, deleteBranch: async () => undefined, comment: async () => undefined, close: async (n: number) => void did.push(`close #${n}`) }) as MergeApi;
    const { a, b, post, get, jobOn, failed, asking } = await pair({ merges });
    const broken = failed(a);
    const waits = await asking(a);
    const runs = jobOn(a, { status: "running", station: "build" });
    const delivered = a.store.finishJob(jobOn(a).id, "delivered", { delivery: { mode: "pull-request", branch: "zero/x", url: "https://github.com/me/demo/pull/7" } });

    expect(await get(`/job/${broken.id}`)).toMatch(new RegExp(`action="/job/${broken.id}/retry"><button class="primary">Reintentar`));
    expect((await post(`/job/${broken.id}/retry`)).msg).toContain("volvió a la cola");
    expect(statusOf(a, broken.id)).toBe("queued");
    expect(await get(`/job/${broken.id}`)).toContain("en cola");

    expect((await post(`/job/${waits.id}/discard`, { motivo: "ya no hace falta" })).msg).toContain(`Descarté el trabajo ${waits.id}`);
    expect(a.store.getJob(waits.id)).toMatchObject({ status: "stopped", reason: "Lo descartaste vos: ya no hace falta" });
    // With the machine's own access to GitHub.
    expect(await get(`/job/${delivered.id}`)).toContain(`action="/job/${delivered.id}/discard"`);
    expect((await post(`/job/${delivered.id}/discard`)).msg).toContain("pull/7: cerrado");
    expect(did).toEqual(["close #7"]);

    const asked = await post(`/requests/${runs.id}/stop`);
    expect(asked.status).toBe(200);
    expect(asked.html).toContain("¿Frenar «Un buscador»?");
    expect(a.store.getJob(runs.id)?.stopRequested).toBe(false);
    expect((await post(`/requests/${runs.id}/stop`, { confirm: "1" })).msg).toBe(`Deteniendo el trabajo ${runs.id}.`);
    expect(a.store.getJob(runs.id)).toMatchObject({ status: "running", stopRequested: true });
    expect(b.store.listJobs({ limit: -1 })).toEqual([]);
  });

  it("changes nothing and tells why when that machine refuses", async () => {
    const { a, wire, post, jobOn, asking } = await pair();
    const runs = jobOn(a, { status: "running" });
    expect((await post(`/job/${runs.id}/discard`)).msg).toMatch(/La máquina pc-a no lo hizo: .*está en marcha: detenelo primero/);
    expect(a.store.getJob(runs.id)).toMatchObject({ status: "running", stopRequested: false });
    const waits = await asking(a);
    const later = a.store.updateJob(waits.id, { question: { ...waits.question!, text: "¿Otra cosa?", askedAt: new Date(Date.parse(waits.question!.askedAt) + 1).toISOString() } });
    expect((await post(`/job/${waits.id}/answer`, { decision: "approve", askedAt: waits.question!.askedAt })).msg).toMatch(/La máquina pc-a no lo hizo: .*ya no es la misma/);
    expect(a.store.getJob(waits.id)).toEqual(later);
    const ended = a.store.finishJob(jobOn(a).id, "delivered", { reason: "listo" });
    expect((await post(`/job/${ended.id}/retry`)).msg).toContain("solo se reintenta un trabajo fallido");
    expect(statusOf(a, ended.id)).toBe("delivered");
    expect(wire.acts).toHaveLength(3);
  });

  it("does nothing on a machine that no longer has the job", async () => {
    const { a, b, coord, pass, post, get, jobOn } = await pair();
    const job = jobOn(a);
    const ended = a.store.finishJob(jobOn(a).id, "failed", { reason: "x" });
    await get("/");
    // Another machine took one, and finished the other, after B was told.
    await pass(a);
    expect((await claimJob(coord, job.id, { ...me(b), id: "maquina-c", name: "pc-c" }, new Date())).claimed).toBe(true);
    await pass(a);
    a.store.finishJob(ended.id, "failed", { reason: endedOn("pc-c") });
    for (const [id, action] of [[ended.id, "retry"], [job.id, "stop"], [job.id, "discard"]] as const) {
      const before = a.store.getJob(id);
      expect((await post(`/job/${id}/${action}`)).msg, action).toContain("ya no está en esta máquina");
      expect(a.store.getJob(id)).toEqual(before);
    }
  });

  it("takes an action once, even sent again as it was to a new server", async () => {
    const { a, port, wire, post, jobOn } = await pair();
    const runs = jobOn(a, { status: "running" });
    await post(`/job/${runs.id}/stop`);
    a.store.updateJob(runs.id, { stopRequested: false });
    for (const to of [port, await serve(a)]) expect(await forward(to, wire.acts[0]!)).toMatchObject({ status: 401, body: "" });
    expect(a.store.getJob(runs.id)?.stopRequested).toBe(false);
  });

  it("carries no key or session, also when the keys differ, and then does nothing", async () => {
    const written: string[] = [];
    for (const out of ["log", "error", "warn"] as const) vi.spyOn(console, out).mockImplementation((...args) => void written.push(args.map(String).join(" ")));
    for (const key of [KEY, OTHER_KEY]) {
      const { a, b, coord, wire, pass, post, jobOn } = await pair({ key });
      const runs = jobOn(a, { status: "running" });
      await pass(a, b);
      const { msg } = await post(`/job/${runs.id}/stop`);
      expect(a.store.getJob(runs.id)?.stopRequested).toBe(key === KEY);
      expect(msg).toContain(key === KEY ? "Deteniendo" : "sin conexión");
      const seen = [...wire.seen, ...[...coord.refs.values()].map((r) => r.data), ...written].join("\n");
      expect(seen).toContain("x-zero-signature");
      for (const secret of [KEY, OTHER_KEY, ...[a, b].flatMap((c) => [panelKey(c.secrets), sessionFor(panelKey(c.secrets))]), "zero_panel"]) expect(seen).not.toContain(secret);
    }
  });
});

describe("acting while the machine is not connected", () => {
  it("queues one answer, which that machine applies when it is back", async () => {
    const { coord, a, b, wire, pass, post, get, asking } = await pair();
    const job = await asking(a);
    await pass(a, b);
    wire.mode = "down";
    const { askedAt } = job.question!;
    expect((await post(`/job/${job.id}/answer`, { decision: "approve", askedAt })).msg).toContain("La máquina pc-a está sin conexión: se entrega cuando vuelva");
    expect((await post(`/job/${job.id}/answer`, { decision: "reject", askedAt })).msg).toContain("ya lo decidiste");
    expect(await get(`/job/${job.id}`)).not.toContain(`/job/${job.id}/answer`);
    expect(statusOf(a, job.id)).toBe("waiting");
    await pass(b, b);
    expect([...coord.refs.keys()].filter((r) => r.startsWith("decisions/"))).toEqual([decisionRef({ job: job.id, askedAt })]);
    await pass(a);
    expect(a.store.getJob(job.id)).toMatchObject({ status: "queued", approvals: { spec: true } });
  });

  it("queues the answer to a question seen just before the cut, which zero-coord does not know", async () => {
    const { a, b, wire, clock, pass, post, get, jobOn } = await pair();
    const job = jobOn(a, { status: "running" });
    await pass(a, b);
    const { askedAt } = (await askOwner(a, a.store.getJob(job.id)!, { kind: "spec-ready", text: "¿Sigo?" })).question!;
    expect(await get(`/job/${job.id}`)).toContain("¿Sigo?");
    wire.mode = "down";
    clock.skew = 5_000;
    // An older question is over for sure; this one may still wait.
    expect((await post(`/job/${job.id}/answer`, { decision: "approve", askedAt: "2020-01-01T00:00:00.000Z" })).msg).toContain("ya no es la misma");
    expect((await post(`/job/${job.id}/answer`, { decision: "approve", askedAt: "cualquiera" })).msg).toContain("abrí el trabajo de nuevo");
    expect(outbox(b.store)).toEqual([]);
    expect((await post(`/job/${job.id}/answer`, { decision: "approve", askedAt })).msg).toContain("se entrega cuando vuelva");
    await pass(b, a);
    expect(statusOf(a, job.id)).toBe("queued");
  });

  it("offers the rest disabled with the reason, and does and keeps nothing when the form is sent anyway", async () => {
    const { a, b, wire, pass, post, get, jobOn, failed } = await pair();
    const [runs, broken] = [jobOn(a, { status: "running" }), failed(a)];
    await pass(a, b);
    wire.mode = "down";
    const html = await get(`/job/${broken.id}`);
    expect(html).toContain("La máquina pc-a está sin conexión: reintentar, descartar y detener");
    expect(html).toContain(`<button class="danger" disabled>Reintentar`);
    expect(html).toContain(`<button class="danger" disabled>Descartar`);
    expect(await get(`/job/${runs.id}`)).toContain(`<button class="danger" disabled>Detener`);
    expect(await get("/requests")).toContain(`<button class="danger" disabled>Frenar`);
    const before = [a.store.getJob(runs.id), a.store.getJob(broken.id)];
    for (const path of [`/job/${runs.id}/stop`, `/requests/${runs.id}/stop`, `/job/${broken.id}/retry`, `/job/${broken.id}/discard`]) {
      expect(await post(path, { confirm: "1" }), path).toMatchObject({ status: 303, msg: expect.stringContaining("está sin conexión") });
    }
    expect((await post(`/requests/${runs.id}/stop`)).msg).toContain("está sin conexión");
    expect(outbox(b.store)).toEqual([]);
    wire.mode = "up";
    await pass(b, a);
    expect([a.store.getJob(runs.id), a.store.getJob(broken.id)]).toEqual(before);
    expect(wire.acts).toEqual([]);
  });

  it("keeps an answer whose result was lost, and it is not applied twice", async () => {
    const { a, b, wire, pass, post, asking } = await pair();
    const job = await asking(a);
    wire.mode = "loses-answers";
    expect((await post(`/job/${job.id}/answer`, { decision: "approve", askedAt: job.question!.askedAt })).msg).toMatch(/pc-a no confirmó tu respuesta\. Anotado: .*se entrega cuando vuelva/);
    const applied = a.store.updateJob(job.id, { status: "running" });
    expect(applied.approvals.spec).toBe(true);
    expect(outbox(b.store)).toHaveLength(1);
    await pass(b, a, b);
    expect(a.store.getJob(job.id)).toEqual(applied);
    expect(outbox(b.store)).toMatchObject([{ state: "attended" }]);
    expect(wire.acts).toHaveLength(1);
  });

  it("does not know whether another action whose result was lost was applied, and does not send it again", async () => {
    const { a, b, wire, clock, pass, post, get, jobOn, failed, asking } = await pair();
    const [broken, waits, runs] = [failed(a), await asking(a), jobOn(a, { status: "running" })];
    await pass(a, b);
    wire.mode = "loses-answers";
    for (const [i, path] of [`/job/${broken.id}/retry`, `/job/${waits.id}/discard`, `/job/${runs.id}/stop`].entries()) {
      // Past the wait after each cut.
      clock.skew = i * 20_000;
      expect((await post(path)).msg, path).toContain("no se sabe si se aplicó");
      expect(wire.acts).toHaveLength(i + 1);
    }
    expect([statusOf(a, broken.id), statusOf(a, waits.id), a.store.getJob(runs.id)?.stopRequested]).toEqual(["queued", "stopped", true]);
    wire.mode = "up";
    clock.skew += 20_000;
    await get("/");
    await pass(b, a);
    expect(wire.acts).toHaveLength(3);
    expect(outbox(b.store)).toEqual([]);
  });
});

describe("a job of this machine", () => {
  it("is retried from its page, or tells why it cannot be", async () => {
    const { b, wire, post, get, failed, jobOn } = await pair();
    const broken = failed(b);
    b.store.updateJob(broken.id, { checkpoint: "spec" });
    expect(await get(`/job/${broken.id}`)).toContain(`action="/job/${broken.id}/retry"><button class="primary">Reintentar`);
    expect((await post(`/job/${broken.id}/retry`)).msg).toContain("volvió a la cola desde su checkpoint (spec)");
    expect(b.store.getJob(broken.id)).toMatchObject({ status: "queued", checkpoint: "spec" });
    const delivered = b.store.finishJob(jobOn(b).id, "delivered", { delivery: { mode: "pull-request", branch: "zero/x", url: "https://github.com/me/demo/pull/7" } });
    expect(await get(`/job/${delivered.id}`)).not.toContain("/retry");
    expect((await post(`/job/${delivered.id}/retry`)).msg).toContain("solo se reintenta un trabajo fallido");
    expect(b.store.getJob(delivered.id)).toEqual(delivered);
    expect(wire.acts).toEqual([]);
  });

  it("takes no answer to a question that changed since its page was shown", async () => {
    const { b, post, get, asking } = await pair();
    const job = await asking(b);
    expect(await get(`/job/${job.id}`)).toContain(`value="${job.question!.askedAt}"`);
    expect((await post(`/job/${job.id}/answer`, { decision: "approve", askedAt: "2020-01-01T00:00:00.000Z" })).msg).toContain("ya no es la misma");
    expect(statusOf(b, job.id)).toBe("waiting");
  });
});
