# Proposal

## Why

Cuando pedís `zero liberar <commit>` sin indicar versión, zero mira la versión que declara el package.json de ese commit. Si es mayor que la última versión liberada, publica esa; si es igual o menor, sigue con el siguiente parche como hasta ahora. Antes de pedirte confirmación, el resumen avisa en castellano si la etiqueta que se va a publicar no coincide con la versión del package.json del commit, así el desajuste se ve antes de publicar una etiqueta que no se puede mover.

## What Changes

- zero liberar usa la versión de package.json cuando es mayor
- Supuesto: Existing tests use package.json 0.4.2 with tag v1.2.x, so they will now print a warning; assertions using toContain stay valid.
- Supuesto: Reading package.json with `git show` for the commit; a large or malformed file is handled by the existing try/catch.
- Supuesto: Warning wording is invented (Spanish, 'vos' voice); the 'no package.json valid' clause of the request is read as 'no warning'.
- Supuesto: Explicit-version warning is included because the request says only the warning changes for explicit versions.
- Supuesto: A declared version with a different major/minor than newest (e.g. 3.0.0 vs 0.2.3) is accepted as long as it is greater.

## Capabilities

### New Capabilities
- `self-update`: zero liberar usa la versión de package.json cuando es mayor

### Modified Capabilities

## Impact

Generado por zero para el trabajo 30c7b97c.
