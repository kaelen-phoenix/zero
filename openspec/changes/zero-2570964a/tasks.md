# Tasks

## 1. Implementación

- [ ] 1.1 In `src/line/unjam.ts`, add an optional `since?: string` to `Cause`, next to `seen`, with a comment: the first diagnosis of the streak, absent when the streak started before zero stored it.
- [ ] 1.2 In `src/line/unjam.ts`, make `countSeen` receive the diagnosis time and set `since` with `seen`: the current time (ISO) for a cause that is not in the earlier diagnosis, the earlier cause's `since` for one that is, and no key when the earlier one has none. Update its comment and the call in `unjamLine` (pass `now`). Do not change `UnjamOutput`: the agent never supplies this date.
- [ ] 1.3 In `src/app.ts`, add optional `seen` and `since` to `JamView` and copy them in `jamViews` only when present. Leave `remoteJams` as it is.
- [ ] 1.4 In `src/format.ts`, add the streak segment to `jamLine` between the kind and `next`, only when `seen` is 2 or more, with the local calendar date as YYYY-MM-DD, and update its doc comment. `src/report.ts` has a private `localDay` helper but already imports from `format.ts`: to avoid a circular import, do not import it from there; export one helper from `format.ts` and reuse it in `report.ts`, or keep a small local one.
- [ ] 1.5 In `test/unjam.test.ts`, add tests for `since`: new cause, streak that goes on over three diagnoses with a title that differs in case and spaces, streak that is cut, earlier diagnosis without `since`, and an older streak that is cut and starts again with a date.
- [ ] 1.6 In `test/unjam.test.ts` (`jams in sight`), add tests for `JamView` and for the text: with a date, without a date, 23:30 local time, `seen` 1 equal to the text without the data, `seen` 2 in status, panel overview and briefing, and a stuck remote session's jam without streak text. Cover the control room's jam alert there or in `test/control-room.test.ts`. Build dates with local `new Date(y, m, d, h, mi)` so the tests do not depend on the time zone.
- [ ] 1.7 Update `docs/agents/initiative.md`, where it describes `countSeen`, `jamViews` and `jamLine`: the `since` rule, older diagnoses without a date and the streak text. Do not edit AGENTS.md.
- [ ] 1.8 Make sure the OpenSpec change of this job under `openspec/changes/` has these requirements as ADDED in `production-line`, and run `npx openspec validate --all`, `npm run typecheck` and `npm test`.
