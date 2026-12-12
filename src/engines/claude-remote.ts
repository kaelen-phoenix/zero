import { spawn as nodeSpawn, execFile, type ChildProcess } from "node:child_process";
import type { RemoteClient, RemoteStartOptions, RemoteStartResult } from "../remote-session/client.js";

/** The one place that knows Claude Code's remote command; its flags are an assumption to confirm against the installed version. */
export function claudeRemoteArgs(o: RemoteStartOptions): string[] {
  return ["remote-control", "--name", o.name, ...(o.permissionMode ? ["--permission-mode", o.permissionMode] : [])];
}

const SIGNED_OUT = /not logged in|not signed in|\/login|please (?:log|sign) in|unauthori[sz]ed|\b401\b|authentication (?:failed|required)/i;
const LINK = /https:\/\/[^\s"']*claude\.ai[^\s"']*/;
const MAX_OUTPUT = 8_000;

export interface ClaudeRemoteDeps {
  spawn: (cmd: string, args: string[], cwd: string) => ChildProcess;
  /** `pid command line` of the machine's processes; empty where it cannot be listed. */
  processes: () => Promise<{ pid: number; command: string }[]>;
  kill: (pid: number, signal?: NodeJS.Signals | 0) => void;
  /** How long a start waits for the process to fail before it counts as started. */
  graceMs: number;
}

const realDeps: ClaudeRemoteDeps = {
  spawn: (cmd, args, cwd) => nodeSpawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"], detached: true }),
  processes: () =>
    process.platform === "win32"
      ? Promise.resolve([])
      : new Promise((resolve) =>
          execFile("ps", ["-axo", "pid=,args="], { maxBuffer: 8_000_000 }, (err, out) =>
            resolve(
              err
                ? []
                : out.split("\n").flatMap((l) => {
                    const m = /^\s*(\d+)\s+(.*)$/.exec(l);
                    return m ? [{ pid: Number(m[1]), command: m[2] ?? "" }] : [];
                  }),
            ),
          ),
        ),
  kill: (pid, signal) => process.kill(pid, signal),
  graceMs: 3_000,
};

export function claudeRemoteClient(deps: Partial<ClaudeRemoteDeps> = {}): RemoteClient {
  const d = { ...realDeps, ...deps };
  const alive = (pid: number) => {
    try {
      d.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  return {
    id: "claude-code",
    label: "Claude Code",
    loginHint: "volvé a iniciar sesión en Claude Code (`claude` y /login) y después corré `zero remoto on`",
    start(o): Promise<RemoteStartResult> {
      return new Promise((resolve) => {
        let child: ChildProcess;
        try {
          child = d.spawn("claude", claudeRemoteArgs(o), o.cwd);
        } catch (err) {
          resolve({ ok: false, reason: `no se pudo ejecutar claude: ${(err as Error).message}` });
          return;
        }
        let output = "";
        const take = (chunk: Buffer | string) => {
          output = (output + String(chunk)).slice(-MAX_OUTPUT);
        };
        child.stdout?.on("data", take);
        child.stderr?.on("data", take);
        let done = false;
        let timer: NodeJS.Timeout | undefined;
        const finish = (r: RemoteStartResult) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          // Keep draining so the child never blocks on a full pipe, and never hold the daemon open.
          child.stdout?.removeAllListeners("data");
          child.stderr?.removeAllListeners("data");
          child.stdout?.resume();
          child.stderr?.resume();
          child.unref();
          resolve(r);
        };
        // The reason never carries what the client printed: it may hold a token.
        const failure = (what: string): RemoteStartResult => {
          const auth = SIGNED_OUT.test(output);
          return { ok: false, auth, reason: auth ? "Claude Code no tiene la sesión iniciada" : what };
        };
        child.on("error", (err) => finish({ ok: false, reason: `no se pudo ejecutar claude: ${err.message}` }));
        child.on("exit", (code) => finish(failure(`claude terminó enseguida (código ${code ?? "?"})`)));
        timer = setTimeout(() => {
          if (SIGNED_OUT.test(output)) return finish(failure("sin sesión"));
          if (child.pid === undefined) return finish({ ok: false, reason: "claude no arrancó" });
          finish({ ok: true, handle: { pid: child.pid, ref: o.name }, connect: LINK.exec(output)?.[0] });
        }, d.graceMs);
      });
    },
    isAlive: async (h) => h.pid !== undefined && alive(h.pid),
    async detect() {
      const found = (await d.processes()).find((p) => p.pid !== process.pid && /(?:^|[\s/])claude(?:\.exe)?\s+remote-control\b/.test(p.command));
      return found ? { pid: found.pid } : undefined;
    },
    async stop(h) {
      if (h.pid !== undefined && alive(h.pid)) d.kill(h.pid, "SIGTERM");
    },
    describeConnect: (o) => `sesión «${o.name}» en la app de Claude Code (Remote Control)`,
  };
}
