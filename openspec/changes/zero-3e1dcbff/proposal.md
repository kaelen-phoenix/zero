# Proposal

## Why

Lo que hoy se llama "turno nocturno" pasa a llamarse "iniciativa": la fábrica trabajando por iniciativa propia (explorar, proponer, construir, destrabar) frente al trabajo por pedido. Todo lo que ves en español (CLI, zero status, briefing, informes, panel, chat y herramientas MCP, README, docs) dice "iniciativa", y en inglés "initiative". El horario deja de ser el nombre del concepto: es la "ventana" en la que la fábrica puede tomar iniciativa. En la configuración, nightShift pasa a initiative, usdPerNight a usdPerInitiative y nightShiftHold a initiativeHold. Los zero.factory.yaml actuales siguen funcionando: las claves viejas se aceptan como alias y se reescriben solas con el nombre nuevo al cargar o editar el archivo; lo guardado en state.db también se migra solo. Los mensajes que viajan entre máquinas siguen entendiéndose con una máquina de versión anterior, así que podés actualizar de a una. No cambia ningún comportamiento: solo nombres, textos y migración.

## What Changes

- Renombrar "turno nocturno" / night shift a "iniciativa"
- Supuesto: Mixed-version coexistence: an old machine cannot parse source kind `initiative`, so the wire format keeps `night-shift` as a transitional constant; those constants must be exempt from the leftover-term scan. A later change can switch the wire once all machines are updated.
- Supuesto: The user said 'usdPerInitiative (o el nombre más claro)': assumed `limits.usdPerInitiative` (the limit lives under `limits`, not inside `initiative`).
- Supuesto: Hours renamed to `window` inside `initiative` (legacy `hours` accepted as alias); assumed this is what 'ventana' means for the config.
- Supuesto: The new version's factory file rewritten with new keys will fail on an old machine sharing the same file (strict schema); mitigated only by migrating on edit, not on plain load, so files are not rewritten unprompted. Machines with a shared file must update before the file is edited.
- Supuesto: A downgrade after the state.db migration would not understand `initiative` jobs/proposals; accepted as one-way migration.
- Supuesto: Historical openspec changes (archived or pending) and ADR text mention the old term; archived ones are left untouched, active ones under openspec/changes may be edited minimally. English 'midnight', 'tonight' words are not renamed.
- Supuesto: Existing data in ZERO_HOME reports/townhall posts keep old wording; only new output uses the new term. Possible interaction with test/wording.test.ts and test/docs.test.ts checks of the 'night-shift' doc filename.
- Supuesto: Previous townhall blockers (400 from API, npm ci/box failures) are environmental; the build run may need retries.

## Capabilities

### New Capabilities
- `night-shift`: Renombrar "turno nocturno" / night shift a "iniciativa"

### Modified Capabilities

## Impact

Generado por zero para el trabajo 3e1dcbff.
