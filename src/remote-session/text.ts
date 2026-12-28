import { resetTime } from "../budget.js";
import type { RemoteSessionConfig } from "../config.js";
import type { RemoteSessionState } from "./supervisor.js";

/** The lid and sleep warnings: only where a closed lid puts the machine to sleep. */
export function lidWarning(platform: NodeJS.Platform = process.platform, keepingAwake = false): string | undefined {
  if (keepingAwake) return platform === "darwin" || platform === "win32" ? "AVISO: con la tapa cerrada en Mac o Windows la sesión remota se cae; dejala abierta." : undefined;
  return platform === "darwin" || platform === "win32" ? "AVISO: con la tapa cerrada en Mac o Windows la sesión remota se cae, y si la máquina se duerme también; dejala abierta y despierta." : undefined;
}

/** What the person reads about the remote session; `stuck` marks the one that needs them. */
export interface RemoteView {
  lines: string[];
  stuck?: { reason: string; action: string };
}

/** The remote session as shown by `zero status`, the briefing and the panel; undefined when the feature is off. */
export function remoteView(config: RemoteSessionConfig | undefined, state: RemoteSessionState | undefined, platform: NodeJS.Platform = process.platform, now = new Date(), keepingAwake = false): RemoteView | undefined {
  if (!config?.enabled) return undefined;
  const s = state;
  const warn = lidWarning(platform, keepingAwake);
  const head = "Sesión remota";
  const lines: string[] = [];
  let stuck: RemoteView["stuck"];
  if (!s || s.status === "stopped") lines.push(`${head}: encendiéndose (${config.client})`);
  else if (s.status === "running") {
    lines.push(
      [
        `${head}: activa${s.adopted ? " (la abriste vos; zero la vigila)" : ""}`,
        s.startedAt && `desde ${resetTime(s.startedAt, now)}`,
        s.lastCheckAt && `última verificación ${resetTime(s.lastCheckAt, now)}`,
        s.machine && `máquina ${s.machine}`,
        s.connect && `conectate: ${s.connect}`,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  } else if (s.status === "elsewhere") lines.push(`${head}: corre en la máquina ${s.machine ?? "(otra)"}`);
  else if (s.status === "stuck") {
    stuck = { reason: s.reason ?? "no pudo arrancar", action: s.action ?? "revisá el cliente y corré `zero remoto on`" };
    lines.push(`${head}: TRABADA${s.machine ? ` en ${s.machine}` : ""} · ${stuck.reason} · qué hacer: ${stuck.action}`);
  } else if (s.status === "unsupported") lines.push(`${head}: ${s.reason ?? "sin adaptador"}`);
  else lines.push([`${head}: caída${s.machine ? ` en ${s.machine}` : ""}`, s.reason, s.nextAttemptAt && `próximo intento ${resetTime(s.nextAttemptAt, now)}`].filter(Boolean).join(" · "));
  if (warn && s?.status !== "elsewhere") lines.push(warn);
  return { lines, ...(stuck && { stuck }) };
}
