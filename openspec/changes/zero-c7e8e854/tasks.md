# Tasks

## 1. Implementación

- [ ] 1.1 Create openspec/changes/zero-c7e8e854/ with proposal.md, tasks.md and specs/factory-secrets/spec.md (Spanish prose, MUST/SHALL) following existing changes
- [ ] 1.2 Append one bullet/paragraph to docs/agents/core.md (English, same style as the other bullets) covering recognised shapes, reject vs redact with callers, and last-resort/PATTERNS; write third-person wording as 'the person in charge' if needed, not 'owner'
- [ ] 1.3 Optionally add a small assertion to test/docs.test.ts that core.md names src/secrets.ts, findSecret, redact and PATTERNS
- [ ] 1.4 Run npm run typecheck, npm test and npx openspec validate --all
