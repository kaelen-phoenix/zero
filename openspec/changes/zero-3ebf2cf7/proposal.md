# Proposal

## Why

Cada vez que zero llama al motor Claude, le va a pedir que no ejecute los comandos de shell que una skill puede traer incrustados (las líneas !`comando`). Hoy esos comandos corren antes de que el modelo lea la skill y se saltean los permisos de la estación. Una skill de terceros asignada a una estación de solo lectura podría usarlos para escribir o ejecutar cosas en tu máquina. Con este cambio, el motor pone un texto en lugar de cada comando y no lo ejecuta. Las skills propias de zero no usan esas líneas, así que nada deja de funcionar. Un test lo comprueba y la documentación del área de motores lo explica.

## What Changes

- Motor Claude: apagar los comandos de shell que las skills ejecutan al cargarse
- Supuesto: The behaviour of the key (commands replaced by a placeholder and not run) comes from the SDK typings' doc comment and a web-sourced note. Tests can only check what zero passes to the SDK, not that the engine honours it.
- Supuesto: Skills from third parties that rely on !`...` lines to preload context will now see a placeholder instead of the command output. They may give weaker results, but they will not fail.
- Supuesto: If the Settings type differs from what was checked (sdk.d.ts:7566 in 0.3.310), typecheck will fail. The build must not cast it away.

## Capabilities

### New Capabilities

### Modified Capabilities
- `isolation-box`: Motor Claude: apagar los comandos de shell que las skills ejecutan al cargarse

## Impact

Generado por zero para el trabajo 3ebf2cf7.
