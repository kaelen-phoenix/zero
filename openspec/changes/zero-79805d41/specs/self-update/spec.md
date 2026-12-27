# Spec Delta

## Purpose

Hoy `zero estado` y el panel avisan que a la instalación le faltan commits, pero no dicen qué hacer, y el resumen propone pasos a mano aunque ya existe `zero actualizar`. Con este cambio, los tres lugares (estado, panel y la sección «Instalación» del resumen) dicen lo mismo: correr `zero actualizar` para pasar ahora a la versión nueva y, si la autoactualización está apagada, prender `selfUpdate.enabled` en el archivo de la fábrica. Si lo único atrasado es la compilación (dist), se sigue indicando `npm run build`. El panel muestra el botón «Actualizar ahora» junto al aviso cuando corresponde.

## ADDED Requirements

### Requirement: Advice for missing commits with selfUpdate off
When the installed copy misses merged commits (`behind > 0`) and `selfUpdate.enabled` is off, the advice returned by the new `installAdvice` function in src/format.ts SHALL tell to run `zero actualizar` to move to the new version now AND to turn on `selfUpdate.enabled` in the factory file so it updates by itself.

#### Scenario: behind, selfUpdate off
- **WHEN** installAdvice is called with {behind: 3, staleBuild: false} and selfUpdate enabled false
- **THEN** the text contains `zero actualizar` and `selfUpdate.enabled`

### Requirement: Advice for missing commits with selfUpdate on
When the installed copy misses merged commits and `selfUpdate.enabled` is on, the advice SHALL mention `zero actualizar` and MUST NOT suggest turning on `selfUpdate.enabled`.

#### Scenario: behind, selfUpdate on
- **WHEN** installAdvice is called with {behind: 3} and selfUpdate enabled true
- **THEN** the text contains `zero actualizar` and does not contain `selfUpdate.enabled`

### Requirement: Advice for a stale build only
When the only delay is the build (`staleBuild` true and `behind` 0 or absent), the advice SHALL indicate `npm run build` and MUST NOT mention `zero actualizar`.

#### Scenario: only dist is old
- **WHEN** installAdvice is called with {behind: 0, staleBuild: true}
- **THEN** the text contains `npm run build` and not `zero actualizar`

#### Scenario: up to date
- **WHEN** installAdvice is called with an up-to-date record, one with a problem, or undefined
- **THEN** it returns an empty string

### Requirement: zero estado shows the advice
`zero estado` (formatStatus) SHALL print the advice on the line right below the «Instalación atrasada» line, only while the installation is behind.

#### Scenario: status with 2 commits behind
- **WHEN** the stored install record has behind 2 and selfUpdate is off, and formatStatus runs
- **THEN** the line after the one starting with «Instalación atrasada» contains `zero actualizar` and `selfUpdate.enabled`

#### Scenario: status up to date
- **WHEN** the record says up to date
- **THEN** the output has no advice text

### Requirement: Panel shows the advice and the update button
The panel overview SHALL show the advice (HTML-escaped) next to the install warning, and SHALL show the «Actualizar ahora» form posting to /update next to it whenever the install is behind with commits missing and the update can be asked for (`selfUpdate.offer`), without duplicating the button.

#### Scenario: panel behind, selfUpdate on
- **WHEN** overviewPage renders a status with install behind 2 and selfUpdate.offer true
- **THEN** the page contains the advice and exactly one `action="/update"` form

#### Scenario: panel behind, selfUpdate off
- **WHEN** overviewPage renders with install behind 2 and no selfUpdate offer
- **THEN** the page contains the advice including `selfUpdate.enabled`

### Requirement: Briefing uses the advice
The «## Instalación» section of the briefing SHALL use the advice in place of the manual steps (`git pull`, `npm run build` plus `zero shutdown`) whenever commits are missing; for a stale build only it SHALL keep `npm run build`.

#### Scenario: briefing behind
- **WHEN** renderBriefing gets an install record with behind 2
- **THEN** the Instalación section contains `zero actualizar` and not `git pull`

#### Scenario: briefing stable channel stale build
- **WHEN** the record is channel estable with staleBuild true
- **THEN** the section contains `npm run build` and not `git pull`

### Requirement: Status exposes whether selfUpdate is on
When `FactoryStatus.install` is set, the status SHALL also carry whether `selfUpdate.enabled` is on, read from the factory file, so every surface chooses the same advice.

#### Scenario: flag in status
- **WHEN** factoryStatus runs with install behind and selfUpdate.enabled true / false
- **THEN** the status flag is true / false respectively
