import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { LoadedPackage } from "../config.js";
import { log } from "../log.js";
import type { Store } from "../state/store.js";
import { sessionFor } from "./key.js";

/** One kv entry per guest; it holds a hash of the session, never the key or the cookie. */
export const GUEST_PREFIX = "panel-guest:";
export const guestKey = (id: string) => `${GUEST_PREFIX}${id}`;
const LOG_PREFIX = "panel-guest-log:";
export const guestLogKey = (id: string) => `${LOG_PREFIX}${id}`;
/** The newest entries a guest's log keeps. */
export const GUEST_LOG_MAX = 200;
const NAME_MAX = 60;
const PART_MAX = 60;

/** What a guest may reach: tabs and on-demand stations of one package, optionally one category of its tabs. */
export interface GuestScope {
  package: string;
  tabs: string[];
  stations: string[];
  part?: string;
}

export interface Guest extends GuestScope {
  id: string;
  name: string;
  createdAt: string;
  revokedAt?: string;
}

interface GuestRecord extends Guest {
  /** SHA-256 of the session cookie the guest's key gives. */
  session: string;
}

export interface GuestLogEntry {
  at: string;
  method: string;
  /** Without its query. */
  path: string;
  allowed: boolean;
  /** `<package>/<station>` of a run or an upload. */
  station?: string;
}

/** A guest as listed: with when it last did something. */
export type GuestView = Guest & { lastActivityAt?: string };

export type InviteResult = { ok: true; guest: Guest; key: string } | { ok: false; reason: string };

const hashSession = (session: string) => createHash("sha256").update(session).digest("hex");

const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function parseRecord(raw: string): GuestRecord | undefined {
  try {
    const r = JSON.parse(raw) as GuestRecord;
    return typeof r?.id === "string" && typeof r.session === "string" ? r : undefined;
  } catch {
    return undefined;
  }
}

const records = (store: Store): GuestRecord[] =>
  store
    .kvWithPrefix(GUEST_PREFIX)
    .map(([, raw]) => parseRecord(raw))
    .filter((r): r is GuestRecord => Boolean(r));

const visible = ({ session: _, ...guest }: GuestRecord): Guest => guest;

/** The scope `solo` asks for: `<package>` or `<package>/<name>,…`, against what the package offers to guests. */
export function resolveScope(packages: LoadedPackage[], solo: string, part?: string): { ok: true; scope: GuestScope } | { ok: false; reason: string } {
  const items = solo
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!items.length) return { ok: false, reason: "Indicá el alcance: --solo <paquete> o --solo <paquete>/<pestaña o estación>." };
  const names = new Set(items.map((i) => i.split("/")[0]!));
  if (names.size > 1) return { ok: false, reason: `Un acceso abarca un solo paquete, y pediste ${[...names].join(", ")}.` };
  const name = [...names][0]!;
  const pkg = packages.find((p) => p.name === name);
  if (!pkg) return { ok: false, reason: `No hay ningún paquete cargado que se llame "${name}": mirá la lista con \`zero package list\`.` };
  const offer = pkg.guests;
  if (!offer || (!offer.tabs.length && !offer.stations.length)) return { ok: false, reason: `El paquete "${name}" no ofrece nada a invitados (su manifiesto no declara guests).` };
  let tabs: string[] = [];
  let stations: string[] = [];
  if (items.some((i) => !i.includes("/"))) {
    if (items.length > 1) return { ok: false, reason: `Pedí el paquete "${name}" entero o una lista de ${name}/<nombre>, no las dos cosas.` };
    tabs = [...offer.tabs];
    stations = [...offer.stations];
  } else {
    for (const item of items) {
      const what = item.slice(name.length + 1);
      const tab = offer.tabs.includes(what);
      const station = offer.stations.includes(what);
      if (!tab && !station) return { ok: false, reason: `"${what}" no es una pestaña ni una estación que el paquete "${name}" ofrezca a invitados (ofrece: ${[...offer.tabs, ...offer.stations].join(", ")}).` };
      if (tab && !tabs.includes(what)) tabs.push(what);
      if (station && !stations.includes(what)) stations.push(what);
    }
  }
  const trimmed = part?.trim();
  if (part !== undefined) {
    if (!offer.parts) return { ok: false, reason: `El paquete "${name}" no permite limitar un acceso a una parte.` };
    if (!trimmed || trimmed.length > PART_MAX) return { ok: false, reason: `La parte tiene que tener entre 1 y ${PART_MAX} caracteres.` };
  }
  return { ok: true, scope: { package: name, tabs, stations, ...(trimmed && { part: trimmed }) } };
}

/** A new guest with a key of its own; the key is only in this result. */
export function createGuest(store: Store, packages: LoadedPackage[], opts: { name: string; solo: string; part?: string }, now = new Date()): InviteResult {
  const name = opts.name.trim();
  if (!name || name.length > NAME_MAX) return { ok: false, reason: `El nombre tiene que tener entre 1 y ${NAME_MAX} caracteres.` };
  const all = records(store);
  if (all.some((g) => !g.revokedAt && g.name === name)) return { ok: false, reason: `Ya hay un invitado activo que se llama "${name}": usá otro nombre o revocá ese.` };
  const scope = resolveScope(packages, opts.solo, opts.part);
  if (!scope.ok) return scope;
  let id: string;
  do id = randomBytes(4).toString("hex");
  while (all.some((g) => g.id === id));
  const key = randomBytes(32).toString("base64url");
  const record: GuestRecord = { id, name, ...scope.scope, createdAt: now.toISOString(), session: hashSession(sessionFor(key)) };
  store.setKv(guestKey(id), JSON.stringify(record));
  return { ok: true, guest: visible(record), key };
}

export function readGuest(store: Store, id: string): Guest | undefined {
  const raw = store.getKv(guestKey(id));
  const r = raw ? parseRecord(raw) : undefined;
  return r && visible(r);
}

/** Every guest, newest first, with its last activity; never its key. */
export function listGuests(store: Store): GuestView[] {
  const last = new Map(store.kvWithPrefix(LOG_PREFIX).map(([key, raw]) => [key.slice(LOG_PREFIX.length), parseLog(raw).at(-1)?.at]));
  return records(store)
    .map((r) => ({ ...visible(r), ...(last.get(r.id) && { lastActivityAt: last.get(r.id) }) }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Cuts a guest's access; false when there is no such guest or it was already revoked. */
export function revokeGuest(store: Store, id: string, now = new Date()): boolean {
  const raw = store.getKv(guestKey(id));
  const r = raw ? parseRecord(raw) : undefined;
  if (!r || r.revokedAt) return false;
  store.setKv(guestKey(id), JSON.stringify({ ...r, revokedAt: now.toISOString() }));
  return true;
}

/** The active guest whose session cookie this is; read from the store every time, so a revocation counts at once. */
export function guestForSession(store: Store, session: string | undefined): Guest | undefined {
  if (!session) return undefined;
  const hash = hashSession(session);
  const r = records(store).find((g) => !g.revokedAt && sameHash(g.session, hash));
  return r && visible(r);
}

/** The active guest this key belongs to. */
export const guestForKey = (store: Store, key: string): Guest | undefined => guestForSession(store, sessionFor(key));

function parseLog(raw: string | undefined): GuestLogEntry[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? (list as GuestLogEntry[]) : [];
  } catch {
    return [];
  }
}

/** What a guest did, oldest first. */
export const guestLog = (store: Store, id: string): GuestLogEntry[] => parseLog(store.getKv(guestLogKey(id)));

/** Appends to a guest's log, keeping the newest entries; a store failure is logged and never thrown. */
export function recordGuestActivity(store: Store, id: string, entry: Omit<GuestLogEntry, "at">, now = new Date()): void {
  try {
    const item: GuestLogEntry = { at: now.toISOString(), method: entry.method, path: entry.path.split("?")[0]!, allowed: entry.allowed, ...(entry.station && { station: entry.station }) };
    store.setKv(guestLogKey(id), JSON.stringify([...guestLog(store, id), item].slice(-GUEST_LOG_MAX)));
  } catch (err) {
    log.warn("no se pudo anotar lo que hizo un invitado del panel", { guest: id, error: err instanceof Error ? err.message : String(err) });
  }
}
