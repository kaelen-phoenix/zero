# Spec Delta

## Purpose

El panel de control va a tener una especificación vigente en openspec/specs/control-panel/spec.md. Hoy sus reglas están repartidas en cambios sin archivar. Se archivan los dos cambios base (acceso y acciones, y origen de los pedidos) y se corrige lo que ya no coincide con el código: qué rutas no usan la sesión del panel y cómo se autentican, qué pueden ver los invitados, dónde se guarda la clave y el túnel con dirección fija. Un test corto avisa si se pierden las garantías de clave, rotación o rechazo de otros sitios. El panel funciona igual que antes, y los otros once cambios quedan para más adelante.

## ADDED Requirements

### Requirement: Especificación vigente de la capacidad del panel
El repositorio SHALL tener `openspec/specs/control-panel/spec.md` con un `## Purpose` propio que describa la capacidad y con los ocho requisitos de los dos cambios base: Panel en el navegador, Acciones desde el panel, Acceso con clave, Guarda y rotación de la clave, Acceso remoto temporal, Política de referrer same-origin, Acciones del propio panel aceptadas y Pedidos de otros sitios rechazados.

#### Scenario: Requisitos conservados
- **WHEN** un test lee `openspec/specs/control-panel/spec.md`
- **THEN** el archivo existe y contiene un encabezado `### Requirement:` con cada uno de los ocho nombres

#### Scenario: Purpose escrito
- **WHEN** un test lee la sección `## Purpose` de ese archivo
- **THEN** la sección no está vacía y no contiene `TBD` ni el texto de relleno de `openspec archive`

#### Scenario: Redacción
- **WHEN** un test busca en ese archivo la palabra que `test/wording.test.ts` prohíbe para la persona responsable
- **THEN** no la encuentra

### Requirement: Cambios base del panel archivados
Los cambios `add-control-panel` y `zero-94045c48` MUST quedar en `openspec/changes/archive/` con su contenido original y MUST NOT seguir en `openspec/changes/`.

#### Scenario: Carpetas movidas
- **WHEN** un test lista `openspec/changes` y `openspec/changes/archive`
- **THEN** ninguna de las dos carpetas está en la primera lista, y en la segunda hay una que termina en `-add-control-panel` y otra que termina en `-zero-94045c48`

#### Scenario: OpenSpec válido
- **WHEN** se corre `npx openspec validate --all`
- **THEN** termina con código 0

### Requirement: La especificación dice qué rutas no usan la sesión del panel
La especificación del panel MUST limitar la exigencia de sesión a las páginas y acciones del panel y MUST nombrar las rutas que se atienden sin ella y con qué se autentican: `POST /login` con una clave; `/mcp` con un token Bearer del chat remoto; los metadatos `/.well-known/oauth-*` y `/oauth/register`, `/oauth/token` y `/oauth/revoke` según el protocolo OAuth; y `POST /peer` con la firma de la clave de la fábrica. También MUST decir que `/oauth/authorize` sí exige la sesión de la persona responsable.

#### Scenario: Rutas nombradas
- **WHEN** un test lee los requisitos de acceso de `openspec/specs/control-panel/spec.md`
- **THEN** encuentra `/login`, `/mcp`, `/oauth/authorize`, `/oauth/token`, `/.well-known/oauth-` y `/peer`, junto con `Bearer` y `ZERO_FACTORY_KEY`

#### Scenario: Sin la afirmación vieja
- **WHEN** un test busca en ese archivo `Toda página y toda acción del panel MUST exigir una sesión válida`
- **THEN** no la encuentra

### Requirement: La especificación describe el acceso limitado de los invitados
La especificación del panel MUST tener un requisito sobre los invitados que diga que entran con su propia clave, que solo alcanzan lo que se les dio, que cualquier otra ruta del panel responde 404 y que rotar la clave del panel no corta sus sesiones.

#### Scenario: Requisito de invitados
- **WHEN** un test lee `openspec/specs/control-panel/spec.md`
- **THEN** hay un requisito llamado `Acceso limitado de los invitados` cuyo texto o escenarios contienen `404` y `zero panel rotate`

### Requirement: La especificación describe el túnel temporal y el túnel con nombre
La especificación del panel MUST describir, además del túnel temporal, el túnel con nombre que se usa cuando están `panel.tunnel.hostname` y el secreto `CLOUDFLARE_TUNNEL_TOKEN`, y MUST decir que sin el token se usa el temporal.

#### Scenario: Los dos túneles
- **WHEN** un test lee `openspec/specs/control-panel/spec.md`
- **THEN** contiene el requisito `Acceso remoto temporal` y otro llamado `Dirección fija con un túnel con nombre`, que menciona `panel.tunnel.hostname` y `CLOUDFLARE_TUNNEL_TOKEN`

### Requirement: La especificación describe la guarda real de la clave
La especificación del panel MUST decir que zero guarda la clave en el llavero del sistema o, dentro de un contenedor, en el almacén cifrado del volumen, que nunca la escribe en texto plano ni en registros, y que después de `zero panel rotate` las sesiones anteriores de la persona responsable dejan de servir en 10 segundos como máximo.

#### Scenario: Guarda y rotación
- **WHEN** un test lee el requisito `Guarda y rotación de la clave`
- **THEN** contiene `llavero`, `contenedor`, `zero panel rotate` y `10 segundos`
