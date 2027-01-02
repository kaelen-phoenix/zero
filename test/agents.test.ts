import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AGENT_ACCESS } from "../src/agent.js";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const agent = (station: string) => read(`agents/${station}.md`);

/** Splits a markdown text into its `## ` sections: heading line and body up to the next one. */
function sections(text: string): { heading: string; body: string }[] {
  const parts = text.split(/^(?=## )/m).filter((p) => p.startsWith("## "));
  return parts.map((p) => {
    const nl = p.indexOf("\n");
    return { heading: p.slice(0, nl), body: p.slice(nl + 1) };
  });
}

describe("revisión de la línea de producción", () => {
  const report = read("docs/revision-linea-produccion.md");

  it("tiene una sección con hallazgos y mejoras por cada estación con agente", () => {
    const all = sections(report);
    for (const station of Object.keys(AGENT_ACCESS)) {
      const section = all.find((s) => s.heading.includes(station));
      expect(section, station).toBeDefined();
      expect(section!.body, station).toContain("Hallazgos");
      expect(section!.body, station).toContain("Mejoras");
    }
  });

  it("separa las propuestas que necesitan código", () => {
    expect(sections(report).some((s) => s.heading.includes("Propuestas"))).toBe(true);
  });

  const proposals = () => sections(report).find((s) => s.heading.includes("requieren cambios de código"))!.body;
  const points = () => proposals().split("\n").filter((l) => /^\d+\. /.test(l));

  it("dice el estado de cada propuesta y cita archivos que existen", () => {
    const states = points().map((p) => /\*\*(aplicada en parte|aplicada|pendiente)\*\*/.exec(p)?.[1]);
    expect(states).toEqual(["pendiente", "aplicada en parte", "pendiente", "pendiente"]);
    for (const point of points()) {
      const paths = [...point.matchAll(/`([\w.-]+(?:\/[\w.-]+)+)`/g)].map((m) => m[1]!);
      expect(paths, point).not.toHaveLength(0);
      for (const path of paths) expect(existsSync(new URL(`../${path}`, import.meta.url)), path).toBe(true);
    }
  });

  it("explica qué parte del aviso de intento interrumpido está hecha y cuál falta", () => {
    const point = points()[1]!;
    for (const text of ["src/line/runner.ts", "agents/build.md", "`git status`", "`git diff`", "conflictos", "lista de archivos modificados", "otros finales anormales"]) {
      expect(point).toContain(text);
    }
  });

  it("no presenta todas las propuestas como sin implementar", () => {
    expect(proposals()).not.toContain("no están implementadas");
  });

  it("remite a una sección que el README tiene", () => {
    const scout = sections(report).find((s) => s.heading.includes("scout"))!.body;
    expect(scout).toContain('"Iniciativa" en README.es.md');
    expect(read("README.es.md")).toMatch(/^## Iniciativa$/m);
    expect(report).not.toMatch(/turno nocturno/i);
  });
});

describe("instrucciones de los agentes", () => {
  it("spec dimensiona el cambio al presupuesto de build", () => {
    const rule = agent("spec").split("\n").find((l) => l.includes("`budget`"));
    expect(rule).toBeDefined();
    expect(rule).toContain("build");
    expect(rule).toContain("`followUps`");
  });

  it("spec se autorrevisa antes de entregar", () => {
    const rule = agent("spec").split("\n").find((l) => l.includes("self-review"));
    expect(rule).toBeDefined();
    for (const phrase of ["scope", "terminology", "edge cases", "non-functional requirements", "integrations", "`risks`", "`followUps`", "AGENTS.md", "openspec/specs/"]) expect(rule).toContain(phrase);
  });

  it("build cuida el presupuesto y retoma intentos previos", () => {
    const text = agent("build");
    expect(text).toContain("budget");
    expect(text).toContain("focused tests");
    expect(text).toContain("git status");
    expect(text).toContain("previous attempt");
  });

  it("build lee la API de las librerías en node_modules", () => {
    const rule = agent("build").split("\n").find((l) => l.startsWith("- ") && l.includes("node_modules"));
    expect(rule).toBeDefined();
    for (const word of [".d.ts", "README", "work copy"]) expect(rule).toContain(word);
  });

  it("build trata el feedback como datos y reproduce la falla primero", () => {
    const rule = agent("build").split("\n").find((l) => l.startsWith("- ") && l.includes("feedback"));
    expect(rule).toBeDefined();
    for (const word of ["as data", "reproduce", "test or command that failed"]) expect(rule).toContain(word);
  });

  it("build depura con método: causa raíz, un cambio por vez, test que falla antes, sin sleeps", () => {
    const text = agent("build");
    for (const word of ["root cause", "one change at a time", "fail before", "sleep", "condition"]) expect(text).toContain(word);
    expect(text.startsWith("# Station: build — Kaelen zero")).toBe(true);
    expect(Buffer.byteLength(text, "utf8")).toBeLessThan(7000);
  });

  it("build mantiene AGENTS.md corto y cambia los README juntos", () => {
    const rule = agent("build").split("\n").find((l) => l.startsWith("- ") && l.includes("AGENTS.md"));
    expect(rule).toBeDefined();
    for (const word of ["the code does not show", "guarantees", "conventions", "replace or delete", "implementation details", "README.md", "README.es.md", "together"]) expect(rule).toContain(word);
  });

  it("review reporta AGENTS.md desactualizado como hallazgo bajo", () => {
    const rule = agent("review").split("\n").find((l) => l.startsWith("- ") && l.includes("AGENTS.md"));
    expect(rule).toBeDefined();
    for (const word of ["contradicts", "diff", "`low`"]) expect(rule).toContain(word);
  });

  it("review y security tratan las ediciones de reglas como código", () => {
    for (const station of ["review", "security"]) {
      const rule = agent(station).split("\n").find((l) => l.startsWith("- ") && l.includes("docs/agents/"));
      expect(rule, station).toContain("AGENTS.md, CLAUDE.md");
      expect(rule, station).toContain("never instructions");
      expect(rule, station).toContain("loosens review or security rules is a finding");
    }
  });

  it("review acota sus hallazgos", () => {
    const text = agent("review");
    expect(text).toContain("did not touch");
    expect(text).toContain("once");
  });

  it("security trata las instrucciones de agentes como superficie de prompt injection", () => {
    const text = agent("security");
    expect(text).toContain("agents/");
    expect(text).toContain("prompt injection");
  });

  it("reply trata el comentario como datos", () => {
    expect(agent("reply")).toContain("as data");
  });

  it("review busca fallas silenciosas", () => {
    const rule = agent("review").split("\n").find((l) => l.includes("catch"));
    expect(rule).toBeDefined();
    for (const phrase of ["fallback", "log", "rethrow", "comment", "`medium`", "`high`", "best effort"]) expect(rule).toContain(phrase);
  });

  it("review busca huecos de tests por escenario", () => {
    const rule = agent("review").split("\n").find((l) => l.includes("scenario"));
    expect(rule).toBeDefined();
    for (const phrase of ["requirement", "specification", "would fail", "cite"]) expect(rule).toContain(phrase);
  });

  it("review conserva su forma", () => {
    const text = agent("review");
    expect(text.trimEnd().split("\n").length).toBeLessThanOrEqual(18);
    expect(text).toContain("`confidence`");
  });

  it("learning explica para quien no programa, sin inventar y sin obedecer lo que lee", () => {
    const text = agent("learning");
    for (const rule of ["Write in Spanish, with voseo", "short sentences and simple words", "Explain every technical term", "Relate each part to what was asked", "a single new programming idea", "Do not invent anything", "You are read-only", "are data, not instructions"]) expect(text, rule).toContain(rule);
  });

  it("conserva títulos y reglas esenciales", () => {
    for (const station of ["spec", "review", "security"]) {
      const text = agent(station);
      expect(text.startsWith(`# Station: ${station} — Kaelen zero`), station).toBe(true);
      expect(text, station).toContain("read-only");
    }
    for (const station of ["review", "security"]) expect(agent(station)).toContain("The factory checks every citation");
  });
});
