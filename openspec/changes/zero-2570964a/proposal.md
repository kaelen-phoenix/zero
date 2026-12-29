# Proposal

## Why

Cuando una traba aparece en dos revisiones seguidas o más, vas a ver desde cuándo y cuántas veces, por ejemplo: «desde el 2026-12-02, 55 revisiones seguidas». Aparece en `zero status`, en el panel, en la sala de control y en el informe de la fábrica. Así distinguís una traba que lleva semanas esperándote de una de hoy. Las trabas nuevas se ven como siempre. Las rachas que ya venían de antes, como la de Podman o Docker, muestran solo la cantidad de revisiones: zero no guardó cuándo empezaron y no inventa una fecha.

## What Changes

- Mostrar desde cuándo se repite cada traba
- Supuesto: Las rachas que ya están en curso, incluida la de Podman o Docker, no van a tener fecha hasta que se corten y empiecen de nuevo. Es lo que pide la solicitud: no inventar una fecha.
- Supuesto: «El informe» se interpreta como el informe de la fábrica (briefing), que ya usa `jamLine`. El informe mensual arma su propio texto (`jamText` en `src/report.ts`) y queda igual.
- Supuesto: La solicitud pide probar singular y plural, pero el texto solo aparece desde dos revisiones, así que siempre va en plural. El caso singular se prueba como ausencia del texto con una sola revisión.
- Supuesto: La fecha se muestra en la hora local de la máquina. Otras fechas de `src/format.ts` cortan el texto ISO en UTC, lo que de noche puede mostrar el día siguiente, y el destrabador suele correr de noche.
- Supuesto: Las revisiones no equivalen a días: también cuentan las pedidas a mano y las diurnas por pull requests bloqueados. Por eso el texto dice «revisiones».
- Supuesto: La racha depende de que el agente repita el título de la causa. Si lo cambia, el contador y la fecha empiezan de nuevo, como ya pasa hoy con `seen`.
- Supuesto: Una causa de máquina diagnosticada en varias líneas se sigue mostrando una sola vez, con la racha de la primera línea que la muestra.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Mostrar desde cuándo se repite cada traba

## Impact

Generado por zero para el trabajo 2570964a.
