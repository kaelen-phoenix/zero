# Proposal

## Why

Claude Code descarga del servidor de Anthropic "feature flags": interruptores que pueden cambiar cómo se comporta el motor de un día para el otro, aunque la versión instalada no cambie. Con este cambio, zero arranca cada llamada al motor Claude con esos interruptores remotos apagados. Así el comportamiento depende solo de la versión instalada, y las protecciones de las estaciones de solo lectura (las herramientas que se les quitan) no cambian sin que zero se entere. Se pierden funciones como Remote Control o la compactación en reposo, que no sirven cuando el motor corre sin pantalla. Un test lo comprueba y la documentación del área de motores lo explica.

## What Changes

- Motor Claude: apagar los feature flags remotos
- Supuesto: Both variable names and their version ranges come from a web-sourced note (Claude Code docs and changelog v2.1.319). The factory cannot check them without a model, so the test only covers what zero passes to the SDK, not what the engine does with it. An unknown variable is ignored, so the change is harmless if a name is wrong.
- Supuesto: Turning off remote flags can also turn off server-side fixes or features that the installed version only enables through a flag. Behaviour then sticks to the version's defaults, which is the goal.
- Supuesto: Inside the box the engine may get its environment from somewhere else (src/box). This change only covers claudeOptions. If the box builds the Claude process's environment some other way, the variables may need to be added there as well (left as a follow-up to check).

## Capabilities

### New Capabilities

### Modified Capabilities
- `isolation-box`: Motor Claude: apagar los feature flags remotos

## Impact

Generado por zero para el trabajo dc99e4f8.
