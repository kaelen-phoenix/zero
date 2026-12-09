# Proposal

## Why

Dentro de la caja, Node imprime un aviso (UNDICI-EHPA) en cada proceso. Ese aviso rompía más de 30 tests y tapaba el error real en los fallos de setup y verify. Este cambio hace tres cosas: los tests ya no dependen del entorno de la caja, la caja silencia solo ese aviso (sin apagar los otros avisos de Node ni pisar un NODE_OPTIONS existente) y los mensajes de error de setup y verify descartan las líneas de avisos de Node antes de recortar el texto.

## What Changes

- Quitar el aviso UNDICI-EHPA dentro de la caja
- Supuesto: Tests that spawn processes with an explicit env that omits process.env would not inherit NODE_OPTIONS; the central vitest setting covers the common spread pattern, others may need fixing if they fail.
- Supuesto: The current verifying daemon still lacks the box fix, so passing relies on the vitest config setting NODE_OPTIONS, not on the new proxyEnv.
- Supuesto: Node >=22 is needed for --disable-warning in NODE_OPTIONS (repo targets Node 22).
- Supuesto: Warning-line regex could remove a legitimate output line that looks like a Node warning; limited to the `(node:N) [CODE] Warning:` shape.
- Supuesto: Setting process.env in vitest.config.ts applies to the parent run; assumed workers are forks/threads inheriting it.

## Capabilities

### New Capabilities
- `box-egress-proxy-env`: Quitar el aviso UNDICI-EHPA dentro de la caja

### Modified Capabilities

## Impact

Generado por zero para el trabajo f8643ece.
