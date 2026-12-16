import { describe, expect, it, vi } from "vitest";
import { helperCommand, KeepAwake, type Helper, type Spawner } from "../src/keep-awake.js";

function fakeSpawner(opts: { fail?: NodeJS.ErrnoException } = {}) {
  const helpers: { kill: ReturnType<typeof vi.fn>; exit: (err?: NodeJS.ErrnoException) => void; args: string[] }[] = [];
  const spawner: Spawner = (_command, args) => {
    let cb: ((err?: NodeJS.ErrnoException) => void) | undefined;
    const kill = vi.fn();
    const h: Helper = { pid: 100 + helpers.length, kill, onExit: (f) => (cb = f) };
    helpers.push({ kill, exit: (e) => cb?.(e), args });
    if (opts.fail) queueMicrotask(() => cb?.(opts.fail));
    return h;
  };
  return { spawner, helpers };
}

describe("helperCommand", () => {
  it("darwin uses caffeinate -i -w pid, and -s on AC power", () => {
    expect(helperCommand({ platform: "darwin", pid: 42 })).toEqual({ command: "caffeinate", args: ["-i", "-w", "42"] });
    expect(helperCommand({ platform: "darwin", pid: 42, onAC: true })?.args).toContain("-s");
  });

  it("win32 uses powershell with SetThreadExecutionState waiting for the pid", () => {
    const c = helperCommand({ platform: "win32", pid: 42 })!;
    expect(c.command).toBe("powershell");
    const script = c.args.join(" ");
    expect(script).toContain("SetThreadExecutionState");
    expect(script).toContain("Wait-Process -Id 42");
    expect(script).not.toMatch(/powercfg|sudo/i);
  });

  it("linux uses systemd-inhibit, with the lid switch only when asked", () => {
    const c = helperCommand({ platform: "linux", pid: 42, lid: false })!;
    expect(c.command).toBe("systemd-inhibit");
    expect(c.args).toEqual(expect.arrayContaining(["--what=idle:sleep", "--who=zero", "--mode=block"]));
    expect(c.args.join(" ")).not.toContain("handle-lid-switch");
    expect(c.args.join(" ")).toContain("kill -0 42");
    expect(helperCommand({ platform: "linux", pid: 42, lid: true })!.args).toContain("--what=idle:sleep:handle-lid-switch");
  });

  it("has no helper on an unknown platform", () => {
    expect(helperCommand({ platform: "freebsd", pid: 1 })).toBeUndefined();
  });
});

describe("KeepAwake", () => {
  const make = (extra: Partial<ConstructorParameters<typeof KeepAwake>[0]> = {}, spawn = fakeSpawner()) => ({
    ...spawn,
    ka: new KeepAwake({ platform: "linux", pid: 7, spawner: spawn.spawner, inContainer: () => false, ...extra }),
  });

  it("working mode spawns once while a job runs and kills the helper after", () => {
    const { ka, helpers } = make();
    expect(ka.sync({ mode: "working", jobs: 0 }).held).toBe(false);
    expect(ka.sync({ mode: "working", jobs: 1 })).toMatchObject({ held: true, jobs: 1 });
    ka.sync({ mode: "working", jobs: 2 });
    expect(helpers).toHaveLength(1);
    expect(ka.sync({ mode: "working", jobs: 0 }).held).toBe(false);
    expect(helpers[0]!.kill).toHaveBeenCalledTimes(1);
  });

  it("holds while a package station runs", () => {
    const { ka } = make();
    expect(ka.sync({ mode: "working", jobs: 0, stations: 1 }).held).toBe(true);
  });

  it("always holds without work; off never spawns", () => {
    const a = make();
    expect(a.ka.sync({ mode: "always", jobs: 0 }).held).toBe(true);
    const o = make();
    expect(o.ka.sync({ mode: "off", jobs: 3 }).held).toBe(false);
    expect(o.helpers).toHaveLength(0);
  });

  it("releases when the mode changes to off", () => {
    const { ka, helpers } = make();
    ka.sync({ mode: "working", jobs: 1 });
    ka.sync({ mode: "off", jobs: 1 });
    expect(helpers[0]!.kill).toHaveBeenCalled();
    expect(ka.state().held).toBe(false);
  });

  it("a new instance after a restart takes its own hold with its own pid", () => {
    const first = make({ pid: 1 });
    first.ka.sync({ mode: "working", jobs: 1 });
    first.ka.release();
    const second = make({ pid: 2 });
    second.ka.sync({ mode: "working", jobs: 1 });
    expect(second.helpers).toHaveLength(1);
    expect(second.helpers[0]!.args.join(" ")).toContain("kill -0 2");
    expect(first.helpers[0]!.kill).toHaveBeenCalled();
  });

  it("does nothing without the tool and says why", async () => {
    const { ka, helpers } = make({}, fakeSpawner({ fail: Object.assign(new Error("nope"), { code: "ENOENT" }) }));
    ka.sync({ mode: "working", jobs: 1 });
    await Promise.resolve();
    const s = ka.sync({ mode: "working", jobs: 1 });
    expect(s.held).toBe(false);
    expect(s.unavailable).toMatch(/systemd-inhibit/);
    ka.sync({ mode: "working", jobs: 1 });
    expect(helpers).toHaveLength(1);
  });

  it("does not spawn inside a container", () => {
    const { ka, helpers } = make({ inContainer: () => true });
    const s = ka.sync({ mode: "always", jobs: 0 });
    expect(helpers).toHaveLength(0);
    expect(s.unavailable).toMatch(/anfitrión/);
  });

  it("respawns a helper that died, with a backoff", () => {
    let t = 1000;
    const { ka, helpers } = make({ now: () => t, backoffMs: 100 });
    ka.sync({ mode: "working", jobs: 1 });
    helpers[0]!.exit();
    expect(ka.state().held).toBe(false);
    ka.sync({ mode: "working", jobs: 1 });
    expect(helpers).toHaveLength(1);
    t += 150;
    expect(ka.sync({ mode: "working", jobs: 1 }).held).toBe(true);
    expect(helpers).toHaveLength(2);
  });

  it("does not throw when the spawner throws", () => {
    const ka = new KeepAwake({ platform: "linux", inContainer: () => false, spawner: () => { throw new Error("boom"); } });
    expect(() => ka.sync({ mode: "always", jobs: 0 })).not.toThrow();
    expect(ka.state().held).toBe(false);
  });
});
