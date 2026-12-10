# Proposal

## Why

El PR #360 no se funde porque un test nuevo, el de las respuestas de trabajos (test/answer.test.ts), todavía usa el nombre viejo "night-shift" como origen de un trabajo. Con el cambio, ese test usa el nombre nuevo "initiative". No cambia ningún comportamiento. Después de eso, el typecheck y los tests pasan y el #360 puede fundirse.

## What Changes

- Unblock PR #360: rename old "night-shift" source in answer tests to "initiative"
- Supuesto: The work must run on the #360 branch (zero/3e1dcbff), not on zero/ed21ef87, which equals main. If pushing there is not possible, open a new PR from a branch based on origin/zero/3e1dcbff and close #360.
- Supuesto: Main may gain more uses of the old kind before the merge, so the grep must be redone after merging main.
- Supuesto: The #360 branch's coord protocol still accepts "night-shift" on purpose, as the wire name for old machines. Do not rename it.
- Supuesto: Earlier townhall blockers show intermittent `npm test` failures and timeouts in the factory environment, which are unrelated to this change.

## Capabilities

### New Capabilities
- `initiative-rename`: Unblock PR #360: rename old "night-shift" source in answer tests to "initiative"

### Modified Capabilities

## Impact

Generado por zero para el trabajo ed21ef87.
