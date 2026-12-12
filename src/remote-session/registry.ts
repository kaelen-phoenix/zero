import { claudeRemoteClient } from "../engines/claude-remote.js";
import type { RemoteClient } from "./client.js";

const SUPPORTED: Record<string, () => RemoteClient> = {
  "claude-code": claudeRemoteClient,
};

/** Clients known to exist but with no remote-session equivalent confirmed. */
const UNVERIFIED = ["codex", "opencode", "antigravity", "cursor"];

export const REMOTE_CLIENTS = Object.keys(SUPPORTED);

export function remoteClient(id: string): RemoteClient | undefined {
  return SUPPORTED[id]?.();
}

/** Why a client cannot be supervised, in the person's words. */
export function unsupportedMessage(id: string): string {
  const known = UNVERIFIED.includes(id) ? "no tiene un equivalente verificado" : "no es un cliente conocido";
  return `No hay adaptador de sesión remota para «${id}»: ${known}. Clientes con adaptador: ${REMOTE_CLIENTS.join(", ")}.`;
}
