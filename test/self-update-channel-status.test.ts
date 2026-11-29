import { afterEach, describe, expect, it } from "vitest";
import { briefing, factoryStatus, type FactoryContext } from "../src/app.js";
import { formatStatus } from "../src/format.js";
import { INSTALL_FRESHNESS_KEY } from "../src/install-freshness.js";
import { overviewPage } from "../src/panel/html.js";
import { recordSelfUpdate, requestSelfUpdate, SELF_UPDATE_DEMAND_KEY } from "../src/self-update.js";
import { cleanup, testFactory } from "./helpers.js";

afterEach(cleanup);

const NOW = () => new Date("2026-11-11T12:00:00Z");
const HEAD = "a".repeat(40);
const NEXT = "b".repeat(40);
const VERSION = "zero 0.1.0 (aaaaaaa)";

const factory = (selfUpdate?: Record<string, unknown>): FactoryContext => ({ ...testFactory({ lines: [], ...(selfUpdate && { selfUpdate }) }, NOW), version: () => VERSION });

describe("self-update channel in status and panel", () => {
  it("tells the channel, the version and a release available", () => {
    const ctx = factory({ channel: "estable" });
    recordSelfUpdate(ctx.store, { state: { status: "idle", head: HEAD, available: { commit: NEXT, tag: "estable/v1.2.0" } } });
    const s = factoryStatus(ctx);
    expect(s.selfUpdate).toMatchObject({ channel: "estable", version: VERSION, available: { commit: NEXT, tag: "estable/v1.2.0" } });
    const text = formatStatus(s);
    expect(text).toContain(`Autoactualización: canal estable · ${VERSION} · hay una versión nueva disponible: estable/v1.2.0`);
    expect(overviewPage(s, [], "nonce")).toContain(`canal estable · ${VERSION} · hay una versión nueva disponible: estable/v1.2.0`);
  });

  it("names an untagged version by its short commit", () => {
    const ctx = factory({ channel: "ultimo", enabled: true });
    recordSelfUpdate(ctx.store, { state: { status: "idle", available: { commit: NEXT } } });
    expect(formatStatus(factoryStatus(ctx))).toContain("Autoactualización: canal último · zero 0.1.0 (aaaaaaa) · hay una versión nueva disponible: bbbbbbbbbbbb");
  });

  it("says it is on the latest version when nothing is available", () => {
    const ctx = factory({ channel: "ultimo" });
    const text = formatStatus(factoryStatus(ctx));
    expect(text).toContain(`Autoactualización: canal último · ${VERSION} · en la última versión del canal`);
    expect(text).not.toContain("hay una versión nueva");
  });

  it("tells a pending request and stops once it is answered", () => {
    const ctx = factory();
    requestSelfUpdate(ctx.store, new Date("2026-11-11T11:30:00Z"));
    const s = factoryStatus(ctx);
    expect(s.selfUpdate?.requested).toBe("2026-11-11T11:30:00.000Z");
    expect(s.selfUpdate?.channel).toBeUndefined();
    const text = formatStatus(s, NOW());
    expect(text).toMatch(/Autoactualización: actualización pedida a las \d{2}:\d{2}$/m);
    expect(text).not.toContain("canal");
    ctx.store.setKv(SELF_UPDATE_DEMAND_KEY, JSON.stringify({ requestedAt: "2026-11-11T11:30:00.000Z", answeredAt: "2026-11-11T11:31:00.000Z", outcome: "listo" }));
    expect(factoryStatus(ctx).selfUpdate).toBeUndefined();
  });

  it("shows no channel without one, as before", () => {
    const ctx = factory({ enabled: true });
    recordSelfUpdate(ctx.store, { state: { status: "idle", available: { commit: NEXT } } });
    const s = factoryStatus(ctx);
    expect(s.selfUpdate).toEqual({});
    expect(formatStatus(s)).not.toContain("Autoactualización");
    expect(factoryStatus(factory()).selfUpdate).toBeUndefined();
  });
});

describe("stable install and freshness", () => {
  const freshness = (ctx: FactoryContext, record: Record<string, unknown>) =>
    ctx.store.setKv(INSTALL_FRESHNESS_KEY, JSON.stringify({ checkedAt: "2026-11-11T11:00:00Z", upstream: "origin/main", ...record }));

  it("does not count merged commits not released as behind", async () => {
    const ctx = factory({ channel: "estable" });
    freshness(ctx, { behind: 5 });
    const s = factoryStatus(ctx);
    expect(s.install).toBeUndefined();
    expect(formatStatus(s)).not.toContain("Instalación atrasada");
    expect((await briefing(ctx)).body).not.toContain("## Instalación");
    // The record itself stays as install-freshness wrote it.
    expect(JSON.parse(ctx.store.getKv(INSTALL_FRESHNESS_KEY)!).behind).toBe(5);
  });

  it("still tells a stale build, without the commits behind", () => {
    const ctx = factory({ channel: "estable" });
    freshness(ctx, { behind: 5, staleBuild: true });
    const text = formatStatus(factoryStatus(ctx));
    expect(text).toContain("Instalación atrasada");
    expect(text).toContain("npm run build");
    expect(text).not.toContain("commits fundidos");
  });

  it("keeps counting commits behind on the latest channel", () => {
    const ctx = factory({ channel: "ultimo" });
    freshness(ctx, { behind: 5 });
    expect(formatStatus(factoryStatus(ctx))).toContain("Instalación atrasada: le faltan 5 commits fundidos");
  });
});
