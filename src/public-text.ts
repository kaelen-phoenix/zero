import { breakMentions } from "./intake/proposals.js";
import { reportText } from "./report.js";
import { redact } from "./secrets.js";

const LOCAL_PATH = "(ruta local)";
const WEB_URL = /(https?:\/\/[^\s<>"'`)\]]+)/i;

// What `reportText` leaves: any other absolute path. A lone segment only counts under a system root, so `/line` or `CI/CD` stay.
const OTHER_PATHS = [
  /(?<![\w.:/\\~-])\/[\w.@-]+\/[\w.@-]/,
  /(?<![\w.:/\\~-])\/(?:bin|etc|home|mnt|opt|private|root|srv|tmp|Users|usr|var|Volumes)(?![\w-])/,
  /(?<![\w\\])\\\\?[\w.$-]+\\[\w.$-]/,
];

/** Where the first local path, or the mark `reportText` left for one, starts; -1 without any. */
function firstPath(text: string): number {
  const found = [text.indexOf(LOCAL_PATH), ...OTHER_PATHS.map((p) => text.search(p))].filter((i) => i >= 0);
  return found.length ? Math.min(...found) : -1;
}

/**
 * A path with spaces has no known end, so it goes to the end of its line.
 * Between a pair of backticks the end is known: the whole content of the pair
 * goes and the line is read on. With an odd count or two in a row nobody knows
 * which ones pair, so the line counts as having no pairs.
 */
function dropPaths(text: string): string {
  return text.split("\n").map(dropLinePaths).join("\n");
}

function dropLinePaths(line: string): string {
  const pieces = line.split("`");
  // An odd number of backticks leaves an even number of pieces.
  const spans = pieces.length % 2 && !line.includes("``") ? pieces : [line];
  const out: string[] = [];
  for (const [i, span] of spans.entries()) {
    const at = firstPath(span);
    if (at < 0) out.push(span);
    else if (i % 2) out.push(LOCAL_PATH);
    else {
      out.push(`${span.slice(0, at)}${LOCAL_PATH}`);
      break;
    }
  }
  return out.join("`");
}

/**
 * Text fit for the whole internet: secrets and local paths out, @mentions
 * broken, web addresses untouched. A best-effort filter, like `scrub`, so
 * `removed` tells the caller something had to go.
 */
export function publicText(text: string, repos: string[]): { text: string; removed: boolean } {
  const redacted = redact(text);
  const scrubbed = reportText(redacted, { all: repos });
  const parts = scrubbed.split(WEB_URL);
  // Odd parts are the addresses; a path after one still ends its own stretch of text, so each stretch is read alone.
  const out = parts.map((part, i) => (i % 2 ? part : breakMentions(dropPaths(part)))).join("");
  const plain = parts.map((part, i) => (i % 2 ? part : dropPaths(part))).join("");
  return { text: out, removed: plain !== text };
}
