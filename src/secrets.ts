/**
 * Recognisable credential shapes. Used to keep secrets out of the factory
 * definition and out of the townhall. Not exhaustive: a last line of defence,
 * not a vault.
 */
const PATTERNS: RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{20,}/g,
  /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/g,
  /gh[pousr]_[A-Za-z0-9]{30,}/g,
  /github_pat_[A-Za-z0-9_]{30,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /AIza[0-9A-Za-z_-]{35}/g,
  /IGAA[A-Za-z0-9_-]{20,}/g,
  /EAA[A-Za-z0-9]{20,}/g,
  /xox[baprs]-[A-Za-z0-9-]{10,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

const MIN_VALUE_LENGTH = 8;

/**
 * `password: hunter2`, `GITHUB_TOKEN=...`, `"password": "..."`, `token=\"...\"`: only the
 * value is a secret. A key prefix stays outside the match, which keeps it as
 * written and the search linear. A quoted key needs a quoted value: hiding a
 * bare one (`{"token":12345678}`) would take the closing brace with it. The
 * match is the key and separator (with the opening quote, if any); `redact`
 * reads the value.
 */
const ASSIGNMENT = /(password|passwd|secret|token|api[_-]?key)(\\*["']\s*[:=]\s*\\*["']|\s*[:=]\s*(?:\\*["'])?)/gi;
const BARE_VALUE = /[^\s"']{8,}/y;

export const REDACTED = "[REDACTED]";

export function findSecret(text: string): string | undefined {
  for (const pattern of PATTERNS) {
    const match = text.match(pattern);
    if (match) return match[0];
  }
  return undefined;
}

/** Index where the value ends: the closing quote with the same escape level, on the same line, or -1. */
function closingQuote(text: string, from: number, quote: string, level: number, lineEnd: number): number {
  let run = 0;
  for (let i = from; i < lineEnd; i++) {
    const ch = text[i];
    if (ch === "\\") run++;
    else {
      if (ch === quote && run === level) return i - level;
      run = 0;
    }
  }
  return -1;
}

export function redact(text: string): string {
  let out = text;
  for (const pattern of PATTERNS) out = out.replace(pattern, REDACTED);
  const parts: string[] = [];
  let copied = 0;
  // A failed search up to a line end rules out every later opening of the same kind before it.
  let lineEnd = -1;
  const unclosedUntil = new Map<string, number>();
  ASSIGNMENT.lastIndex = 0;
  for (let m = ASSIGNMENT.exec(out); m; m = ASSIGNMENT.exec(out)) {
    const start = m.index + m[0].length;
    const opener = m[2] ?? "";
    const last = opener[opener.length - 1];
    const quote = last === '"' || last === "'" ? last : undefined;
    if (quote) {
      let level = 0;
      while (opener[opener.length - 2 - level] === "\\") level++;
      if (start > lineEnd) {
        lineEnd = out.length;
        for (let i = start; i < out.length; i++) {
          if (out[i] === "\n" || out[i] === "\r") {
            lineEnd = i;
            break;
          }
        }
      }
      const kind = `${quote}${level}`;
      if (start >= (unclosedUntil.get(kind) ?? -1)) {
        const close = closingQuote(out, start, quote, level, lineEnd);
        if (close >= 0) {
          if (close - start >= MIN_VALUE_LENGTH) {
            parts.push(out.slice(copied, start), REDACTED);
            copied = close;
          }
          ASSIGNMENT.lastIndex = close;
          continue;
        }
        unclosedUntil.set(kind, lineEnd);
      }
    }
    BARE_VALUE.lastIndex = start;
    const bare = BARE_VALUE.exec(out);
    if (!bare) continue;
    // Backslashes right before a quote escape it: they are not part of the value.
    const value = bare[0];
    const next = out[start + value.length];
    let end = value.length;
    if (next === '"' || next === "'") while (end > 0 && value[end - 1] === "\\") end--;
    if (end >= MIN_VALUE_LENGTH) {
      parts.push(out.slice(copied, start), REDACTED);
      copied = start + end;
    }
    ASSIGNMENT.lastIndex = start + value.length;
  }
  parts.push(out.slice(copied));
  return parts.join("");
}
