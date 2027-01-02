# Spec Delta

## ADDED Requirements

### Requirement: Sin el nombre viejo en toda la documentación
Ningún archivo bajo docs/ SHALL contener los términos del turno nocturno que detecta la expresión `OLD` de test/initiative-scan.test.ts (incluidos «turno nocturno» y «turno de noche»).

#### Scenario: Recorrido de docs/
- **WHEN** test/initiative-scan.test.ts recorre de forma recursiva todo docs/ (no solo docs/agents/), además de las raíces que ya miraba (src, agents, site, README.md, README.es.md, AGENTS.md) y con la misma lista de excepciones
- **THEN** no hay ninguna coincidencia y el test pasa

### Requirement: Sin claves viejas ni frases rotas en la documentación
La documentación (docs/, README.md, README.es.md y AGENTS.md) MUST NOT contener `usdPerNight`, `nightShift` ni un artículo masculino delante de «iniciativa» («el iniciativa», «del iniciativa», «al iniciativa», «un iniciativa»), y el test SHALL detectarlos.

#### Scenario: Documentación limpia
- **WHEN** test/initiative-scan.test.ts revisa línea por línea docs/, README.md, README.es.md y AGENTS.md sin distinguir mayúsculas en las frases
- **THEN** la lista de coincidencias (archivo:línea) está vacía

#### Scenario: El patrón detecta lo viejo
- **WHEN** el patrón nuevo se aplica a las cadenas «limits.usdPerNight», «nightShift.hours», «el iniciativa» y «del iniciativa»
- **THEN** todas coinciden, y «la iniciativa» y «limits.usdPerInitiative» no coinciden

#### Scenario: El código de migración queda afuera
- **WHEN** se ejecuta el control de claves viejas
- **THEN** no revisa src/ ni test/, así que src/config.ts sigue aceptando `nightShift` y `limits.usdPerNight` y test/config.test.ts pasa sin cambios

### Requirement: Referencias vigentes en los tres documentos
docs/revision-linea-produccion.md, docs/adr/0002-paquetes-de-agentes.md y docs/adr/0005-costos-de-ci.md SHALL usar «la iniciativa» y `limits.usdPerInitiative`, y la revisión MUST remitir a la sección «Iniciativa» de README.es.md, sin cambiar las decisiones de los ADR.

#### Scenario: La sección citada existe
- **WHEN** un test lee la referencia de la sección scout de docs/revision-linea-produccion.md
- **THEN** cita «Iniciativa», README.es.md tiene el encabezado `## Iniciativa` y la revisión ya no menciona «Turno nocturno»

#### Scenario: Clave actual en los ADR
- **WHEN** se lee la decisión 5 del ADR 0002 y el punto sobre Claude de la propuesta 6 del ADR 0005
- **THEN** ambos nombran `limits.usdPerInitiative` y el resto de la oración conserva el mismo sentido

### Requirement: Estado de cada propuesta de la revisión
Cada punto numerado de «Propuestas que requieren cambios de código» en docs/revision-linea-produccion.md SHALL indicar su estado (**aplicada**, **aplicada en parte** o **pendiente**) y MUST citar entre comillas invertidas al menos un archivo existente del repositorio que lo muestre.

#### Scenario: Estados según el código
- **WHEN** un test en test/agents.test.ts lee los cuatro puntos numerados de la sección
- **THEN** el punto 1 (presupuesto visible) figura pendiente, el 2 (aviso de intento interrumpido) aplicada en parte, el 3 (memoria del townhall para review y security) pendiente y el 4 (motivo del rechazo anterior) pendiente, y cada ruta citada existe

#### Scenario: Detalle de lo aplicado en parte
- **WHEN** se lee el punto 2
- **THEN** explica que src/line/runner.ts, cuando build se corta por tiempo fuera de una mezcla con conflictos, pide continuar desde lo que quedó, que agents/build.md pide empezar con `git status` y `git diff`, y que falta la lista de archivos modificados y el aviso explícito para los otros finales anormales

#### Scenario: La introducción no contradice los estados
- **WHEN** se lee el párrafo que abre la sección de propuestas
- **THEN** ya no afirma que ninguna de las mejoras está implementada

#### Scenario: Secciones exigidas
- **WHEN** se ejecuta test/agents.test.ts
- **THEN** cada estación con agente conserva su sección con «Hallazgos» y «Mejoras» y sigue existiendo la sección «Propuestas»
