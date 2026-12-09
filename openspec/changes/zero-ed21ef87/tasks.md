# Tasks

## 1. Implementación

- [ ] 1.1 Check out origin/zero/3e1dcbff (the #360 branch) and merge the current origin/main into it if it has moved. Resolve any conflicts in favour of the new name "initiative".
- [ ] 1.2 In test/answer.test.ts:88-90 change the source to `{ kind: "initiative", proposal: "p1" }` and rename the test title to "initiative job".
- [ ] 1.3 Grep src/ and test/ for `kind: "night-shift"`, `=== "night-shift"` and `decidedBy: "night-shift"` that entered after #360 opened. Convert them to "initiative", except the intentional legacy wire name in src/coord/protocol.ts (LEGACY_INITIATIVE_KIND), the migration SQL in src/state/store.ts and their tests.
- [ ] 1.4 Run `npm run typecheck`, `npm test`, `npm run build` and `npx openspec validate --all`. Push to the #360 branch so that PR can merge, which is simpler than a new PR.
