# Proposal

## Why

Antes de dejar parado un pull request, la fábrica pide un diagnóstico. Hoy, si la rama ya recibió los cambios de la rama principal (que es lo habitual), ese diagnóstico casi siempre lee que en la base «no hay nada nuevo». Así se le escapan causas como un número de migración repetido o una columna nueva. Con este cambio vas a tener un diagnóstico que mira todo lo que entró en la base desde que la rama se separó originalmente, aunque después la base se haya mezclado una o varias veces. Funciona también con pull requests que no creó la fábrica. La lista de commits de la rama sigue mostrando solo los propios del trabajo. El tamaño máximo del texto no cambia, y las protecciones tampoco: nada se funde con checks en rojo ni se tocan rutas protegidas.

## What Changes

- El diagnóstico ve los cambios de la base aunque ya esté mezclada en la rama
- Supuesto: El punto de separación se calcula del historial y no se guarda al crear la rama: así sirve también para pull requests ajenos y para trabajos ya en curso.
- Supuesto: Si alguien armó la rama mezclando al revés (la rama dentro de la base, con un commit de la base como primer padre), la cadena de primeros padres puede dar un punto más nuevo que la separación real. Es un caso raro y no se cubre.
- Supuesto: Si una parte anterior de la misma rama ya se fundió en la base, «desde la separación» se cuenta desde los commits que todavía no están en la base.
- Supuesto: La lista de la rama conserva los commits de mezcla hechos en la propia rama (por ejemplo «mezcla de origin/main»), porque son parte del trabajo y pueden traer resoluciones de conflictos; lo que no aparece son los commits que vinieron de la base.
- Supuesto: Con los topes actuales (20 commits, 4000 caracteres, los más nuevos primero), en una base muy activa un cambio viejo puede quedar fuera del texto. Los commits de mezcla de la base ocupan lugar en ese tope sin mostrar archivos.
- Supuesto: La prueba nueva tiene que comparar por sección del texto: buscar el archivo en todo el prompt podría dar por buena una coincidencia que venga de otra parte.
- Supuesto: No cambian las reglas de fusión, las rutas protegidas ni lo que se publica en GitHub; el historial sigue pasando por `scrubLocal` y marcado como datos.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: El diagnóstico ve los cambios de la base aunque ya esté mezclada en la rama

## Impact

Generado por zero para el trabajo d5bfadbb.
