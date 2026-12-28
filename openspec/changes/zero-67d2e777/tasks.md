# Tasks

## 1. Implementación

- [ ] 1.1 Add `jobsTouchedSince(since: Date): Job[]` to Store in src/state/store.ts next to finishedSince: `SELECT * FROM jobs WHERE created_at >= ? OR finished_at >= ? OR status IN ('queued','running','waiting') ORDER BY created_at ASC, rowid ASC`, with a doc comment; add created_at/finished_at indexes in SCHEMA only if EXPLAIN shows a need (optional).
- [ ] 1.2 In controlRoomView (src/app.ts ~1699) replace `listJobs({ limit: -1 })` with `jobsTouchedSince(new Date(dayAgo))`; after computing `spans`, for each distinct span.jobId missing from `byId` call `ctx.store.getJob` and add it to `byId` only (not to the `jobs` iteration list, so created/finished events and decisions stay window-based).
- [ ] 1.3 Add tests to test/control-room.test.ts: old finished job neither appears nor is read (spy on listJobs/getJob); recent span of pre-window job keeps its line in the station event; store-level test for jobsTouchedSince including a running old job.
- [ ] 1.4 Run npm run typecheck, npm test and npx openspec validate --all; add an openspec change under openspec/changes/ and one sentence in docs/agents/panel.md (control-room bullet) saying the view reads only jobs touched in the window.
