import { readdirSync, readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";

const OLD = /night[- ]?shift|turno (de )?noct|turno (de )?noche|nocturno/i;
// The migration code, its tests and the legacy wire-format constants are the only places that keep the old name.
const ALLOWED = new Set(["src/config.ts", "src/state/store.ts", "src/coord/protocol.ts", "src/coord/queue.ts"]);

// Old config keys and the masculine article left behind by the rename; only documentation is checked, the code still migrates the keys.
const STALE = /usdPerNight|nightShift|\b(el|del|al|un) iniciativa\b/i;

function files(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).flatMap((name) => files(posix.join(path, name)));
}

/** `file:line` of every line matching the pattern under the roots, outside the allowed files. */
function matches(pattern: RegExp, roots: string[]): string[] {
  const hits: string[] = [];
  for (const file of roots.flatMap(files)) {
    if (ALLOWED.has(file)) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => { if (pattern.test(line)) hits.push(`${file}:${i + 1}`); });
  }
  return hits;
}

describe("the night shift is now the initiative", () => {
  it("leaves no old term outside the migration code", () => {
    expect(matches(OLD, ["src", "agents", "site", "README.md", "README.es.md", "AGENTS.md", "docs"])).toEqual([]);
  });

  it("leaves no old key or broken phrase in the documentation", () => {
    expect(matches(STALE, ["docs", "README.md", "README.es.md", "AGENTS.md"])).toEqual([]);
  });

  it("detects the old keys and the masculine article", () => {
    for (const text of ["limits.usdPerNight", "nightShift.hours", "el iniciativa", "del iniciativa", "al iniciativa", "Un iniciativa"]) {
      expect(text).toMatch(STALE);
    }
    for (const text of ["la iniciativa", "limits.usdPerInitiative"]) expect(text).not.toMatch(STALE);
  });

  it("has no area file with the old name", () => {
    expect(() => statSync("docs/agents/night-shift.md")).toThrow();
    expect(readFileSync("AGENTS.md", "utf8")).toContain("docs/agents/initiative.md");
  });
});
