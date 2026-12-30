import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { request as httpsRequest } from "node:https";
import { actHere, jobElsewhere, trace, type FactoryContext, type JobAction, type MergeApiFactory } from "../app.js";
import { COORD_ID, MAX_DECISION_NOTE, MAX_QUEUED_REQUEST, MAX_STATUS_REASON, MAX_STATUS_TEXT, readStatusRecord, statusJob, statusRef, TEXT_CONTROL, type MachineRecord, type StatusJob, type StatusRecord } from "../coord/protocol.js";
import { ownStatus, toldJob, toldText } from "../coord/status.js";
import { describeDelivery, endedElsewhere } from "../line/finish.js";
import { machineIdentity } from "../machine.js";
import { isPrivateUrl } from "../private-url.js";
import type { Job, Store } from "../state/store.js";
import { factoryKey } from "./key.js";

/**
 * The direct connection between the panels of a distributed factory: `POST /peer`
 * at the private address each machine announces. The factory's key signs every
 * request and every answer and never travels; an answer is bound to its request.
 */
export const PEER_PATH = "/peer";

/** How far apart the clocks of two machines may be, and so how long a request could be replayed. */
export const PEER_WINDOW_MS = 5 * 60_000;
export const PEER_READ_MS = 3_000;
export const PEER_ACTION_MS = 30_000;
const MAX_REQUEST_BYTES = 64 * 1024;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_TRACE = 200_000;
/** What an action did, or why not: a message at the top of the panel, which shows no more. */
const MAX_ACTION_TEXT = 500;

const HEADER = { from: "x-zero-from", to: "x-zero-to", at: "x-zero-at", nonce: "x-zero-nonce", signature: "x-zero-signature" } as const;
const NONCE = /^[A-Za-z0-9_-]{22,64}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const SIGNATURE = /^[0-9a-f]{64}$/;

/** What only reads: its numbers are kept in memory, while those of anything else outlive a restart. */
const READS = new Set(["status", "job"]);

/** Who asks whom, when, and the number that makes the request unique. */
export interface PeerEnvelope {
  from: string;
  to: string;
  at: string;
  nonce: string;
}

// A label per direction, so a request never passes for an answer. No field before the body can hold a line break.
const hmac = (key: string, fields: string[], body: Buffer | string) => createHmac("sha256", key).update(`${fields.join("\n")}\n`).update(body).digest("hex");
export const signRequest = (key: string, e: PeerEnvelope, body: Buffer | string): string => hmac(key, ["zero-peer-request-v1", e.from, e.to, e.at, e.nonce], body);
/** Over the request's own signature, which covers everything asked. */
export const signResponse = (key: string, request: string, body: Buffer | string): string => hmac(key, ["zero-peer-response-v1", request], body);

const sameSignature = (given: unknown, expected: string): given is string => typeof given === "string" && SIGNATURE.test(given) && timingSafeEqual(Buffer.from(given), Buffer.from(expected));

const NONCE_PREFIX = "peer-nonce:";

/** The numbers already used, forgotten once their request is too old to be accepted anyway. */
export function usedNonces(store: Store) {
  const memory = new Map<string, number>();
  return {
    /** True the first time only. `durable` ones survive this process and are seen by any other. */
    use(e: PeerEnvelope, durable: boolean, now: number): boolean {
      const id = `${e.from}:${e.nonce}`;
      const until = Date.parse(e.at) + PEER_WINDOW_MS;
      if (!durable) {
        for (const [old, end] of memory) if (end < now) memory.delete(old);
        if (memory.has(id)) return false;
        memory.set(id, until);
        return true;
      }
      return store.transaction(() => {
        for (const [key, end] of store.kvWithPrefix(NONCE_PREFIX)) if (Number(end) < now) store.deleteKv(key);
        if (store.getKv(NONCE_PREFIX + id) !== undefined) return false;
        store.setKv(NONCE_PREFIX + id, String(until));
        return true;
      });
    },
  };
}

/** A job as the machine that has it shows it on its own page, clean of secrets and local paths. */
export interface PeerJob {
  job: StatusJob;
  request: string;
  delivery?: string;
  trace: string;
}

/** An operation the machine understood and will not do; its message goes back signed. */
class Refusal extends Error {}

/** The job asked for, only while this machine's copy is the one that counts. */
function heldHere(ctx: FactoryContext, id: unknown): Job {
  if (typeof id !== "string" || !COORD_ID.test(id)) throw new Refusal("El pedido no dice qué trabajo.");
  const job = ctx.store.getJob(id);
  if (jobElsewhere(ctx, id) || (job && endedElsewhere(job))) throw new Refusal(`El trabajo ${id} ya no está en esta máquina: lo tiene otra de la fábrica.`);
  if (!job) throw new Refusal(`No existe el trabajo ${id}.`);
  return job;
}

function peerJob(ctx: FactoryContext, asked: unknown): PeerJob {
  const job = heldHere(ctx, asked);
  const { id } = job;
  const told = toldJob(ctx, job);
  if (!told) throw new Refusal(`El trabajo ${id} no se puede contar a otra máquina.`);
  const text = (value: string, max: number) => toldText(ctx, job.line, value, max);
  return {
    job: told,
    request: text(job.request, MAX_QUEUED_REQUEST),
    ...(job.delivery && { delivery: text(describeDelivery(job.delivery), MAX_STATUS_REASON) }),
    trace: text(trace(ctx, id), MAX_TRACE),
  };
}

/** What is asked of a job, with only the known fields; undefined when it does not read. An answer always says to which question. */
function readAction(v: Record<string, unknown>): JobAction | undefined {
  const { action, decision, note, askedAt, reason } = v;
  if (action === "retry" || action === "stop") return { action };
  if (action === "discard") return reason === undefined || isTold(reason, MAX_STATUS_REASON) ? { action, reason } : undefined;
  if (action !== "answer" || (decision !== "approve" && decision !== "reject") || typeof askedAt !== "string") return undefined;
  return note === undefined || isTold(note, MAX_DECISION_NOTE) ? { action, decision, note, askedAt } : undefined;
}

/** Does to a job of this machine what its own panel would, with the same refusals. */
async function peerAct(ctx: FactoryContext, asked: Record<string, unknown>, merges?: MergeApiFactory): Promise<string> {
  const { id, line } = heldHere(ctx, asked.id);
  const action = readAction(asked);
  if (!action) throw new Refusal("El pedido no dice qué hacer con el trabajo.");
  try {
    return toldText(ctx, line, await actHere(ctx, id, action, { merges }), MAX_ACTION_TEXT);
  } catch (err) {
    throw new Refusal(toldText(ctx, line, err instanceof Error ? err.message : String(err), MAX_ACTION_TEXT));
  }
}

async function perform(ctx: FactoryContext, self: string, asked: Record<string, unknown>, now: number, merges?: MergeApiFactory): Promise<unknown> {
  if (asked.op === "status") return ownStatus(ctx, self, new Date(now));
  if (asked.op === "job") return peerJob(ctx, asked.id);
  if (asked.op === "act") return peerAct(ctx, asked, merges);
  throw new Refusal("Esta máquina no conoce esa operación: actualizá zero.");
}

/** The whole body, or undefined when it goes over `max`; the rest is then left unread. */
async function readBody(req: IncomingMessage, max: number): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > max) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Whether the request was addressed to `panelUrl`, whatever the case or an explicit default port. */
function addressedTo(req: IncomingMessage, panelUrl: string): boolean {
  const own = new URL(panelUrl);
  const asked = `${own.protocol}//${req.headers.host ?? ""}`;
  return isPrivateUrl(asked) && new URL(asked).host === own.host;
}

/** Answers `/peer`. It never looks at a session: only the signature counts, and without one nothing is told. */
export function createPeerHandler(ctx: FactoryContext, opts: { key: () => string | undefined; now: () => number; merges?: MergeApiFactory }) {
  const nonces = usedNonces(ctx.store);
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const end = (status: number, body = "", extra: Record<string, string> = {}) => {
      res.writeHead(status, { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra });
      res.end(body);
    };
    const panelUrl = ctx.config.distributed?.panelUrl;
    // The address goes first, so a request that came through the tunnel does not even reach the secret store.
    if (req.method !== "POST" || !panelUrl || !addressedTo(req, panelUrl)) return end(404);
    const key = opts.key();
    if (!key) return end(404);

    const header = (name: string) => String(req.headers[name] ?? "");
    const e: PeerEnvelope = { from: header(HEADER.from), to: header(HEADER.to), at: header(HEADER.at), nonce: header(HEADER.nonce) };
    const self = machineIdentity(ctx.store, ctx.config).id;
    const fresh = () => Math.abs(opts.now() - Date.parse(e.at)) <= PEER_WINDOW_MS;
    if (!COORD_ID.test(e.from) || e.to !== self || !NONCE.test(e.nonce) || !ISO_TIME.test(e.at) || !fresh()) return end(401);
    const body = await readBody(req, MAX_REQUEST_BYTES);
    if (!body) return end(413, "", { Connection: "close" });
    const signature = signRequest(key, e, body);
    // Again after the body: one sent slowly could outlive the memory of its own number.
    if (!sameSignature(req.headers[HEADER.signature], signature) || !fresh()) return end(401);

    const asked = parseObject(body);
    const now = opts.now();
    if (!nonces.use(e, !READS.has(String(asked?.op)), now)) return end(401);
    let answer: { ok: true; result: unknown } | { ok: false; reason: string };
    try {
      answer = { ok: true, result: await perform(ctx, self, asked ?? {}, now, opts.merges) };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      answer = { ok: false, reason: toldText(ctx, "", message, MAX_STATUS_REASON) || "Algo falló en esa máquina." };
    }
    const text = JSON.stringify(answer);
    return end(200, text, { "Content-Type": "application/json; charset=utf-8", [HEADER.signature]: signResponse(key, signature, text) });
  };
}

function parseObject(body: Buffer): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(body.toString("utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Why there is no answer. `unavailable`: this machine has no key, or the other announces no address, so nothing was
 * sent. `unreachable`: no usable answer in time. `rejected`: it did not accept the signature. `untrusted`: whoever
 * answered did not prove to be that machine. `refused`: it is that machine, and `reason` says why it did not do it.
 */
export type PeerResult<T> =
  | { ok: true; result: T }
  | { ok: false; kind: "no-key" | "no-address" | "unreachable" | "rejected" | "untrusted" }
  | { ok: false; kind: "refused"; reason: string };

/** Where to open the connection of an announced address; tests point it at a local port. */
export type PeerDial = (url: URL) => { host: string; port: number };

const dialDirect: PeerDial = (url) => ({ host: url.hostname.replace(/^\[|\]$/g, ""), port: Number(url.port) || (url.protocol === "https:" ? 443 : 80) });

/** One POST within `timeoutMs` in all, its answer up to `MAX_RESPONSE_BYTES`. Redirects are never followed: Node's own client does not. */
function post(url: URL, dial: PeerDial, headers: Record<string, string>, body: string, timeoutMs: number): Promise<{ status: number; signature: unknown; body: Buffer }> {
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const { host, port } = dial(url);
    const req = send({ host, port, path: PEER_PATH, method: "POST", agent: false, signal: AbortSignal.timeout(timeoutMs), ...(url.protocol === "https:" && { servername: url.hostname }), headers: { ...headers, Host: url.host, "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)) } }, (res) => {
      readBody(res, MAX_RESPONSE_BYTES).then((read) => {
        if (read) return resolve({ status: res.statusCode ?? 0, signature: res.headers[HEADER.signature], body: read });
        req.destroy();
        reject(new Error("respuesta demasiado grande"));
      }, reject);
    });
    req.on("error", reject);
    req.end(body);
  });
}

const isTold = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max && v.search(TEXT_CONTROL) < 0;

/** The detail of the job asked for, with only the known fields; undefined when anything is off. */
function readPeerJob(value: unknown, id: string): PeerJob | undefined {
  const v = value as Partial<PeerJob> | null;
  const job = statusJob(v?.job);
  if (!v || job?.id !== id || !isTold(v.request, MAX_QUEUED_REQUEST) || !isTold(v.trace, MAX_TRACE) || (v.delivery !== undefined && !isTold(v.delivery, MAX_STATUS_TEXT))) return undefined;
  return { job, request: v.request, ...(v.delivery !== undefined && { delivery: v.delivery }), trace: v.trace };
}

export type PeerMachine = Pick<MachineRecord, "id" | "panelUrl">;

export interface PeerClient {
  /** Where the machine's jobs and proposals stand now. */
  status(machine: PeerMachine): Promise<PeerResult<StatusRecord>>;
  /** A job it has, with its trace. */
  job(machine: PeerMachine, id: string): Promise<PeerResult<PeerJob>>;
  /** Does something to a job it has; gives what it says of it. Without an answer, it may have been done. */
  act(machine: PeerMachine, id: string, action: JobAction): Promise<PeerResult<string>>;
}

/** Asks the other machines' panels. It never throws: whatever goes wrong is a `PeerResult`. */
export function createPeerClient(ctx: Pick<FactoryContext, "store" | "config" | "secrets">, opts: { key?: () => string | undefined; now?: () => number; dial?: PeerDial } = {}): PeerClient {
  const now = opts.now ?? Date.now;
  async function ask<T>(machine: PeerMachine, asked: { op: string; id?: string } & Partial<JobAction>, read: (value: unknown) => T | undefined): Promise<PeerResult<T>> {
    if (!isPrivateUrl(machine.panelUrl)) return { ok: false, kind: "no-address" };
    const key = (opts.key ?? (() => factoryKey(ctx.secrets)))();
    if (!key) return { ok: false, kind: "no-key" };
    const e: PeerEnvelope = { from: machineIdentity(ctx.store, ctx.config).id, to: machine.id, at: new Date(now()).toISOString(), nonce: randomBytes(16).toString("base64url") };
    const body = JSON.stringify(asked);
    const signature = signRequest(key, e, body);
    let got: Awaited<ReturnType<typeof post>>;
    try {
      const headers = { [HEADER.from]: e.from, [HEADER.to]: e.to, [HEADER.at]: e.at, [HEADER.nonce]: e.nonce, [HEADER.signature]: signature };
      got = await post(new URL(machine.panelUrl), opts.dial ?? dialDirect, headers, body, READS.has(asked.op) ? PEER_READ_MS : PEER_ACTION_MS);
    } catch {
      return { ok: false, kind: "unreachable" };
    }
    if (got.status === 401) return { ok: false, kind: "rejected" };
    if (got.status !== 200) return { ok: false, kind: "unreachable" };
    if (!sameSignature(got.signature, signResponse(key, signature, got.body))) return { ok: false, kind: "untrusted" };
    const answer = parseObject(got.body);
    if (answer?.ok === false && isTold(answer.reason, MAX_STATUS_REASON)) return { ok: false, kind: "refused", reason: answer.reason };
    const result = answer?.ok === true ? read(answer.result) : undefined;
    // Signed, but not what this version understands.
    return result === undefined ? { ok: false, kind: "unreachable" } : { ok: true, result };
  }
  return {
    status: (machine) => ask(machine, { op: "status" }, (v) => readStatusRecord({ name: statusRef(machine.id), sha: "", data: JSON.stringify(v ?? null) })),
    job: (machine, id) => ask(machine, { op: "job", id }, (v) => readPeerJob(v, id)),
    act: (machine, id, action) => ask(machine, { ...action, op: "act", id }, (v) => (isTold(v, MAX_STATUS_REASON) ? v : undefined)),
  };
}
