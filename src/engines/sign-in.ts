/**
 * How the person in charge signs in again to an engine whose session expired, shown in the budget's pause reason.
 * Kept free of runtime imports so src/budget.ts can use it without loading any vendor SDK.
 */
const HINTS: Record<string, string> = {
  claude: "corré `claude` en una terminal y escribí /login",
  codex: "corré `codex login`",
};

/** The sign-in instruction for an engine; undefined for engines zero does not know how to sign in to. */
export function signInHint(engine: string): string | undefined {
  return Object.hasOwn(HINTS, engine) ? HINTS[engine] : undefined;
}

/** The oldest Codex CLI zero runs: from 0.169.0 on, `codex exec` loads no `.codex/` of an untrusted project. */
export const CODEX_MIN_VERSION = "0.169.0";

const MIN_VERSIONS: Record<string, string> = { codex: CODEX_MIN_VERSION };

/** The oldest version of an engine zero runs; undefined for engines it does not check. */
export function minVersion(engine: string): string | undefined {
  return Object.hasOwn(MIN_VERSIONS, engine) ? MIN_VERSIONS[engine] : undefined;
}
