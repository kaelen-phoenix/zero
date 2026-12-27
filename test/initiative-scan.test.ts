import { readdirSync, readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";

const OLD = /night[- ]?shift|turno (de )?noct|turno (de )?noche|nocturno/i;
// The migration code, its tests and the legacy wire-format constants are the only places that keep the old name.
const ALLOWED = new Set(["src/config.ts", "src/state/store.ts", "src/coord/protocol.ts", "src/coord/queue.ts"]);

function files(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).flatMap((name) => files(posix.join(path, name)));
}

describe("the night shift is now the initiative", () => {
  it("leaves no old term outside the migration code", () => {
    const roots = ["src", "agents", "site", "README.md", "README.es.md", "AGENTS.md", "docs/agents"];
    const hits: string[] = [];
    for (const file of roots.flatMap(files)) {
      if (ALLOWED.has(file)) continue;
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => { if (OLD.test(line)) hits.push(`${file}:${i + 1}`); });
    }
    expect(hits).toEqual([]);
  });

  it("has no area file with the old name", () => {
    expect(() => statSync("docs/agents/night-shift.md")).toThrow();
    expect(readFileSync("AGENTS.md", "utf8")).toContain("docs/agents/initiative.md");
  });
});
