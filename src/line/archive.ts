import { isSeq, type Document } from "yaml";
import { editConfig, type FactoryContext } from "../app.js";
import { isArchived } from "../config.js";
import { finalizeJob } from "./finish.js";

/** The stored reason of the queued and waiting jobs an archive closed. */
export const archivedReason = (line: string) => `Se archivó la línea ${line}.`;

/** What archiving a line did. */
export interface ArchiveOutcome {
  line: string;
  /** Queued and waiting jobs it stopped. */
  stopped: string[];
  /** Pending proposals it closed as rejected. */
  rejected: string[];
}

/** Why `name` cannot be archived right now, or undefined when it can. Writes nothing. */
export function archiveRefusal(ctx: FactoryContext, name: string): string | undefined {
  const line = ctx.config.lines.find((l) => l.name === name);
  if (!line) {
    if (isArchived(ctx.config, name)) return `La línea "${name}" ya está archivada.`;
    return `No existe la línea "${name}". Líneas: ${ctx.config.lines.map((l) => l.name).join(", ") || "ninguna"}.`;
  }
  if (line.package) return `La línea "${name}" es del paquete ${line.package}: se quita desinstalando el paquete, no archivándola.`;
  const running = ctx.store.listJobs({ line: name, status: ["running"] });
  if (running.length) return `La línea "${name}" tiene trabajo en marcha (${running.map((j) => j.id).join(", ")}): detenelo primero con \`zero stop ${running[0]!.id}\`.`;
  return undefined;
}

/** Moves the entry at `lines[index]` (`from`) to the end of `to`, node and all, so every key and comment goes with it. */
function moveEntry(doc: Document, from: "lines" | "archivedLines", to: "lines" | "archivedLines", index: number): void {
  const seq = doc.get(from, true);
  if (!isSeq(seq)) return;
  const [node] = seq.items.splice(index, 1);
  if (doc.hasIn([to]) && isSeq(doc.get(to, true))) doc.addIn([to], node);
  else doc.set(to, doc.createNode([node]));
}

/**
 * Takes a line out of work: its entry moves to `archivedLines` keeping every
 * key, its queued and waiting jobs end as stopped and its pending proposals are
 * closed as rejected, with no townhall lesson (nothing was wrong with them).
 * Delivered and finished jobs stay as they were. Refuses before writing anything.
 */
export async function archiveLine(ctx: FactoryContext, name: string): Promise<ArchiveOutcome> {
  const refusal = archiveRefusal(ctx, name);
  if (refusal) throw new Error(refusal);
  const before = ctx.config;
  const index = before.lines.findIndex((l) => l.name === name);
  ctx.config = await editConfig(ctx, (doc) => moveEntry(doc, "lines", "archivedLines", index));

  // The line is no longer in ctx.config; the work copies of its jobs are still removed with its old entry.
  const deps = { ...ctx, config: before };
  const reason = archivedReason(name);
  const stopped: string[] = [];
  for (const job of ctx.store.listJobs({ line: name, status: ["queued", "waiting"] })) {
    await finalizeJob(deps, job, "stopped", { reason });
    stopped.push(job.id);
  }
  const rejected = ctx.store.transaction(() =>
    ctx.store
      .listProposals({ line: name, status: ["pending"] })
      .filter((p) => ctx.store.updateProposal(p.id, { status: "rejected", note: reason, decidedBy: "owner" }))
      .map((p) => p.id),
  );
  return { line: name, stopped, rejected };
}

/** Puts an archived line back to work exactly as it was; its past jobs and proposals stay as they are. */
export async function restoreLine(ctx: FactoryContext, name: string): Promise<{ line: string }> {
  const index = ctx.config.archivedLines.findIndex((l) => l.name === name);
  if (index < 0) {
    if (ctx.config.lines.some((l) => l.name === name)) throw new Error(`La línea "${name}" no está archivada: ya está trabajando.`);
    throw new Error(`No hay una línea archivada "${name}". Archivadas: ${ctx.config.archivedLines.map((l) => l.name).join(", ") || "ninguna"}.`);
  }
  // editFactory validates the entry with the factory's own schema and writes nothing when it would not load.
  ctx.config = await editConfig(ctx, (doc) => moveEntry(doc, "archivedLines", "lines", index));
  return { line: name };
}

/** What removing a line did. */
export interface RemoveOutcome {
  line: string;
  removed: boolean;
  /** What was deleted from state.db; zero when declined. */
  jobs: number;
  proposals: number;
  notes: number;
}

/**
 * Deletes a line for good, only once the owner confirmed after reading what
 * goes: an active line is archived first (with the same refusals), then its
 * entry leaves `archivedLines` and its history leaves state.db. The repository
 * folder and anything on GitHub are never touched.
 */
export async function removeLine(ctx: FactoryContext, name: string, input: { confirm?: (question: string) => Promise<boolean>; say?: (text: string) => void } = {}): Promise<RemoveOutcome> {
  const active = ctx.config.lines.find((l) => l.name === name);
  const entry = active ?? ctx.config.archivedLines.find((l) => l.name === name);
  if (!entry) throw new Error(`No existe la línea "${name}". Líneas: ${[...ctx.config.lines, ...ctx.config.archivedLines].map((l) => l.name).join(", ") || "ninguna"}.`);
  if (active) {
    const refusal = archiveRefusal(ctx, name);
    if (refusal) throw new Error(refusal);
  }
  const counts = ctx.store.lineHistoryCounts(name);
  input.say?.(
    [
      `Voy a eliminar la línea ${name}${active ? "" : " (archivada)"} de zero.factory.yaml y su historial de state.db:`,
      `- ${counts.jobs} trabajo(s), con sus trazas`,
      `- ${counts.proposals} propuesta(s)`,
      `- ${counts.notes} nota(s) de investigación`,
      `No toco la carpeta del repositorio (${entry.repo}) ni nada en GitHub. No se puede deshacer.`,
    ].join("\n"),
  );
  if (!(input.confirm && (await input.confirm(`¿Elimino la línea ${name}?`)))) return { line: name, removed: false, jobs: 0, proposals: 0, notes: 0 };
  if (active) await archiveLine(ctx, name);
  const index = ctx.config.archivedLines.findIndex((l) => l.name === name);
  ctx.config = await editConfig(ctx, (doc) => {
    doc.deleteIn(["archivedLines", index]);
    const rest = doc.get("archivedLines", true);
    if (isSeq(rest) && !rest.items.length) doc.delete("archivedLines");
  });
  return { line: name, removed: true, ...ctx.store.deleteLineHistory(name) };
}
