# Tasks

## 1. Implementación

- [x] 1.1 Create openspec/changes/readme-first-impression/ (proposal, tasks, delta spec for project-site) following existing changes' format.
- [x] 1.2 Add scripts/self-built.mjs (Node built-ins only, exported function taking an injected fetch, paginating /repos/{repo}/pulls?state=closed, counting merged and merged with head.ref starting 'zero/') and a Vitest test test/self-built.test.ts with a fake paginated API.
- [x] 1.3 Add scripts/self-built.workflow.yml (template; .github/** is protected, the person in charge copies it to .github/workflows/self-built.yml): weekly cron + workflow_dispatch, permissions contents: write, runs the script with GITHUB_TOKEN, commits the endpoint JSON (self-built.json) to a 'badges' branch (create it as orphan if missing). Add a workflow-shape test.
- [x] 1.4 Add docs/demo/zero.tape (vhs: Output docs/demo/zero.gif, request, status, merged PR; 30–60 s) and docs/demo/README.md with record instructions (manual `vhs docs/demo/zero.tape`; optional workflow_dispatch-only workflow, not in ci.yml); add a tape test for timing and content.
- [x] 1.5 Rewrite the top of README.md: definition line, contrast with interactive-session tools, clients and engines in plural, proof badge/line (shields endpoint pointing at the badges-branch JSON plus link to the GitHub PR search), and the GIF placeholder; mirror in README.es.md with identical code blocks and heading levels.
- [x] 1.6 Add 'Why it's safe to leave it running' and 'Try it in 5 minutes' sections to README.md and README.es.md (same heading levels/order, identical sh blocks, links to existing long-section anchors: Isolation box, Internet egress, What stays on your machine, Autonomy levels, Several machines, etc.). Verify the sample-project commands by running them locally against a built zero where possible.
- [x] 1.7 Adjust test/docs.test.ts: allow the raw.githubusercontent.com/kaelen-phoenix/zero badge URL in the 'no Kaelen mention' scan (alongside the github.com one), and add README tests for first-screen content, proof link, GIF placeholder, safe section anchors and 'Try it' commands existing in src/cli.ts usage.
- [x] 1.8 Update site/index.html and site/main.js (es/en) hero/synopsis with the definition, contrast and plural clients/engines, without new sections, ids, external resources or metrics; run test/site.test.ts.
- [x] 1.9 Document the workflow, script, badges branch and demo tape in docs/agents/site.md (not AGENTS.md); run npm run typecheck, npm test, npm run build and npx openspec validate --all.
