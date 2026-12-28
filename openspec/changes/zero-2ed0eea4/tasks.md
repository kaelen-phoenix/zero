# Tasks

## 1. Implementación

- [ ] 1.1 Create test/secrets.test.ts (Vitest, ESM, `import { findSecret, REDACTED, redact } from "../src/secrets.js"`, code and comments in English) with a table-driven case per single-line shape: sk-ant-, sk-, sk-proj-, ghp_, github_pat_, AKIA (+16), AIza (+35), IGAA, EAA and xoxb-. Build each value from parts, e.g. `"AKIA" + "X".repeat(16)`, and assert the exact findSecret result and the exact redact output. Use neutral surrounding words, never `token: <credential>`, because the assignment rule would hide a broken pattern.
- [ ] 1.2 Add the multi-line PEM cases (`PRIVATE KEY` and `RSA PRIVATE KEY`) with text before and after, building the BEGIN and END markers from parts, and assert the exact output.
- [ ] 1.3 Add the assignment cases: `api_key="..."`, `token: ...` and `PASSWORD=...` inside longer text, plus the 8-character boundary, asserting that key, separator and quotes are kept.
- [ ] 1.4 Add the unchanged cases: 7-character values with and without quotes, and a sentence without secrets; assert that redact returns the input and findSecret returns undefined.
- [ ] 1.5 Add a test that reads its own source file (through `import.meta.url`) and asserts that findSecret returns undefined for it.
- [ ] 1.6 Run `npm run typecheck`, `npx vitest run test/secrets.test.ts` and `npm test`; confirm that nothing under src/ changed.
