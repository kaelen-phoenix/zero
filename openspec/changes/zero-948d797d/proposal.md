# Proposal

## Why

Las corridas largas de Claude (build, unjam) ya no dependen de la versión instalada ni del .claude/settings.json del repositorio para decidir cuándo se resume la conversación: zero fija la ventana de auto-compactación en 1.000.000 de tokens, y ni la máquina ni el repositorio pueden cambiarla. Además, si el motor llega a compactar la conversación, la traza de la estación lo muestra: cuántas veces ocurrió y cuántos tokens tenía la conversación antes de la última compactación. Así una falla por pérdida de contexto ya no parece un simple reintento fallido.

## What Changes

- Claude engine: pin the auto-compaction window and record compactions in the span
- Supuesto: The exact env var name and value semantics come from a web-sourced note; the SDK typings in node_modules do not confirm CLAUDE_CODE_AUTO_COMPACT_WINDOW. Assumption: a plain integer string is accepted and capped to the model's maximum. If the installed version ignores it, behaviour is simply unchanged.
- Supuesto: 1000000 is the value chosen (the previous default per the note); smaller-context models are clamped by the engine, so nothing is lost.
- Supuesto: The repository's settings.json autoCompactWindow is assumed lower in precedence than the env var; this cannot be tested without a real model, so only the options are asserted.
- Supuesto: Existing tests use toEqual on cut results, so `compactions` must be omitted when the count is 0.
- Supuesto: Only the last compaction's pre_tokens/trigger are exposed; the trigger is not a span attribute (kept in the result only) to match the requested attribute names.
- Supuesto: The new SDK field names (compact_metadata.pre_tokens, trigger) were checked in sdk.d.ts for the installed SDK version; older SDKs lacking them would just yield no count.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-observability`: Claude engine: pin the auto-compaction window and record compactions in the span

## Impact

Generado por zero para el trabajo 948d797d.
