import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const SPEC = "openspec/specs/control-panel/spec.md";
const spec = () => readFileSync(join(root, SPEC), "utf8").replace(/\r\n/g, "\n");
const folders = (dir: string) => readdirSync(join(root, dir));

/** The body of a `##` or `###` section, up to the next heading of its level or above; empty when it is missing. */
function section(heading: string): string {
  const [, after] = `\n${spec()}`.split(`\n${heading}\n`);
  return (after ?? "").split(heading.startsWith("### ") ? /^#{2,3} /m : /^## /m)[0]!.trim();
}
const requirement = (name: string) => section(`### Requirement: ${name}`);

const BASE = [
  "Panel en el navegador",
  "Acciones desde el panel",
  "Acceso con clave",
  "Guarda y rotación de la clave",
  "Acceso remoto temporal",
  "Política de referrer same-origin",
  "Acciones del propio panel aceptadas",
  "Pedidos de otros sitios rechazados",
];

describe("the control panel's spec", () => {
  it.each(BASE)("keeps the requirement %s", (name) => {
    expect(requirement(name)).toContain("#### Scenario:");
  });

  it("has a purpose of its own", () => {
    const purpose = section("## Purpose");
    expect(purpose).not.toBe("");
    expect(purpose).not.toMatch(/TBD|created by archiving|Update Purpose/i);
  });

  it("never uses the old word for the person in charge", () => {
    expect(spec()).not.toMatch(new RegExp("due\\u00f1", "i"));
  });

  it("rejects what comes from other sites", () => {
    const text = requirement("Pedidos de otros sitios rechazados");
    for (const part of ["MUST responder 403", "`Origin`", "`Sec-Fetch-Site`"]) expect(text).toContain(part);
  });

  it("names the routes that do not use the panel's session", () => {
    expect(requirement("Acceso con clave")).toContain("`HttpOnly`");
    const text = requirement("Rutas con autenticación propia");
    for (const part of ["/login", "/mcp", "/oauth/authorize", "/oauth/register", "/oauth/token", "/oauth/revoke", "/.well-known/oauth-", "/peer", "Bearer", "ZERO_FACTORY_KEY"]) expect(text).toContain(part);
    expect(spec()).not.toContain("Toda página y toda acción del panel MUST exigir una sesión válida");
  });

  it("limits what guests reach", () => {
    const text = requirement("Acceso limitado de los invitados");
    for (const part of ["404", "zero panel rotate"]) expect(text).toContain(part);
  });

  it("describes the temporary and the named tunnel", () => {
    expect(requirement("Acceso remoto temporal")).toContain("zero panel remote on");
    const text = requirement("Dirección fija con un túnel con nombre");
    for (const part of ["panel.tunnel.hostname", "CLOUDFLARE_TUNNEL_TOKEN"]) expect(text).toContain(part);
  });

  it("says where the key is kept and when a rotation counts", () => {
    const text = requirement("Guarda y rotación de la clave");
    for (const part of ["llavero", "contenedor", "texto plano", "zero panel rotate", "10 segundos"]) expect(text).toContain(part);
  });
});

describe("the panel's base changes", () => {
  it.each(["add-control-panel", "zero-94045c48"])("%s is archived", (change) => {
    expect(folders("openspec/changes")).not.toContain(change);
    expect(folders("openspec/changes/archive").filter((f) => f.endsWith(`-${change}`))).toHaveLength(1);
  });
});
