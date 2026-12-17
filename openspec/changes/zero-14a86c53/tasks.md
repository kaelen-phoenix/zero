# Tasks

## 1. Implementación

- [ ] 1.1 Run `npm install vite@8.3.7 --package-lock-only --no-save` (or `npm update vite --package-lock-only`) so only package-lock.json changes; confirm package.json is untouched and vitest's peer range (^8.0.0) is satisfied
- [ ] 1.2 Check `git diff` shows only vite and its necessary transitive entries changed
- [ ] 1.3 Run npm ls vite, npm run typecheck, npm test and npx openspec validate --all
