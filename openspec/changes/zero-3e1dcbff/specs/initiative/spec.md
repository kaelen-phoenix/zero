# Spec Delta

## Purpose

Lo que hoy se llama "turno nocturno" pasa a llamarse "iniciativa": la fábrica trabajando por iniciativa propia (explorar, proponer, construir, destrabar) frente al trabajo por pedido. Todo lo que ves en español (CLI, zero status, briefing, informes, panel, chat y herramientas MCP, README, docs) dice "iniciativa", y en inglés "initiative". El horario deja de ser el nombre del concepto: es la "ventana" en la que la fábrica puede tomar iniciativa. En la configuración, nightShift pasa a initiative, usdPerNight a usdPerInitiative y nightShiftHold a initiativeHold. Los zero.factory.yaml actuales siguen funcionando: las claves viejas se aceptan como alias y se reescriben solas con el nombre nuevo al cargar o editar el archivo; lo guardado en state.db también se migra solo. Los mensajes que viajan entre máquinas siguen entendiéndose con una máquina de versión anterior, así que podés actualizar de a una. No cambia ningún comportamiento: solo nombres, textos y migración.

## ADDED Requirements

### Requirement: Config keys renamed
The factory file schema SHALL use `initiative` (global and per line, with `window`, `autonomy`, `maxAutoJobsPerDay`, `maxPendingProposals`) and `limits.usdPerInitiative`, and the code SHALL expose them under those names.

#### Scenario: new keys load
- **WHEN** parseFactory reads a file with `initiative: {window: '22:00-06:00', autonomy: build}` and `limits.usdPerInitiative: 2`
- **THEN** the config has initiative.window, initiative.autonomy === 'build' and limits.usdPerInitiative === 2

#### Scenario: defaults unchanged
- **WHEN** parseFactory reads a file with none of these keys
- **THEN** initiative defaults to autonomy propose, maxAutoJobsPerDay 3, maxPendingProposals 10 and usdPerInitiative defaults to 1

### Requirement: Old keys accepted as aliases
parseFactory MUST accept the legacy keys `nightShift` (global and per line), `nightShift.hours`, `limits.usdPerNight` as aliases of `initiative`, `initiative.window` and `limits.usdPerInitiative`, giving the same config as the new names.

#### Scenario: legacy file loads identically
- **WHEN** parseFactory reads a file with `nightShift: {hours: '22:00-06:00', autonomy: auto}`, a line with `nightShift: {autonomy: build}` and `limits.usdPerNight: 4`
- **THEN** the result equals that of the same file written with the new keys, with no validation error

#### Scenario: legacy off
- **WHEN** the file has `nightShift: off`
- **THEN** config.initiative === 'off'

#### Scenario: both present
- **WHEN** a file has both `nightShift` and `initiative`
- **THEN** `initiative` wins and no error is raised

### Requirement: Factory file migrates itself on edit
editFactory MUST rewrite the legacy keys to the new names in the file it writes, keeping comments and other content, and a read-only load SHALL NOT fail or require the file to be rewritten.

#### Scenario: edit rewrites keys
- **WHEN** editFactory edits any value in a file that contains `nightShift`, `hours` and `usdPerNight`
- **THEN** the written file contains `initiative`, `window` and `usdPerInitiative` and none of the old keys, comments preserved

#### Scenario: idempotent
- **WHEN** the migration runs on an already migrated file
- **THEN** the text is unchanged

### Requirement: Visible texts say initiative
Every owner-facing Spanish text (CLI, zero status, briefing section, reports, panel, chat, MCP tool descriptions, proposal issue label description and bodies, README.es.md, docs) SHALL say "iniciativa" instead of "turno nocturno", "turno noche" or "turno de noche", and English texts SHALL say "initiative" instead of "night shift"; the hours SHALL be described as the "ventana" / window.

#### Scenario: briefing section
- **WHEN** renderBriefing runs with proposals or night jobs
- **THEN** the output contains '## Iniciativa' and no 'nocturn'

#### Scenario: repo scan
- **WHEN** a test scans src/, agents/, site/, README*.md, AGENTS.md, docs/agents/ for /night[- ]?shift|turno (de )?noct|turno (de )?noche|nocturno/i
- **THEN** there are no matches except in the migration code, its tests, and the legacy wire-format constants

### Requirement: Identifiers renamed
Types, functions, proposal/job source kinds and spans that carry "night" SHALL be renamed (`NightShiftSchema`→`InitiativeSchema`, `decideNightShift`→`decideInitiative`, `nightShiftHold`→`initiativeHold`, `NightShiftReport`→`InitiativeReport`, source kind and `decidedBy` `night-shift`→`initiative`, span attribute `zero.night_shift`→`zero.initiative`), with behaviour unchanged.

#### Scenario: scout job source
- **WHEN** a scout proposal is approved
- **THEN** the job source kind is 'initiative' and its span has attribute zero.initiative true

#### Scenario: behaviour preserved
- **WHEN** the existing scout, unjam, research, reverts and priority tests run with renamed identifiers
- **THEN** they pass with the same expectations (low priority for autonomous initiative jobs, daily cap, pending cap, hold)

### Requirement: state.db migrates old records
Opening the store MUST migrate stored records that use the old name: jobs whose `source.kind` is `night-shift`, proposals whose `decided_by` is `night-shift`, and any kv or state key containing the old name, so queries by the new name find them; the migration SHALL be idempotent.

#### Scenario: old job and proposal
- **WHEN** a db holding a job with source {kind:'night-shift',proposal:'p1',autonomy:'auto'} and a proposal decided_by 'night-shift' is opened by the new Store
- **THEN** the job source kind is 'initiative', the proposal decidedBy is 'initiative', countInitiativeJobs-style daily counts include them, and a second open changes nothing

### Requirement: Coexistence on the coordination wire
Coordination records (queue source kind, spend slots, claims) MUST stay readable by a machine on the previous version: records are written with the legacy source kind `night-shift`, records with either `night-shift` or `initiative` MUST be accepted on read, and `sourceKey` SHALL give the same key for both so two machines never duplicate a job.

#### Scenario: new reads old
- **WHEN** a queue record with source kind 'night-shift' is read by the new code
- **THEN** it is accepted and mapped to kind 'initiative' locally

#### Scenario: old can read new
- **WHEN** the new code publishes an initiative job to the coordination repository
- **THEN** the record's source.kind is 'night-shift' so the previous isSource accepts it

#### Scenario: same key
- **WHEN** sourceKey is computed for {kind:'night-shift',proposal:'x'} and {kind:'initiative',proposal:'x'}
- **THEN** both return the same string, equal to the value the previous version produced

### Requirement: Docs and specs renamed
The area file `docs/agents/night-shift.md` MUST become `docs/agents/initiative.md`, with the link in AGENTS.md and every cross-link updated, README.md and README.es.md kept with the same structure and code blocks, and an OpenSpec change under `openspec/changes/` describing the rename and the compatibility aliases.

#### Scenario: docs checks
- **WHEN** test/docs.test.ts, test/wording.test.ts and test/site.test.ts run, and `npx openspec validate --all`
- **THEN** they pass; AGENTS.md links docs/agents/initiative.md and no file docs/agents/night-shift.md exists
