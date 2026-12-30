# Tasks

## 1. Implementación

- [ ] 1.1 Create openspec/changes/zero-a7b56162/ with proposal.md, tasks.md and specs/factory-secrets/spec.md (ADDED requirements, named, Spanish prose with MUST/SHALL; mirror format of openspec/changes/zero-2ed0eea4). Run `npx openspec validate --all`.
- [ ] 1.2 In src/secrets.ts, replace the single ASSIGNMENT replace with a scan: keep the regex for key+separator, capturing the optional opening quote (`\\*["']`) separately from the value; when an opening quote exists, find the closing sequence (same escape backslashes + same quote char) with indexOf bounded to the current line (before the next \n/\r); if found, the value is everything between and, if its length >= 8, replaced with REDACTED; if not found, fall back to the current `[^\s"']{8,}` behaviour including the trailing-backslash trimming.
- [ ] 1.3 Keep linearity: memoise per closing sequence that none exists up to end of line (a later opener of the same closer would also be unclosed), and resume scanning after the replaced value so two secrets on one line work; avoid regex backtracking over the value.
- [ ] 1.4 Add tests to test/secrets.test.ts: spaces in double, single and escaped quotes; apostrophe inside double quotes; JSON serialised once and twice staying valid; two secrets on a line; unclosed quote (same line and closer on a later line); short value with spaces unchanged; unquoted value still ends at first space; 200,000-char linear case with many unclosed quotes; findSecret not rejecting. Keep literals non-credential-like (file self-check test).
- [ ] 1.5 Update the `src/secrets.ts` bullet in docs/agents/core.md to describe quoted values with spaces being hidden whole up to the matching closing quote on the same line and the unclosed fallback (docs only in that file, not AGENTS.md).
- [ ] 1.6 Run `npm run typecheck`, `npm test`, `npx openspec validate --all`.
