# Proposal

## Why

Quien está a cargo podrá activar en una línea un agente nuevo, «ui», que corre después de build y verify y antes de review, pero solo si el cambio toca archivos de interfaz (.tsx, .vue, .css, .html y similares, o los que se indiquen). Si el cambio no toca interfaz, se salta sin gastar intentos. El agente es de solo lectura y entrega un informe validado: errores de consola, elementos que la especificación pide y no aparecen, problemas de accesibilidad y rutas de capturas guardadas en ZERO_HOME. Ese informe le llega a review como dato, marcado como contenido no confiable, igual que el chequeo de dependencias llega a security. Esta primera parte no instala ningún navegador: la imagen de la caja con Chromium y Playwright, la skill propia y el servidor de desarrollo quedan como pasos siguientes que necesitan tu aprobación explícita.

## What Changes

- Estación opcional «ui»: probar la interfaz antes de review
- Supuesto: Scope cut: the box image with Chromium/Playwright, starting the repo's dev server, the egress rule 'localhost only', the custom skill and the Lighthouse/DevTools MCP are not in this slice; without a browser the agent can only report what it can observe, so real value arrives with the follow-up.
- Supuesto: Adding a new AgentStation touches several exhaustive types (budget, skills, engine prompts); typecheck may reveal more places than listed.
- Supuesto: Assumed `stations.ui` presence enables the station and `files` globs default to common UI extensions plus src/panel/; the request's 'first trial only on zero's panel' is achievable by setting that line's globs.
- Supuesto: The ui report's baseline comparison with main (new accessibility violations) is left to the agent's own instructions in this slice, not computed by zero.
- Supuesto: The note on the deprecated @playwright/cli package is unverified; adoption must check the official repo first.
- Supuesto: Report text comes from a web note and rendered pages: treated as untrusted; the report is labelled and never given to write stations.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Estación opcional «ui»: probar la interfaz antes de review

## Impact

Generado por zero para el trabajo 715e43e7.
