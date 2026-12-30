# Spec Delta

## ADDED Requirements

### Requirement: protectedApprovals por línea
El archivo de la fábrica MUST aceptar una lista opcional `protectedApprovals` de globs en cada línea (vacía por defecto), y verify MUST tratar como aprobada, sin preguntar, una ruta protegida que coincida con alguno.

#### Scenario: ruta aprobada de antemano
- **WHEN** una línea tiene protectedApprovals ['.github/workflows/**'] y el cambio toca .github/workflows/ci.yml
- **THEN** no se pregunta por rutas protegidas y el trabajo sigue a review

### Requirement: Registro de las aprobaciones permanentes
Cada ruta aprobada por `protectedApprovals` MUST quedar en un atributo de un span y en el informe del trabajo, con la línea, el glob y las rutas.

#### Scenario: traza e informe
- **WHEN** un trabajo termina tras aprobar .github/workflows/ci.yml por un glob
- **THEN** un span lleva las rutas y el glob, y el informe las lista

### Requirement: Solo la persona responsable lo define
El sistema MUST NOT ofrecer ninguna herramienta del chat o MCP que cambie `protectedApprovals`; solo se edita en el archivo de la fábrica o con `zero line protegidas`.

#### Scenario: herramientas del chat
- **WHEN** se inspecciona la lista de herramientas del servidor MCP
- **THEN** ninguna acepta protectedApprovals
