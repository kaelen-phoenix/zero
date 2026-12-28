# Proposal

## Why

La copia local de un trabajo que terminó otra máquina se cierra como fallada con «Lo terminó la máquina X.», y el townhall publicaba un blocker sin la causa real; el resumen del scout y unjam la contaban como falla propia.

## What Changes

- `finalizeJob` no publica `blocker` para una copia terminada en otra máquina.
- `scoutDigest` y `collectJams` ignoran esas copias.

## Capabilities

### Modified Capabilities

- distributed
