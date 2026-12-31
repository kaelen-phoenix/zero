# Spec Delta

## ADDED Requirements

### Requirement: Cambios de la base desde la separación original
El pedido del diagnóstico de un pull request parado SHALL listar, bajo los cambios de la rama base, los commits y archivos que entraron en la base desde el punto en que la rama se separó originalmente, incluidos los que la rama ya recibió al mezclar la base, sea o no un pull request creado por la fábrica.

#### Scenario: Base mezclada antes del diagnóstico
- **WHEN** la base agrega un archivo después de que la rama se separó, la base se mezcla en la rama con git real y se pide el diagnóstico
- **THEN** la sección de cambios de la base del texto contiene el asunto de ese commit y el nombre del archivo, y no dice (nothing new)

#### Scenario: Varias mezclas de la base
- **WHEN** la rama mezcla la base, hace un commit propio, la base avanza y se vuelve a mezclar antes del diagnóstico
- **THEN** la sección de cambios de la base contiene los archivos que entraron antes de la primera mezcla y los que entraron antes de la segunda

#### Scenario: Pull request que no creó la fábrica
- **WHEN** los commits y las mezclas de la rama tienen autor y mensajes ajenos, sin la marca zero(<trabajo>), y se pide el diagnóstico
- **THEN** la sección de cambios de la base contiene los archivos mezclados desde la separación original

#### Scenario: Base sin mezclar
- **WHEN** la base avanzó y la rama nunca la mezcló
- **THEN** la sección de cambios de la base contiene esos commits y archivos, como hasta ahora

### Requirement: Commits propios de la rama
La lista de commits de la rama en el pedido del diagnóstico MUST mostrar los commits propios del trabajo y MUST NOT mostrar los commits de la base que llegaron a la rama por una mezcla.

#### Scenario: Rama con la base mezclada
- **WHEN** se pide el diagnóstico de una rama con dos commits propios en la que se mezcló un commit nuevo de la base
- **THEN** la sección de commits de la rama contiene los dos asuntos propios y no contiene el asunto del commit de la base

### Requirement: Topes de tamaño del historial
El historial del pedido del diagnóstico MUST mantener los topes actuales: como máximo 20 commits de la rama, 20 commits de la base y 4000 caracteres de cambios de la base.

#### Scenario: Historial grande ya mezclado
- **WHEN** la rama tiene más de 20 commits propios, la base más de 20 commits nuevos con nombres de archivo largos, y la base está mezclada en la rama
- **THEN** la sección de la rama lista 20 commits como máximo y la de la base lista 20 commits como máximo y no supera los 4000 caracteres
