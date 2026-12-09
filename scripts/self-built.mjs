// Counts how many merged pull requests of a repository were shipped by zero (head branch zero/*) and writes a
// shields.io endpoint JSON. Node built-ins only; the workflow scripts/self-built.workflow.yml (copied to .github/workflows/) runs it with GITHUB_TOKEN.
import { writeFileSync } from "node:fs";

const PAGE = 100;

/** Merged pull requests in total and those whose head branch starts with zero/, paging through the closed ones. */
export async function countSelfBuilt(repo, token, fetchFn = fetch) {
  let total = 0;
  let zero = 0;
  for (let page = 1; ; page++) {
    const res = await fetchFn(`https://api.github.com/repos/${repo}/pulls?state=closed&per_page=${PAGE}&page=${page}`, {
      headers: { accept: "application/vnd.github+json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} listing pull requests`);
    const prs = await res.json();
    for (const pr of prs) {
      if (!pr.merged_at) continue;
      total++;
      if (String(pr.head?.ref ?? "").startsWith("zero/")) zero++;
    }
    if (prs.length < PAGE) return { zero, total };
  }
}

/** The shields.io endpoint document for the count. */
export function badge({ zero, total }) {
  return { schemaVersion: 1, label: "shipped by zero itself", message: `${zero} of ${total}`, color: "brightgreen" };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const [repo, out = "self-built.json"] = process.argv.slice(2);
  if (!repo) throw new Error("usage: node scripts/self-built.mjs <owner/repo> [output.json]");
  const counts = await countSelfBuilt(repo, process.env.GITHUB_TOKEN);
  writeFileSync(out, `${JSON.stringify(badge(counts))}\n`);
  console.log(`${counts.zero} of ${counts.total}`);
}
