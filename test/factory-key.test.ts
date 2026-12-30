import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { factoryHome } from "../src/home.js";
import { memoryKeyring, SecretStore } from "../src/keychain.js";
import { createFactoryKey, FACTORY_KEY, factoryKey, panelKey } from "../src/panel/key.js";
import { cleanup, tempDir, testFactory } from "./helpers.js";

afterEach(cleanup);

const store = (env: NodeJS.ProcessEnv = {}) => new SecretStore(factoryHome(tempDir()), memoryKeyring(), env);

describe("the factory's key", () => {
  it("is created once, random and not the panel's", () => {
    const secrets = store();
    expect(factoryKey(secrets)).toBeUndefined();
    const { key, created } = createFactoryKey(secrets);
    expect(created).toBe(true);
    expect(key.length).toBeGreaterThanOrEqual(32);
    expect(factoryKey(secrets)).toBe(key);
    expect(panelKey(secrets)).not.toBe(key);
    expect(createFactoryKey(secrets)).toEqual({ key, created: false });
    expect(createFactoryKey(store()).key).not.toBe(key);
  });

  it("counts as absent under 32 characters", () => {
    const secrets = store();
    secrets.set(FACTORY_KEY, "x".repeat(31));
    expect(factoryKey(secrets)).toBeUndefined();
    secrets.set(FACTORY_KEY, "x".repeat(32));
    expect(factoryKey(secrets)).toBe("x".repeat(32));
  });

  it("is read from the store only, never from the environment", () => {
    const secrets = store({ [FACTORY_KEY]: "e".repeat(43) });
    expect(factoryKey(secrets)).toBeUndefined();
    const { key } = createFactoryKey(secrets);
    expect(key).not.toBe("e".repeat(43));
    expect(factoryKey(secrets)).toBe(key);
  });

  it("is created and shown by zero panel fabrica clave, with how to load it on the others", () => {
    const ctx = testFactory({ lines: [] });
    const keyFile = join(tempDir(), "master");
    writeFileSync(keyFile, "ab".repeat(32));
    const env = { ...process.env, ZERO_HOME: ctx.home.root, ZERO_CONTAINER: "1", ZERO_MASTER_KEY_FILE: keyFile, ZERO_SECRETS_DIR: tempDir() };
    const run = (...args: string[]) => spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", "panel", "fabrica", ...args], { encoding: "utf8", env, input: "", windowsHide: true });
    const first = run("clave");
    expect(first.stderr).toBe("");
    expect(first.status).toBe(0);
    const key = factoryKey(new SecretStore(ctx.home, undefined, env))!;
    expect(first.stdout).toContain(key);
    expect(first.stdout).toContain("zero secret set ZERO_FACTORY_KEY");
    // Again: the same key, not a new one that would cut the machines off.
    expect(run("clave").stdout).toContain(key);
    expect(readFileSync(ctx.home.config, "utf8")).not.toContain(key);
    expect(run("clave", "sobra").status).not.toBe(0);
    // Checking the connection never shows it.
    const check = run();
    expect(check.status).toBe(0);
    expect(check.stdout).toContain("una sola máquina");
    expect(check.stdout + check.stderr).not.toContain(key);
  });
});
