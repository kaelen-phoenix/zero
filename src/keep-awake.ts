import { spawn, spawnSync } from "node:child_process";
import { inContainer as defaultInContainer } from "./home.js";
import { log } from "./log.js";

export type KeepAwakeMode = "working" | "always" | "off";

export interface HelperCommand {
  command: string;
  args: string[];
}

export interface CommandOptions {
  platform: NodeJS.Platform;
  /** The pid of zero's process: the helper waits for it, so it ends with zero. */
  pid: number;
  /** macOS only: on AC power the lid-open machine also stays awake with `-s`. */
  onAC?: boolean;
  /** Linux only: also inhibit the lid switch. */
  lid?: boolean;
}

const WHY = "trabajos en curso";

/** Windows: holds ES_CONTINUOUS | ES_SYSTEM_REQUIRED on the thread that waits for zero's pid. No powercfg, no admin. */
const windowsScript = (pid: number) =>
  [
    "Add-Type -Namespace Zero -Name Power -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint flags);'",
    // ES_CONTINUOUS (0x80000000) | ES_SYSTEM_REQUIRED (0x1)
    "[Zero.Power]::SetThreadExecutionState([uint32]2147483649) | Out-Null",
    `Wait-Process -Id ${pid} -ErrorAction SilentlyContinue`,
  ].join("; ");

/** The helper to start for a platform, or undefined when the platform has none. Pure; never uses sudo or admin rights. */
export function helperCommand(o: CommandOptions): HelperCommand | undefined {
  switch (o.platform) {
    case "darwin":
      return { command: "caffeinate", args: ["-i", ...(o.onAC ? ["-s"] : []), "-w", String(o.pid)] };
    case "win32":
      return { command: "powershell", args: ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", windowsScript(o.pid)] };
    case "linux":
      return {
        command: "systemd-inhibit",
        args: [
          `--what=${o.lid ? "idle:sleep:handle-lid-switch" : "idle:sleep"}`,
          "--who=zero",
          `--why=${WHY}`,
          "--mode=block",
          "sh",
          "-c",
          `while kill -0 ${o.pid} 2>/dev/null; do sleep 5; done`,
        ],
      };
    default:
      return undefined;
  }
}

export interface Helper {
  pid?: number;
  kill(): void;
  /** The helper ended, with its error when it could not even start. */
  onExit(cb: (err?: NodeJS.ErrnoException) => void): void;
}

export type Spawner = (command: string, args: string[]) => Helper;

export const nodeSpawner: Spawner = (command, args) => {
  const child = spawn(command, args, { stdio: "ignore", windowsHide: true });
  let done: ((err?: NodeJS.ErrnoException) => void) | undefined;
  let result: { err?: NodeJS.ErrnoException } | undefined;
  const finish = (err?: NodeJS.ErrnoException) => {
    if (result) return;
    result = { err };
    done?.(err);
  };
  child.on("error", (err) => finish(err));
  child.on("exit", () => finish());
  child.unref();
  return {
    pid: child.pid,
    kill: () => {
      try {
        child.kill();
      } catch {
        // already gone
      }
    },
    onExit: (cb) => {
      done = cb;
      if (result) cb(result.err);
    },
  };
};

/** Whether a Mac runs on AC power; undefined when it cannot tell. */
export function macOnAC(): boolean | undefined {
  const r = spawnSync("pmset", ["-g", "batt"], { encoding: "utf8", windowsHide: true });
  if (r.error || r.status !== 0) return undefined;
  return /AC Power/.test(r.stdout);
}

export interface KeepAwakeDeps {
  platform?: NodeJS.Platform;
  pid?: number;
  spawner?: Spawner;
  inContainer?: () => boolean;
  onAC?: () => boolean | undefined;
  now?: () => number;
  /** First wait before respawning a helper that died; doubles up to `maxBackoffMs`. */
  backoffMs?: number;
  maxBackoffMs?: number;
}

export interface KeepAwakeInput {
  mode: KeepAwakeMode;
  lid?: boolean;
  /** Jobs running plus package stations in flight. */
  jobs: number;
  stations?: number;
  /** The remote chat session is active on this machine. */
  remote?: boolean;
}

export interface KeepAwakeState {
  held: boolean;
  /** Work that justifies the hold (jobs running). */
  jobs: number;
  /** The hold is also (or only) for the remote session. */
  remote?: boolean;
  /** Why nothing can be held (tool missing, container...), once. */
  unavailable?: string;
}

/** Holds the machine awake through a helper tied to zero's pid; every failure becomes a reason, never an error. */
export class KeepAwake {
  private helper?: Helper;
  private current?: { id: number };
  private unavailable?: string;
  private retryAt = 0;
  private backoff: number;
  private jobs = 0;
  private remote = false;
  private spawnedKey = "";
  private seq = 0;
  private readonly d: Required<Omit<KeepAwakeDeps, "spawner" | "onAC">> & Pick<KeepAwakeDeps, "spawner" | "onAC">;

  constructor(deps: KeepAwakeDeps = {}) {
    this.d = {
      platform: deps.platform ?? process.platform,
      pid: deps.pid ?? process.pid,
      inContainer: deps.inContainer ?? (() => defaultInContainer()),
      now: deps.now ?? Date.now,
      backoffMs: deps.backoffMs ?? 30_000,
      maxBackoffMs: deps.maxBackoffMs ?? 10 * 60_000,
      spawner: deps.spawner,
      onAC: deps.onAC,
    };
    this.backoff = this.d.backoffMs;
  }

  /** Called on each daemon loop with the mode and the work in flight. */
  sync(input: KeepAwakeInput): KeepAwakeState {
    this.jobs = input.jobs;
    this.remote = input.remote === true;
    const work = input.jobs + (input.stations ?? 0) + (this.remote ? 1 : 0);
    const wanted = input.mode === "always" || (input.mode === "working" && work > 0);
    if (!wanted) {
      this.release();
      if (input.mode === "off") this.unavailable = undefined;
      return this.state();
    }
    if (this.unavailable) return this.state();
    const key = `${input.lid ? "lid" : ""}`;
    if (this.helper && key !== this.spawnedKey) this.release();
    if (!this.helper && this.d.now() >= this.retryAt) this.start(input.lid === true, key);
    return this.state();
  }

  state(): KeepAwakeState {
    return { held: this.helper !== undefined, jobs: this.jobs, ...(this.remote ? { remote: true } : {}), ...(this.unavailable ? { unavailable: this.unavailable } : {}) };
  }

  /** Kills the helper; the machine is free to sleep again. */
  release(): void {
    const helper = this.helper;
    this.helper = undefined;
    this.current = undefined;
    helper?.kill();
  }

  private start(lid: boolean, key: string): void {
    if (this.d.inContainer()) {
      this.unavailable = "dentro del contenedor no aplica: mantener despierta la máquina es responsabilidad del anfitrión";
      return;
    }
    const cmd = helperCommand({
      platform: this.d.platform,
      pid: this.d.pid,
      lid,
      onAC: this.d.platform === "darwin" ? (this.d.onAC ?? macOnAC)() : undefined,
    });
    if (!cmd) {
      this.unavailable = `no sé mantener despierta la máquina en ${this.d.platform}`;
      return;
    }
    const id = ++this.seq;
    try {
      const helper = (this.d.spawner ?? nodeSpawner)(cmd.command, cmd.args);
      this.helper = helper;
      this.current = { id };
      this.spawnedKey = key;
      helper.onExit((err) => this.exited(id, cmd.command, err));
    } catch (err) {
      this.helper = undefined;
      this.failed(cmd.command, err as NodeJS.ErrnoException);
    }
  }

  private exited(id: number, command: string, err?: NodeJS.ErrnoException): void {
    if (this.current?.id !== id) return; // released on purpose
    this.helper = undefined;
    this.current = undefined;
    this.failed(command, err);
  }

  private failed(command: string, err?: NodeJS.ErrnoException): void {
    if (err?.code === "ENOENT") {
      this.unavailable = `no se encontró ${command}: la máquina puede dormirse`;
      return;
    }
    log.warn("keep-awake: the helper ended", { command, error: err?.message });
    this.retryAt = this.d.now() + this.backoff;
    this.backoff = Math.min(this.backoff * 2, this.d.maxBackoffMs);
  }
}

/** Where the daemon leaves what the hold is doing for `zero status` and the panel. */
export const KEEP_AWAKE_KEY = "keepAwake";

/** What the status shows about keeping the machine awake. */
export interface KeepAwakeView {
  mode: KeepAwakeMode;
  held: boolean;
  jobs: number;
  /** The remote session is one reason for the hold. */
  remote?: boolean;
  /** Why nothing can be held; told once. */
  unavailable?: string;
  /** Whether this machine's lid closing sleeps it whatever zero does (macOS and Windows). */
  lidSleeps: boolean;
  distributed: boolean;
  /** `keepAwakeLid`: also inhibits closing the lid (Linux). */
  lid?: boolean;
}

export function readKeepAwake(
  store: { getKv(key: string): string | undefined },
  o: { mode: KeepAwakeMode; distributed: boolean; lid?: boolean; platform?: NodeJS.Platform },
): KeepAwakeView {
  let saved: Partial<KeepAwakeState> = {};
  try {
    saved = JSON.parse(store.getKv(KEEP_AWAKE_KEY) ?? "{}") as Partial<KeepAwakeState>;
  } catch {
    // unreadable: shown as not held
  }
  const platform = o.platform ?? process.platform;
  return {
    mode: o.mode,
    held: o.mode !== "off" && saved.held === true,
    jobs: typeof saved.jobs === "number" ? saved.jobs : 0,
    ...(o.mode === "working" && saved.remote === true && { remote: true }),
    ...(o.mode !== "off" && typeof saved.unavailable === "string" && { unavailable: saved.unavailable }),
    lidSleeps: platform === "darwin" || platform === "win32",
    distributed: o.distributed,
    lid: o.lid === true,
  };
}

/** The Spanish lines of `zero status` and the panel. */
export function keepAwakeLines(k: KeepAwakeView): string[] {
  if (k.mode === "off") return ["la máquina puede dormirse"];
  const jobs = `${k.jobs} ${k.jobs === 1 ? "trabajo corriendo" : "trabajos corriendo"}`;
  const why = k.remote ? (k.jobs > 0 ? `${jobs}, sesión remota` : "sesión remota") : jobs;
  const out = [k.held ? `mantiene la máquina despierta (${why})` : "la máquina puede dormirse"];
  if (k.unavailable) out.push(k.unavailable);
  if (k.lidSleeps) {
    out.push(
      `cerrar la tapa de una laptop la duerme igual${k.distributed ? ": sus trabajos los retoma otra máquina de la fábrica a los 10 minutos" : ""} (mantenerla despierta con la tapa cerrada pide administrador o un monitor externo)`,
    );
  }
  return out;
}
