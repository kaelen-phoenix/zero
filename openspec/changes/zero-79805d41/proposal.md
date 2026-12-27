# Proposal

## Why

Hoy `zero estado` y el panel avisan que a la instalación le faltan commits, pero no dicen qué hacer, y el resumen propone pasos a mano aunque ya existe `zero actualizar`. Con este cambio, los tres lugares (estado, panel y la sección «Instalación» del resumen) dicen lo mismo: correr `zero actualizar` para pasar ahora a la versión nueva y, si la autoactualización está apagada, prender `selfUpdate.enabled` en el archivo de la fábrica. Si lo único atrasado es la compilación (dist), se sigue indicando `npm run build`. El panel muestra el botón «Actualizar ahora» junto al aviso cuando corresponde.

## What Changes

- El aviso de instalación atrasada dice cómo ponerse al día
- Supuesto: `selfUpdateStatus` returns undefined when selfUpdate is off, so the enabled flag cannot be derived from status.selfUpdate; assumed a new optional `selfUpdateEnabled` field on FactoryStatus (and a trailing renderBriefing parameter) is the least invasive way.
- Supuesto: `zero actualizar` works even with selfUpdate off (src/cli.ts:748) but needs the daemon; the advice does not check whether the daemon runs.
- Supuesto: In the panel, `selfUpdate.offer` is only true when enabled or a channel is set, so with selfUpdate fully off the button is not shown (the POST /update route's behaviour in that case was not checked); only the text advice appears then. The request said to reuse the button 'when applicable'.
- Supuesto: With the stable channel `behind` is never set (commits are `unreleased`), so the advice there is only the `npm run build` case.
- Supuesto: The briefing no longer tells to run `zero shutdown`; `zero actualizar` is assumed to restart the factory onto the new version, to be confirmed against src/self-update.ts while building.
- Supuesto: The motivating claim about job e40bc485 (3 attempts cut at 120 min because of old code) is unverified and out of scope.
- Supuesto: Existing tests may assert the old briefing text (`git pull`, `zero shutdown`); they must be updated.

## Capabilities

### New Capabilities
- `self-update`: El aviso de instalación atrasada dice cómo ponerse al día

### Modified Capabilities

## Impact

Generado por zero para el trabajo 79805d41.
