# Spec Delta

## Purpose

Cuando varias máquinas trabajan como una sola fábrica, cada una sube el avance de sus trabajos para que otra pueda seguirlos. Hoy ese avance va siempre al remoto llamado `origin`, aunque hayas configurado otro para la línea. Por eso puede no subirse nunca o terminar en un repositorio equivocado, como un fork. Con este cambio, el avance se sube y se retoma por el remoto que configuraste en la línea, y los avisos del registro dicen cuál es. La protección contra pisar cambios ajenos también mira ese remoto. Si tu línea usa `origin`, que es el valor por defecto, no cambia nada.

## ADDED Requirements

### Requirement: Subir el avance por el remoto de la línea
Al subir el avance de un trabajo, zero SHALL comprobar y usar para el push solo el remoto configurado en la línea (`line.remote`), sin leer ni modificar ningún otro remoto del repositorio.

#### Scenario: Línea sin origin
- **WHEN** el daemon corre un trabajo de una línea con `remote: upstream`, cuyo repositorio tiene `upstream` y no tiene `origin`
- **THEN** la rama del trabajo queda en `upstream` en el sha que figura en `progress/<trabajo>` y en `coord:pushed:<trabajo>`

#### Scenario: Origin es otro repositorio
- **WHEN** la línea tiene `remote: upstream`, `origin` apunta a otro repositorio bare y se sube el avance
- **THEN** la rama existe en `upstream` y todas las referencias de `origin` son las mismas que antes

#### Scenario: Remoto por defecto
- **WHEN** la línea no configura `remote` y su repositorio tiene `origin`
- **THEN** la rama y `progress/<trabajo>` se suben por `origin`, como hasta ahora

### Requirement: Retomar el avance por el remoto de la línea
Al retomar un trabajo de otra máquina, zero SHALL leer la punta de la rama y traerla desde el remoto configurado en la línea (`line.remote`), y dejar el trabajo en el checkpoint subido.

#### Scenario: Otra máquina sigue en el mismo checkpoint
- **WHEN** la máquina A subió por `upstream` una etapa verificada, su claim venció y el daemon de la máquina B, con `remote: upstream` y sin `origin`, toma el trabajo
- **THEN** B no repite la especificación ni esa etapa, su construcción empieza en el sha que subió A y el trabajo termina entregado

#### Scenario: Origin tiene otra rama con el mismo nombre
- **WHEN** B retoma con `remote: upstream` y `origin` es otro repositorio que tiene una rama con el mismo nombre en otro commit
- **THEN** la rama local queda en el sha de `progress/<trabajo>` y `coord:pushed:<trabajo>` es la punta de la rama en `upstream`

### Requirement: Actualizar un pull request mirando el remoto de la línea
Al subir el avance de un trabajo con marca `pr-refresh`, zero SHALL leer la punta de la rama en el remoto configurado en la línea y decidir solo con ella si puede subir.

#### Scenario: La punta en el remoto de la línea es la conocida
- **WHEN** la rama está en `upstream` en el `head` de la marca, `origin` es otro repositorio que tiene esa rama en un commit ajeno, y se sube un commit nuevo
- **THEN** el resultado es `pushed`, `upstream` queda en el commit nuevo y la rama de `origin` no se mueve

#### Scenario: Commit ajeno en el remoto de la línea
- **WHEN** la rama en `upstream` está en un commit ajeno y en `origin` está en el `head` de la marca
- **THEN** el resultado es `lost`, y no se mueven la rama de `upstream`, la de `origin` ni `coord:pushed:<trabajo>`

### Requirement: Los avisos nombran el remoto configurado
Los avisos del log por un remoto que falta, que no se puede leer, que rechaza el push o del que no se puede traer la rama, al subir o retomar el avance, MUST incluir el nombre del remoto configurado en la línea.

#### Scenario: Falta el remoto configurado
- **WHEN** la línea tiene `remote: upstream`, su repositorio solo tiene `origin` y se sube el avance
- **THEN** el resultado es `skipped`, se registra un aviso cuyo campo `remote` es `upstream`, y la rama no aparece en `origin`

#### Scenario: No se puede leer el remoto al actualizar un pull request
- **WHEN** el trabajo tiene marca `pr-refresh` y `upstream` apunta a una ruta que no existe
- **THEN** el resultado es `skipped` y se registra un aviso cuyo campo `remote` es `upstream`
