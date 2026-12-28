# Proposal

## Why

Con `keepAwake: working`, si la sesión remota del chat está activa en esta máquina (la arrancó zero o la abriste vos y zero la vigila), la máquina se mantiene despierta y la sesión ya no se cae por inactividad. Si la sesión está apagada, trabada, caída o corre en otra máquina, no cuenta. `zero status` y el panel lo dicen con `mantiene la máquina despierta (sesión remota)`. El aviso de la sesión remota ya no te pide mantener la máquina despierta a mano cuando zero la retiene: solo avisa por la tapa en Mac y Windows. Se actualizan README.md, README.es.md y la documentación del daemon.

## What Changes

- Remote chat session counts as work for keepAwake
- Supuesto: `running` state is read from the kv of this machine; in a distributed factory the other machine's session is `elsewhere`, so only the hosting machine holds. Assumed correct per the request.
- Supuesto: Session `down` (being restarted with backoff) is not counted: request says only active state counts.
- Supuesto: KeepAwakeState gains a `remote` field; saved kv from an older daemon lacks it and is read as false.
- Supuesto: With 0 jobs and keepAwake `always`, the existing line `(0 trabajos corriendo)` is left as is, only mode working with remote changes the wording.
- Supuesto: The warning's keepsAwake flag uses config mode !== off; if the helper is unavailable (no tool, container) the warning will omit the manual advice though status shows the reason separately.
- Supuesto: Existing tests asserting the old lidWarning text may need adjusting.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-daemon`: Remote chat session counts as work for keepAwake

## Impact

Generado por zero para el trabajo 2a32eddc.
