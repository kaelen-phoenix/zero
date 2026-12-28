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
 * bare one (`{"token":12345678}`) would take the closing brace with it.
 */
const ASSIGNMENT = /(password|passwd|secret|token|api[_-]?key)(\\*["']\s*[:=]\s*\\*["']|\s*[:=]\s*(?:\\*["'])?)([^\s"']{8,})/gi;

export const REDACTED = "[REDACTED]";

export function findSecret(text: string): string | undefined {
  for (const pattern of PATTERNS) {
    const match = text.match(pattern);
    if (match) return match[0];
  }
  return undefined;
}

export function redact(text: string): string {
  let out = text;
  for (const pattern of PATTERNS) out = out.replace(pattern, REDACTED);
  return out.replace(ASSIGNMENT, (match: string, key: string, sep: string, value: string, offset: number, whole: string) => {
    // Backslashes right before a quote escape it: they are not part of the value.
    const next = whole[offset + match.length];
    let end = value.length;
    if (next === '"' || next === "'") while (end > 0 && value[end - 1] === "\\") end--;
    return end < MIN_VALUE_LENGTH ? match : `${key}${sep}${REDACTED}${value.slice(end)}`;
  });
}
