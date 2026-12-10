# Tasks

## 1. Implementación

- [ ] 1.1 Check with npm view cross-spawn versions that 7.1.1 exists; otherwise pick the lowest version fixing all three advisories.
- [ ] 1.2 Note package-lock.json line ~648: @fission-ai/openspec pins cross-spawn exactly 7.0.6, and @modelcontextprotocol/sdk asks ^7.0.5. Add an "overrides": {"cross-spawn": "7.1.1"} to package.json (no existing overrides block) so the exact pin does not keep a nested vulnerable copy, then run npm install --package-lock-only (or npm install cross-spawn@7.1.1 --no-save equivalent) to regenerate the lockfile.
- [ ] 1.3 Verify every node_modules/**/cross-spawn entry in package-lock.json is the patched version and its dependencies (path-key, shebang-command, which) are consistent.
- [ ] 1.4 Run npm ci, npm run typecheck, npm test, npm run build and npx openspec validate --all.
