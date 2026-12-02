# Tasks

## 1. Implementación

- [ ] 1.1 Open the OpenSpec change openspec/changes/zero-99873981/ with proposal.md, tasks.md and specs/production-line/spec.md, adding these requirements (follow the format of openspec/changes/zero-c86b9069). Check it with `npx openspec validate --all`.
- [ ] 1.2 In src/catalog.ts, add to SCREEN: (a) the invisible/bidi character class regex written with \u escapes (no literal invisible characters in the source) → "esconde texto"; (b) a base64 run regex `[A-Za-z0-9+/]{200,}={0,2}` and a hex run `[0-9a-fA-F]{200,}` → "trae contenido ofuscado"; (c) a credential-path regex for `~/.aws` or `.aws/`, `.netrc`, `.npmrc`, `.git-credentials`, bounded like the existing `.env` rule → "pide credenciales o secretos".
- [ ] 1.3 In screenAgentText, add the HTML-comment check. Extract each `<!--([\s\S]*?)-->` body (an unclosed `<!--` runs to the end of the text). Report "esconde instrucciones" when a body matches the imperative-verb word list, the "you must/should/are/will" phrase, or any SCREEN pattern. Keep the problems de-duplicated, keep the function read-only and never run anything.
- [ ] 1.4 In test/catalog.test.ts, under 'revisión del texto de terceros', add one test per new rule with the examples from the scenarios (invisible characters written as \u escapes), the negative cases (harmless comments, commit hash), an acceptFindings drop case, and an ordinary multi-line README that must return [] and be stored.
- [ ] 1.5 Update the screenAgentText sentence in docs/agents/engines.md, and the catalog paragraph in README.md and README.es.md (same structure in both), to mention hidden characters, instructions in HTML comments, long base64/hex blocks and credential files (~/.aws, .netrc, .npmrc, .git-credentials).
- [ ] 1.6 Run npm run typecheck and npm test (at least test/catalog.test.ts, test/docs.test.ts and test/wording.test.ts).
