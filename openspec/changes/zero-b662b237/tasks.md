# Tasks

## 1. Implementación

- [x] 1.1 In src/telemetry/tracer.ts, export a function (for example `deniedText(attrs: Record<string, unknown>[]): string | undefined`) with a short English doc comment. It sums the numeric `zero.engine.denied.count` values above zero, splits `zero.engine.denied.tools` on ', ', removes repeated and empty names keeping first-appearance order, and writes the singular or plural text.
- [x] 1.2 In `describe` of src/telemetry/tracer.ts, push that text for the span's own attributes right after the cost and before the skills.
- [x] 1.3 In src/app.ts, add an optional `denied?: string` to `StationView.detail` and fill it in `lineRow` from the attributes of the spans in `below`.
- [x] 1.4 In `station` of src/panel/html.ts, show `<br>` plus `esc(d.denied)` after the engine line and before the error, only when present, and mention it in the function's doc comment.
- [x] 1.5 Add tests: the text function (plural, singular, several spans, no data, count without names) and `renderTrace` with and without denials in test/state.test.ts, in the 'tracing and metrics' block; the station detail (several calls, another station unaffected, no denials, escaped name) in test/panel-line.test.ts, next to 'explains each station like `zero trace`' and with its `span` helper.
- [x] 1.6 Document the behaviour in English in docs/agents/engines.md, next to the sentence about `zero.engine.denied.count`, and add a short mention in the `/line` part of docs/agents/panel.md. Do not edit AGENTS.md.
- [x] 1.7 Run `npm run typecheck`, `npm test` and `npx openspec validate --all`.
