import { createHash, randomBytes } from "node:crypto";
import type { SecretStore } from "../keychain.js";

export const PANEL_KEY = "ZERO_PANEL_KEY";

/** The panel's key: created on first use and kept in the OS keychain, never in a file. */
export function panelKey(secrets: SecretStore): string {
  return secrets.get(PANEL_KEY) ?? rotatePanelKey(secrets);
}

/** A new key: every link and session made with the old one stops working. */
export function rotatePanelKey(secrets: SecretStore): string {
  const key = randomBytes(32).toString("base64url");
  secrets.set(PANEL_KEY, key);
  return key;
}

/** What the machines of a distributed factory prove to each other, never the panel's key: the person in charge loads the same one on each. */
export const FACTORY_KEY = "ZERO_FACTORY_KEY";
const MIN_FACTORY_KEY = 32;

/** The factory's key, from the secret store only; one too short to sign with counts as absent. */
export function factoryKey(secrets: SecretStore): string | undefined {
  const key = secrets.fromStore(FACTORY_KEY);
  return key && key.length >= MIN_FACTORY_KEY ? key : undefined;
}

/** The factory's key, created when there is none. An existing one stays: a new one would cut this machine off from the others. */
export function createFactoryKey(secrets: SecretStore): { key: string; created: boolean } {
  // A store that cannot be read right now looks empty: say so instead of writing over its key.
  secrets.check();
  const existing = factoryKey(secrets);
  if (existing) return { key: existing, created: false };
  const key = randomBytes(32).toString("base64url");
  secrets.set(FACTORY_KEY, key);
  return { key, created: true };
}

/** The key travels in the fragment, which browsers never send to the server (or to a tunnel in between). */
export const panelLink = (base: string, key: string) => `${base.replace(/\/$/, "")}/#k=${key}`;

/** The session cookie derives from the key: it survives daemon restarts and dies when the key rotates. */
export const sessionFor = (key: string) => createHash("sha256").update(`${key}:session`).digest("hex");
