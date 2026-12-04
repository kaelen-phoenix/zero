# Spec Delta

## Purpose

Queda escrita una regla que hasta ahora se cumplía solo porque la función no existe: ninguna estación que escribe código (build y los agentes propios de tipo build) puede recibir servidores MCP que traigan contenido remoto de terceros, como los índices de documentación alojados. Ese tipo de servicio fue el que permitió el ataque ContextCrush. Si algún día hay un índice de documentación, será local y solo para estaciones de lectura. La regla va en la decisión del ADR 0004 y, en una línea, en las convenciones de AGENTS.md. Además, la estación build recibe una instrucción nueva: antes de suponer de memoria cómo es la API de una librería, tiene que leer sus .d.ts y su README en node_modules de la copia de trabajo, que es la versión que se va a ejecutar. No se suman dependencias ni servidores.

## ADDED Requirements

### Requirement: El ADR 0004 prohíbe MCP de contenido remoto en estaciones con write
The `## Decisión` section of docs/adr/0004-servidores-mcp.md MUST state that no station with write access (build and custom agents of type build) receives MCP servers that bring remote third-party content, and that a documentation index, if one ever exists, SHALL be local and only for read stations.

#### Scenario: la decisión nombra la regla
- **WHEN** a test reads docs/adr/0004-servidores-mcp.md and takes the text between `## Decisión` and the next `## ` heading
- **THEN** that text contains `write`, `build`, `contenido remoto`, `terceros`, `índice de documentación`, `local` and `lectura`

#### Scenario: el ADR sigue completo
- **WHEN** the existing tests of test/adr-mcp.test.ts run
- **THEN** they all pass (header, sections, every station, catalog servers, risks, engines, own server, at least three next requests)

### Requirement: AGENTS.md tiene la regla en sus convenciones
The `## Conventions` section of AGENTS.md MUST contain exactly one line stating that write stations (build and custom build agents) never get MCP servers with remote third-party content, pointing to docs/adr/0004-servidores-mcp.md, while AGENTS.md SHALL keep its three `## ` headings and stay under 16000 bytes.

#### Scenario: una línea en las convenciones
- **WHEN** a test splits AGENTS.md on `## Conventions` and looks for lines that contain `MCP` and `write`
- **THEN** exactly one such line exists and it contains `remote`, `build` and `docs/adr/0004-servidores-mcp.md`

#### Scenario: el índice sigue corto
- **WHEN** the existing AGENTS.md tests of test/docs.test.ts and test/wording.test.ts run
- **THEN** they pass: headings are exactly Commands, Areas and Conventions, size under 16000 bytes, and no forbidden wording

### Requirement: build lee la API de las librerías en node_modules
agents/build.md MUST include one bullet telling build to read a library's `.d.ts` files and README in the work copy's `node_modules` (the version that will run) before assuming its API from memory.

#### Scenario: la viñeta existe
- **WHEN** a test reads agents/build.md and looks for a line starting with `- ` that contains `node_modules`
- **THEN** that line also contains `.d.ts`, `README` and `work copy`

#### Scenario: build conserva sus reglas
- **WHEN** the existing build test in test/agents.test.ts runs
- **THEN** agents/build.md still contains `budget`, `focused tests`, `git status` and `previous attempt`
