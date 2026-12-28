# Proposal

## Why

Vas a recibir un pull request nuevo, hecho sobre la versión actual de main, con todo lo que aportaba el PR 394: cuando Claude no puede usar una herramienta por falta de permiso, zero lo anota en la traza de esa llamada y, si el intento de build falla, se lo avisa al siguiente con «Se te negaron estas herramientas: …». Se conserva lo que main sumó mientras tanto: el aviso de motor desactualizado, las estaciones nuevas y los tests ya arreglados. El PR 394 no se modifica, porque la estación que escribe código no puede mezclar ni subir cambios a la rama de otro trabajo. Cuando el nuevo esté integrado, podés cerrar el 394 sin perder nada de su código.

## What Changes

- Llevar a main el registro de herramientas negadas del PR 394, sin conflictos
- Supuesto: Interpretation: the request asks to merge main into zero/38b788e2, but build may not merge, commit or push, and each job delivers its own branch. The same resolved result is delivered as a new pull request from this job's branch. PR 394 stays open and in conflict until someone closes it.
- Supuesto: Until PR 394 is closed, zero may try again to resolve it or keep reporting it as blocked. If it were integrated first, this job would have nothing left to add.
- Supuesto: The folder openspec/changes/zero-38b788e2 is not copied: this job's own OpenSpec change carries the same requirements, and two changes adding the same requirement names to factory-observability would clash when archived. The original proposal's text stays only in PR 394.
- Supuesto: The conflicts were deduced by comparing both diffs; the merge was not simulated and no test was run in this read-only station.
- Supuesto: The local branch zero/38b788e2 is at ade8900, behind origin/zero/38b788e2 at f8c50e6. The reference is f8c50e6, not the local branch.
- Supuesto: Only the build call's denials reach the retry feedback. Denials of custom writer agents appear only on their spans, as in PR 394.
- Supuesto: Only the Claude adapter fills `denied`; other engines leave it out, as in PR 394.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-observability`: Llevar a main el registro de herramientas negadas del PR 394, sin conflictos

## Impact

Generado por zero para el trabajo 3d6d5dd4.
