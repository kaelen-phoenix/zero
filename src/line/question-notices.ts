import type { FactoryContext } from "../app.js";
import type { Job } from "../state/store.js";

export interface QuestionNotice {
  kind: "notice" | "reminder";
  job: Job;
  text: string;
}

interface NoticeState {
  askedAt: string;
  noticed?: boolean;
  reminded?: boolean;
}

const key = (jobId: string) => `question-notice:${jobId}`;
const HOUR = 3_600_000;

/** The reminder is due when 12 hours remain before the question expires; with a timeout of 12 hours or less, at half of it. */
export function reminderAt(askedAt: string, expiresAt: string): number {
  const asked = Date.parse(askedAt);
  const expires = Date.parse(expiresAt);
  return expires - asked <= 12 * HOUR ? asked + (expires - asked) / 2 : expires - 12 * HOUR;
}

const when = (iso: string) => iso.slice(0, 16).replace("T", " ") + " UTC";

function describe(kind: QuestionNotice["kind"], job: Job): string {
  const q = job.question!;
  const head = kind === "notice" ? "La fábrica necesita tu respuesta" : "Recordatorio: falta tu respuesta";
  return `${head} en el trabajo ${job.id} (vence ${when(q.expiresAt)}): ${q.text}. Respondé con \`zero approve ${job.id}\` (o \`--reject\`), desde el panel o el chat.`;
}

/**
 * One pass over the jobs parked on a question: tells the person once when it
 * appears and once more when 12 hours remain, never for an answered or expired one.
 */
export async function noticeQuestions(ctx: FactoryContext, send: (n: QuestionNotice) => void | Promise<void>): Promise<void> {
  const now = (ctx.now ?? (() => new Date()))().getTime();
  for (const job of ctx.store.listJobs({ status: ["waiting"] })) {
    const q = job.question;
    if (!q || Date.parse(q.expiresAt) <= now) continue;
    const raw = ctx.store.getKv(key(job.id));
    let state: NoticeState = raw ? (JSON.parse(raw) as NoticeState) : { askedAt: q.askedAt };
    if (state.askedAt !== q.askedAt) state = { askedAt: q.askedAt };
    const save = () => ctx.store.setKv(key(job.id), JSON.stringify(state));
    if (!state.noticed) {
      state.noticed = true;
      save();
      await send({ kind: "notice", job, text: describe("notice", job) });
    }
    if (!state.reminded && now >= reminderAt(q.askedAt, q.expiresAt)) {
      state.reminded = true;
      save();
      await send({ kind: "reminder", job, text: describe("reminder", job) });
    }
  }
}
