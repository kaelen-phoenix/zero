# Proposal

## Why

El aviso de instalación atrasada solo dice cuántos commits faltan. Ahora también dice cómo ponerse al día: `zero actualizar` y, con selfUpdate apagado, prender `selfUpdate.enabled`.

## What Changes

- `installAdvice` en `src/format.ts` arma la indicación según la instalación y la configuración.
- `zero estado`, el panel y el resumen la muestran; el estado lleva si selfUpdate está prendido.

## Capabilities

### New Capabilities
- `self-update`: indicación para ponerse al día con la instalación atrasada
