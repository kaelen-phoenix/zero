# Tasks

## 1. Implementación

- [ ] 1.1 Create test/secrets.test.ts (Vitest, ESM, imports with .js suffix) importing findSecret, redact and REDACTED from ../src/secrets.js.
- [ ] 1.2 Add a table-driven test over token shapes (sk-ant-, sk-, sk-proj-, ghp_, github_pat_, AKIA, AIza, xoxb-) building each token by concatenation/repeat with lengths meeting each regex minimum (AKIA + 16 of [0-9A-Z]; AIza + 35); assert findSecret exact value and redact inside longer text.
- [ ] 1.3 Add the PEM multi-line test, the assignment-rule tests (quoted, colon, uppercase, key and separator kept) and the negative tests (value under 8 chars, text without secrets, too-short token).
- [ ] 1.4 Run npm test -- test/secrets.test.ts, npm run typecheck and npx openspec validate --all; do not change src/ or docs.
