# Proposal

## Why

Vas a tener tres documentos corregidos, que ya no hablan del «turno nocturno» ni de la clave de configuración vieja, ni tienen frases rotas como «el iniciativa». La revisión de la línea de producción va a decir, para cada mejora que pedía cambios de código, si está aplicada, aplicada en parte o pendiente, y qué archivo lo muestra. Además, el control automático va a revisar toda la carpeta docs/ para que el nombre viejo no vuelva. La fábrica se comporta igual que antes y las claves viejas de configuración se siguen aceptando.

## What Changes

- Documentación de docs/ al día con la iniciativa
- Supuesto: Se asume que «en la documentación» significa docs/, README.md, README.es.md y AGENTS.md. Las claves viejas siguen siendo válidas en src/ y test/ por la migración.
- Supuesto: Además de «el iniciativa» que pide el texto, el control incluye «del/al/un iniciativa», que son el mismo error de reemplazo.
- Supuesto: Los estados se escriben en femenino (aplicada, aplicada en parte, pendiente) porque califican a «propuesta» y el documento ya usa «(aplicada)».
- Supuesto: El test de estados fija la situación actual: quien implemente una de esas propuestas tendrá que actualizar el documento y el test.
- Supuesto: Solo se revisan los puntos de la sección de propuestas con código. Las viñetas de mejoras de cada estación que quedaron sin marca no se reclasifican.
- Supuesto: test/initiative-compat.test.ts sigue mirando solo docs/agents/; no hace falta cambiarlo porque initiative-scan cubre todo docs/.
- Supuesto: No hay cambio de comportamiento, así que no se agrega documentación en docs/agents/ ni se tocan los README. test/wording.test.ts exige que el texto nuevo no use «owner» ni «el dueño» para hablar de la persona responsable.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-config`: Documentación de docs/ al día con la iniciativa

## Impact

Generado por zero para el trabajo e5004789.
