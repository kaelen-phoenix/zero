# Proposal

## Why

Vas a poder elegir, en el archivo de la fábrica, cómo se actualiza cada instalación: `selfUpdate: { channel: estable }` o `channel: ultimo`. - En "último" pasa lo mismo que hoy: la instalación toma todo lo que entra en la rama. - En "estable" solo pasa a versiones que vos liberaste desde la fábrica principal con `zero liberar <commit o versión>`. Ese comando publica una etiqueta `estable/...` en el repositorio de GitHub. Si en "estable" dejás la autoactualización apagada (`enabled: false`), la instalación solo mira si hay una versión nueva y te avisa, pero no se actualiza sola. Para pasar a la última versión del canal en el momento usás `zero actualizar`, el botón del panel o el chat (desde el chat remoto queda esperando tu confirmación). El cambio es el mismo seguro de hoy: espera a que no haya trabajos corriendo y vuelve atrás si algo falla. `zero status` y el panel muestran el canal, la versión que corre y si hay una versión nueva disponible. En el canal estable, la instalación ya no figura como "atrasada" solo por no tener lo último de main. Sin `channel` en el archivo, todo sigue exactamente igual que hoy. Los paquetes instalados desde git ya se pueden fijar a una etiqueta (`github:cuenta/repo#v1.2.0`) y actualizar solo cuando lo pedís (`zero package update`). Que se pasen solos cuando sale una versión estable nueva queda para un cambio posterior.

## What Changes

- Canales de actualización (estable / último), zero liberar y zero actualizar
- Supuesto: Assumption: a release is a git tag under `estable/` pushed to the install's remote, not a GitHub Release object. The tag is what `zero liberar` publishes, and a GitHub Release is left as a follow-up.
- Supuesto: Assumption: `zero liberar` runs from the main factory's install folder, which is a clone of zero's repository with push rights to `selfUpdate.remote`. Pushing a tag is an outward-facing action that the person in charge triggers explicitly.
- Supuesto: Assumption: a version argument (`1.2.0`) names a release of the current branch tip, and a commit argument becomes `estable/<short sha>`. Ordering uses tag creation date among releases that fast-forward from HEAD.
- Supuesto: Behaviour change only when `channel` is set: with `enabled: false` the daemon still fetches once a day to tell whether a version is available, and an explicit `zero actualizar` prepares and switches even with `enabled: false`. That relaxes the old 'off unless enabled' rule only for an explicit request.
- Supuesto: The switch fast-forwards the install branch to a tag commit. That commit must be a descendant of HEAD, which the selection already guarantees. If the install's branch has local commits, the existing guards report a problem.
- Supuesto: Machine memory was low during exploration: a git call failed with a paging-file error. Full-suite runs on Windows may hit timeouts or OOM unrelated to the change.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-daemon`: Canales de actualización (estable / último), zero liberar y zero actualizar

## Impact

Generado por zero para el trabajo 39d7be87.
