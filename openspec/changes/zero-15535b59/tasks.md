# Tasks

## 1. Implementación

- [ ] 1.1 Run `npm view vite@8.3.7 version` to confirm the version exists. If it doesn't, use the lowest published 8.3.x that is >= 8.3.7.
- [ ] 1.2 Run `npm install vite@8.3.7 --package-lock-only --save=false` to update only the lockfile, or `npm update vite` if vitest's ^8.0.0 range resolves to 8.3.7. Do not add vite to package.json. If npm adds it, revert package.json and update the transitive entry with `npm install --package-lock-only` so that the node_modules/vite entry is 8.3.7.
- [ ] 1.3 Check that the node_modules/vite entry in package-lock.json is 8.3.7 with a registry resolved URL and an integrity hash. Check that `git diff --stat` shows only package-lock.json and that any other changed entries are vite's own dependencies (rolldown, lightningcss, postcss, picomatch, tinyglobby) required by its ranges.
- [ ] 1.4 Run `npm ci`, `npm ls vite --all`, `npm run typecheck` and `npm test`, and confirm that all pass.
