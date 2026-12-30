# Spec Delta

## ADDED Requirements

### Requirement: Renumerar migraciones duplicadas
Cuando la base se mezcla en la rama de una solicitud de cambio y un archivo de migración que agregó la rama tiene la misma versión que uno de la base, el resolvedor de conflictos MUST renombrar el archivo de la rama a la siguiente versión libre (mismo relleno de ceros y mismo sufijo) antes de confirmar la mezcla, y MUST NOT dejar dos migraciones con la misma versión.

#### Scenario: mismo número, nombres distintos
- **WHEN** la base tiene migrations/0122_users.sql y la rama agregó migrations/0122_orders.sql, y se mezcla la base
- **THEN** el archivo de la rama pasa a migrations/0123_orders.sql con su contenido intacto y 0122_users.sql no se toca

#### Scenario: mismo nombre exacto en conflicto add/add
- **WHEN** ambos lados agregaron migrations/0122_x.sql con contenido distinto
- **THEN** la base conserva 0122_x.sql, el contenido de la rama pasa a la siguiente versión libre y no se invoca a un agente de conflictos

#### Scenario: siguiente versión libre salta ocupadas
- **WHEN** 0122 está duplicada y 0123 ya existe en la base
- **THEN** el archivo renombrado toma 0124

### Requirement: Migraciones con fecha y hora
Cuando las migraciones llevan un prefijo de marca de tiempo (14 dígitos) y una de la rama choca con una de la base, el resolvedor MUST renombrar la de la rama con una marca posterior a todas las de esa carpeta, y MUST dejar sin cambios las que no chocan.

#### Scenario: colisión de marca de tiempo
- **WHEN** la rama y la base tienen archivos 20261230101500_*.sql
- **THEN** el archivo de la rama recibe una marca mayor que la más alta de la carpeta y conserva su sufijo

#### Scenario: sin colisión
- **WHEN** las versiones de la rama no las usa ninguna migración de la base
- **THEN** no se renombra ningún archivo

### Requirement: Conflicto de migración no falla la actualización
Cuando los únicos conflictos de una mezcla son versiones de migración duplicadas, la línea MUST terminar la mezcla sin gastar un intento de build y MUST registrar un span de traza con la cantidad de migraciones renumeradas; cualquier otro conflicto MUST seguir el flujo de conflictos existente.

#### Scenario: solo migraciones
- **WHEN** una actualización choca solo en versiones de migración duplicadas
- **THEN** el trabajo sigue a verify con la mezcla confirmada, sin gastar un intento, y un span registra la cantidad

#### Scenario: conflicto mixto
- **WHEN** la mezcla también choca en un archivo que resolveSimply no puede resolver
- **THEN** las migraciones se renombran y el resto sigue el flujo del agente de conflictos
