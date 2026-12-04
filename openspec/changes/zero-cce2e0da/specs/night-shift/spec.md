# Spec Delta

## Purpose

Hoy el turno nocturno (scout) mira cada línea entera todas las noches con el mismo pedido, así que vuelve una y otra vez a las mismas zonas. Con este cambio, cada línea guarda un registro chico. Ahí queda el foco de la última noche, dentro de una rotación fija: tests sin cubrir, rendimiento, simplificación, documentación y experiencia de uso. También quedan las rutas que tocaban las propuestas de las últimas noches. Scout recibe dos secciones nuevas: «Foco de esta noche», con el foco que le toca, y «Zonas ya revisadas», con esas rutas, que lee como datos. Los fallos y el resumen de los últimos 30 días siguen yendo antes que el foco. El foco pasa al siguiente solo cuando scout devolvió una respuesta válida. Si la línea se saltea por tener demasiadas propuestas pendientes, o si scout falla, el foco no cambia. Se documenta en docs/agents/night-shift.md y en los README, y hay tests que comprueban la rotación y el contenido del pedido.

## ADDED Requirements

### Requirement: Fixed focus rotation
The scout station SHALL use, per line, one focus from the fixed rotation `SCOUT_FOCUSES` = untested code (tests sin cubrir), performance, simplification, documentation, user experience, in that order. The first scout run of a line with no stored record MUST use the first focus, and every later run MUST use the focus after the one stored, wrapping from the last back to the first.

#### Scenario: First run uses the first focus
- **WHEN** scoutPass runs on a line that has no kv `scout-focus:<line>` record and the fake scout returns valid output
- **THEN** the scout prompt names the first focus (untested code) in its focus section

#### Scenario: Focus advances between passes
- **WHEN** scoutPass runs on the same line in three consecutive periods (for example three days), each with valid output from the fake scout
- **THEN** the three prompts name the first, second and third focus of SCOUT_FOCUSES, in that order

#### Scenario: Rotation wraps
- **WHEN** the stored record says the last focus used was the fifth (user experience) and scout runs again with valid output
- **THEN** the prompt names the first focus (untested code)

#### Scenario: Lines rotate independently
- **WHEN** one scoutPass runs on two lines, one with no record and one whose record says the last focus was performance
- **THEN** the first line's prompt names untested code and the second line's prompt names simplification

### Requirement: Focus section in the prompt
scoutLine MUST add to the prompt a section headed `## Focus for tonight` that names the focus of this run and states that failures and problems shown by the digest and the townhall take priority over the focus, and that the focus guides the rest of the proposals.

#### Scenario: Section present with priority rule
- **WHEN** scoutPass runs a line with the fake scout runner
- **THEN** the recorded prompt contains `## Focus for tonight`, the focus name, and a sentence that says the digest's failures come before the focus

#### Scenario: Digest still precedes focus
- **WHEN** the prompt is built
- **THEN** the digest section (`## Digest of the last 30 days`) appears in the prompt before `## Focus for tonight`

### Requirement: Already reviewed areas as data
scoutLine MUST add to the prompt a section headed `## Areas already reviewed` listing, newest first and deduplicated, the paths of the proposals that scout stored for that line in the last `SCOUT_NIGHTS_KEPT` (7) runs with valid output, at most `REVIEWED_PATHS_IN_PROMPT` (50) paths. The section MUST present them as data (areas to avoid revisiting unless the digest shows a problem there) and MUST show `(none)` when there are none.

#### Scenario: Paths of earlier nights appear
- **WHEN** in one period the fake scout returns an accepted proposal with paths ["src/foo.ts"], and scoutPass runs the line again in the next period
- **THEN** the second prompt's `## Areas already reviewed` section contains `src/foo.ts`

#### Scenario: Empty memory
- **WHEN** a line is scouted for the first time
- **THEN** the `## Areas already reviewed` section contains `(none)`

#### Scenario: Old nights drop out
- **WHEN** a line has been scouted with valid output in more than 7 periods, and only the first run's proposal touched `src/old.ts`
- **THEN** the prompt of the next run does not contain `src/old.ts`

#### Scenario: Rejected ideas leave no path
- **WHEN** the fake scout returns a proposal that filterProposals drops (for example one that needs new credentials) with paths ["src/secret.ts"]
- **THEN** the next period's prompt does not list `src/secret.ts` as already reviewed

### Requirement: Advance only after valid output
The per-line record (kv `scout-focus:<line>`, JSON with the last focus used and the reviewed paths of each recent run) SHALL be written only after a scout run whose agent call returned ok with valid output, including output with zero proposals. A run skipped by the pending-proposal cap, a failed agent call or a thrown error MUST leave the record unchanged.

#### Scenario: Failed run keeps the focus
- **WHEN** the fake scout fails (ok false or throws) in one period and succeeds in the next
- **THEN** both prompts name the same focus, and kv `scout-focus:<line>` is only written after the second run

#### Scenario: Pending cap keeps the focus
- **WHEN** the line is at its pending-proposal cap so scoutLine returns without calling the agent
- **THEN** kv `scout-focus:<line>` is unchanged

#### Scenario: Empty valid output advances
- **WHEN** the fake scout returns `{ proposals: [] }` in two consecutive periods
- **THEN** the second prompt names the next focus in the rotation

### Requirement: Corrupt record tolerated
A missing, unparseable or unknown-focus kv `scout-focus:<line>` value MUST NOT stop scout: it SHALL be treated as no record (first focus, no reviewed paths), and the next valid run overwrites it.

#### Scenario: Garbage in kv
- **WHEN** kv `scout-focus:<line>` holds `not json` and scoutPass runs the line
- **THEN** the agent is called, its prompt names the first focus and `(none)` as reviewed areas, and afterwards the kv holds a valid record
