# Spec Delta

## Purpose

Se actualiza la dependencia cross-spawn a la versión 7.1.1 en el lockfile, para que ninguna copia instalada quede en la 7.0.6 vulnerable (inyección de comandos y argumentos en Windows). No cambia ningún comportamiento de zero, y los tests y el typecheck siguen pasando.

## ADDED Requirements

### Requirement: Patched cross-spawn in lockfile
package-lock.json MUST resolve every cross-spawn entry to version 7.1.1 (or, if that does not exist on the registry, the lowest version that fixes GHSA-w3gc-668g-rf8f, GHSA-m6qr-m48x-3xhh and GHSA-ghv9-86vm-4v8m), and no entry SHALL remain at 7.0.6.

#### Scenario: lockfile versions
- **WHEN** every package entry whose path ends in node_modules/cross-spawn is read from package-lock.json
- **THEN** each has a version >= 7.1.1 (or the documented fallback) and none is 7.0.6

### Requirement: No other changes and green checks
The change SHALL touch only package-lock.json and, if needed to force the version through @fission-ai/openspec's exact pin of 7.0.6, an npm overrides entry in package.json, and typecheck, tests, build and openspec validation MUST still pass.

#### Scenario: checks pass
- **WHEN** npm ci, npm run typecheck, npm test, npm run build and npx openspec validate --all run
- **THEN** all succeed and git diff lists only package-lock.json (plus package.json overrides if used)
