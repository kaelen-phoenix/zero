# Proposal

## Why

Queda escrita una regla que hasta ahora se cumplía solo porque la función no existe: ninguna estación que escribe código (build y los agentes propios de tipo build) puede recibir servidores MCP que traigan contenido remoto de terceros, como los índices de documentación alojados. Ese tipo de servicio fue el que permitió el ataque ContextCrush. Si algún día hay un índice de documentación, será local y solo para estaciones de lectura. La regla va en la decisión del ADR 0004 y, en una línea, en las convenciones de AGENTS.md. Además, la estación build recibe una instrucción nueva: antes de suponer de memoria cómo es la API de una librería, tiene que leer sus .d.ts y su README en node_modules de la copia de trabajo, que es la versión que se va a ejecutar. No se suman dependencias ni servidores.

## What Changes

- Regla escrita: sin MCP de contenido remoto en estaciones con write, y build lee los tipos de node_modules
- Supuesto: The rule is written down only: zero does not enforce it in code today, because no engine passes MCP servers to any station. If a per-station `mcp` option is added later, the enforcement has to be built then.
- Supuesto: The request comes from a web research note: the CVE and the ContextCrush incident are cited as context and were not verified. The ADR should cite them as the reason for the rule, not as confirmed facts that need more action.
- Supuesto: test/wording.test.ts scans docs: the ADR text must say 'quien está a cargo' and never 'dueño' or 'owner' in Spanish prose.
- Supuesto: Assumption: 'custom agents of type build' means `CustomAgentSchema` agents with `type: build` (access write). Conflict agents also have write access, and the wording 'any station with write access' covers them too.

## Capabilities

### New Capabilities
- `project-docs`: Regla escrita: sin MCP de contenido remoto en estaciones con write, y build lee los tipos de node_modules

### Modified Capabilities

## Impact

Generado por zero para el trabajo f30a8c28.
