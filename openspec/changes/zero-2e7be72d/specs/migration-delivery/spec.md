# Spec Delta

## Purpose

Vas a poder prender, línea por línea, una opción que viene apagada. Con ella, si un cambio agrega una migración de base de datos y también código que la usa, zero lo entrega en dos pull requests, en orden: 1. Primero la migración, junto con los archivos que indiques que viajan con ella (tipos generados y sus pruebas). zero comprueba que esa parte sola pase la verificación. 2. Después el resto, recién cuando la primera esté fundida y el workflow que indiques (por ejemplo «Migraciones») haya terminado bien. Si falla o tarda demasiado, zero se detiene y te avisa. Si la migración borra o cambia algo que ya existe, o zero no puede asegurar que es inofensiva, no la separa: te pregunta. Si un pull request ya abierto falla porque le falta una columna o tabla que él mismo agrega, zero no gasta un arreglo automático: te lo explica y propone separarlo. Nada depende de un proveedor de base de datos en particular. Con la opción apagada, todo sigue como hoy.

## ADDED Requirements

### Requirement: Opción por línea, apagada por defecto
El archivo de la fábrica SHALL aceptar en cada línea `migrations: { deliver: first, paths, alongside, applied: { workflows, timeoutMinutes } }`, con `paths` por defecto `["**/migrations/**/*.sql"]`, `alongside` vacío, `applied` opcional y `timeoutMinutes` 60; `migrations` MUST requerir `integrate: pull-request`, y sin la opción la entrega SHALL ser la de hoy.

#### Scenario: Valores por defecto
- **WHEN** se carga una línea con `integrate: pull-request` y `migrations: { deliver: first }`
- **THEN** la configuración es válida, con los `paths` por defecto, `alongside` vacío y sin `applied`

#### Scenario: Sin pull request
- **WHEN** se carga una línea con `migrations` e `integrate: merge`
- **THEN** la carga falla y el error nombra la línea y la clave `migrations`

#### Scenario: Apagada
- **WHEN** un trabajo de una línea sin `migrations` agrega una migración y código
- **THEN** zero abre un solo pull request y no pregunta nada sobre migraciones

### Requirement: Cuándo se separa
zero SHALL separar la entrega solo cuando el cambio de un trabajo agrega al menos un archivo que coincide con `paths` y además modifica al menos un archivo de código, entendido como cualquiera que no coincida con `paths` ni `alongside`, no sea un test, no sea un `.md` y no esté bajo `openspec/`; un trabajo que actualiza o adopta un pull request existente MUST NOT separarse.

#### Scenario: Migración y código
- **WHEN** el cambio agrega `db/migrations/002_nick.sql` y modifica `src/profile.ts`
- **THEN** la entrega se separa

#### Scenario: Solo migración
- **WHEN** el cambio agrega una migración y solo toca tests, `alongside`, `.md` u `openspec/`
- **THEN** se abre un solo pull request

#### Scenario: Actualización
- **WHEN** un trabajo que actualiza un pull request tiene migración y código
- **THEN** actualiza ese pull request y no abre otro

### Requirement: Migraciones que no se separan solas
Antes de separar, zero MUST preguntar a la persona a cargo si el cambio modifica, renombra o borra un archivo de `paths` que ya estaba en la base, o si alguna migración agregada no es SQL o tiene una sentencia fuera de esta lista: CREATE TABLE, SCHEMA, TYPE, SEQUENCE, VIEW sin OR REPLACE, EXTENSION o INDEX no único; CREATE UNIQUE INDEX, CREATE POLICY y ENABLE ROW LEVEL SECURITY solo sobre tablas creadas en el mismo cambio; ALTER TABLE ADD COLUMN que admite nulos o tiene DEFAULT, sin UNIQUE, PRIMARY KEY, REFERENCES ni CHECK; COMMENT ON; GRANT. La pregunta SHALL nombrar el archivo y el motivo; aprobarla entrega todo en un solo pull request y rechazarla o no contestarla detiene el trabajo dejando la rama.

#### Scenario: Borra una columna
- **WHEN** la migración agregada tiene `ALTER TABLE users DROP COLUMN name;` y el cambio toca código
- **THEN** el trabajo queda esperando, no se abre ningún pull request y la pregunta nombra el archivo

#### Scenario: Columna obligatoria
- **WHEN** la migración agrega una columna `NOT NULL` sin `DEFAULT`
- **THEN** zero pregunta

#### Scenario: Aditiva
- **WHEN** la migración solo agrega una columna que admite nulos, con un comentario SQL que dice `drop table`
- **THEN** zero separa sin preguntar

#### Scenario: Respuesta
- **WHEN** se aprueba la pregunta
- **THEN** zero abre un solo pull request con todo el cambio y no vuelve a preguntar

#### Scenario: Vencimiento
- **WHEN** la pregunta vence sin respuesta, aun con `approvals.onTimeout: approve`
- **THEN** el trabajo se detiene y la rama queda

### Requirement: Primer pull request
Al separar, zero SHALL abrir primero un único pull request desde la rama `zero/<id>-migracion`, que contiene la base más solo los archivos del cambio que coinciden con `paths` o `alongside`; su descripción MUST NOT cerrar el issue del trabajo, y sus commits MUST NOT llevar atribución a herramientas de IA.

#### Scenario: Contenido
- **WHEN** el cambio agrega una migración, actualiza `types.ts` (listado en `alongside`) y modifica `src/profile.ts`
- **THEN** el diff del primer pull request tiene la migración y `types.ts`, no tiene `src/profile.ts`, y no hay un segundo pull request

#### Scenario: Issue
- **WHEN** el trabajo viene de un issue de GitHub
- **THEN** el cuerpo del primer pull request lo referencia sin palabra de cierre

### Requirement: La primera parte se verifica sola
zero MUST correr los comandos `verify` de la línea sobre la primera parte sola, con el mismo aislamiento del trabajo, antes de publicarla; si fallan, SHALL no publicar nada y preguntar, con las mismas respuestas que ante una migración que no se separa sola.

#### Scenario: No compila sola
- **WHEN** `verify` pasa con todo el cambio pero falla solo con la migración y `alongside`
- **THEN** no se abre ningún pull request y la pregunta dice que la primera parte no pasa la verificación sola

### Requirement: La segunda parte espera sin ocupar la fábrica
Mientras la migración no esté confirmada, el trabajo SHALL quedar en cola retenido: no empieza, no frena a otros trabajos ni a la iniciativa, sobrevive a un reinicio, y `zero status` y el panel MUST mostrar qué espera y la URL del primer pull request.

#### Scenario: No frena
- **WHEN** hay un trabajo retenido y en la cola uno de prioridad `baja` de otra línea
- **THEN** el de prioridad baja empieza y el retenido no

#### Scenario: Visible
- **WHEN** se pide el estado
- **THEN** el trabajo aparece esperando la migración con la URL del primer pull request

### Requirement: Fusión del primer pull request
En una línea con `autoMerge`, zero SHALL fundir el primer pull request solo con todos sus checks en verde, sin conflictos y al día con la base, y solo en el head que zero verificó; sin `autoMerge` MUST esperar a que lo funda una persona. Si está atrasado, zero SHALL traer la base (renumerando una migración repetida), verificar de nuevo y subir sin forzar, como mucho 3 veces.

#### Scenario: Verde con autoMerge
- **WHEN** los checks pasan, no hay conflictos y está al día
- **THEN** zero lo funde fijando el head verificado

#### Scenario: Sin autoMerge
- **WHEN** los checks pasan en una línea sin `autoMerge`
- **THEN** zero no lo funde y el trabajo sigue esperando

#### Scenario: Atrasado
- **WHEN** la base avanzó después de abrirlo, en una línea con `autoMerge`
- **THEN** zero actualiza la rama sin force push y no lo funde hasta que los checks del head nuevo pasan

### Requirement: Confirmación de que se aplicó
Con el primer pull request fundido, zero SHALL esperar a que la última corrida de cada workflow de `applied.workflows` (por nombre o archivo) sobre el commit de la fusión termine con éxito antes de seguir; sin `applied`, la fusión alcanza.

#### Scenario: En curso
- **WHEN** se fundió y «Migraciones» sigue corriendo
- **THEN** el trabajo sigue retenido y no hay segundo pull request

#### Scenario: Éxito
- **WHEN** «Migraciones» termina en `success` sobre el commit de la fusión
- **THEN** el trabajo deja de estar retenido

#### Scenario: Sin applied
- **WHEN** la línea no declara `applied` y el primer pull request se funde
- **THEN** el trabajo deja de estar retenido

### Requirement: Si no se confirma, se detiene y avisa
zero MUST dejar de avanzar y preguntar a la persona a cargo (y avisar en el issue de origen, si lo hay) cuando un workflow de `applied` termina sin éxito, pasan `timeoutMinutes` desde la fusión sin confirmación, el primer pull request se cierra sin fundir, tiene conflictos, sus checks fallan o agota sus actualizaciones, o pasan 14 días sin fundirse; aprobar SHALL volver a mirar con un plazo nuevo y rechazar o no contestar detiene el trabajo.

#### Scenario: Workflow fallido
- **WHEN** «Migraciones» termina en `failure`
- **THEN** el trabajo queda esperando una respuesta que nombra el workflow y su URL, sin segundo pull request y sin gastar intentos

#### Scenario: Reintento
- **WHEN** se aprueba después de volver a correr el workflow con éxito
- **THEN** la segunda parte sigue

#### Scenario: Cerrado
- **WHEN** alguien cierra el primer pull request sin fundirlo
- **THEN** zero pregunta y no abre el segundo

### Requirement: Segundo pull request
Confirmada la migración, zero SHALL traer la base a la rama del trabajo, correr de nuevo verify y las revisiones sin reconstruir si pasan, y abrir el segundo pull request con el resto del cambio; el trabajo queda entregado con esa URL y MUST NOT volver a separarse.

#### Scenario: Resto del cambio
- **WHEN** la migración se confirmó y `verify` pasa
- **THEN** el segundo pull request tiene el código y no la migración en su diff, no se llamó a build y el trabajo queda `delivered` con su URL

#### Scenario: Falla tras la base
- **WHEN** `verify` falla después de traer la base
- **THEN** corre un nuevo intento de build dentro de `maxAttempts`

### Requirement: Un pull request abierto que falla por la migración
En una línea con la opción prendida, cuando los checks de un pull request fallan, el cambio agrega una migración y código, y una misma línea del log fallido nombra una tabla o columna que esa migración agrega junto a un mensaje de que no existe (por ejemplo `does not exist`, `no such column`, `Unknown column`, `could not find`, `schema cache`), zero MUST NOT gastar un arreglo automático y SHALL explicar una sola vez en el pull request, y mostrar en el estado, que conviene fundir primero la migración y después el resto.

#### Scenario: Columna que falta
- **WHEN** el PR agrega la columna `nickname` y el log dice `column users.nickname does not exist`
- **THEN** el trabajo no vuelve a la cola, el contador de arreglos no sube, hay un solo comentario que propone separar y nombra `nickname`

#### Scenario: Otra falla
- **WHEN** el log muestra una aserción fallida sin relación con la migración
- **THEN** zero intenta el arreglo automático como hoy

#### Scenario: Opción apagada
- **WHEN** la línea no tiene `migrations`
- **THEN** el comportamiento es el de hoy

### Requirement: Sin dependencia de un proveedor y documentado
El núcleo MUST NOT depender de un proveedor de base de datos, y la opción SHALL estar documentada en `README.md`, `README.es.md` y los archivos de área de `docs/agents/`.

#### Scenario: Núcleo agnóstico
- **WHEN** se corren `test/core-agnostic.test.ts` y `test/docs.test.ts`
- **THEN** pasan, y `package.json` no gana dependencias de base de datos

#### Scenario: Documentación
- **WHEN** se buscan las claves `migrations` y `deliver` en ambos README
- **THEN** aparecen en los dos con el mismo bloque de código
