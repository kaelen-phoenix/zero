# Tasks

## 1. Implementación

- [ ] 1.1 Create the OpenSpec change under openspec/changes/zero-79805d41/ (proposal.md, tasks.md, specs/self-update/spec.md with the requirements above) and make `npx openspec validate --all` pass.
- [ ] 1.2 In src/format.ts add `installAdvice(r: InstallFreshness, selfUpdateEnabled: boolean): string` (Spanish, 'Corré `zero actualizar` para pasar ahora a la versión nueva'; plus 'o prendé `selfUpdate.enabled` en el archivo de la fábrica para que se actualice sola' when off; `npm run build` only when behind is 0 and staleBuild; empty when not behind). Keep installLine unchanged.
- [ ] 1.3 In src/app.ts add an optional `selfUpdateEnabled?: boolean` to FactoryStatus, set next to `install` from ctx.config.selfUpdate.enabled (line ~1047); pass it to renderBriefing as a new trailing parameter at the call at ~1188.
- [ ] 1.4 In formatStatus (src/format.ts ~731) push the advice line right after installLine.
- [ ] 1.5 In src/panel/html.ts (~448) render the advice under the install warning (escaped); make the «Actualizar ahora» form show once, next to the advice, when s.selfUpdate?.offer and commits are missing, without duplicating the existing form at ~454.
- [ ] 1.6 In src/townhall/briefing.ts (~110-113) replace the manual-steps line with the advice.
- [ ] 1.7 Add tests in test/install-freshness.test.ts for the three cases (behind with selfUpdate off, behind with selfUpdate on, only dist old) across installAdvice, formatStatus, overviewPage and the briefing; adjust existing assertions (e.g. `not.toContain("git pull")`) if needed; run npm run typecheck and npm test (including test/wording.test.ts: use 'vos', no 'owner' in shown text).
- [ ] 1.8 Document the behaviour in docs/agents/self-update.md (not AGENTS.md).
