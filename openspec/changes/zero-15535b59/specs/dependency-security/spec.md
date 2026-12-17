# Spec Delta

## Purpose

Vite pasa de 8.3.5 a 8.3.7, la versión que corrige la alerta crítica de Dependabot #11 (un servidor de desarrollo expuesto a la red permitía ejecutar código remoto). Vite llega a zero solo como herramienta de los tests, a través de vitest. Por eso alcanza con cambiar el archivo de versiones fijadas (package-lock.json), sin tocar el código ni package.json. Los tests y la verificación de tipos tienen que seguir pasando.

## ADDED Requirements

### Requirement: vite fijado en la versión corregida
package-lock.json MUST lock node_modules/vite at version 8.3.7, with the resolved URL and integrity hash that the npm registry publishes for vite-8.3.7.tgz.

#### Scenario: versión del lockfile
- **WHEN** reading the "node_modules/vite" entry of package-lock.json
- **THEN** its version is "8.3.7" and its resolved URL ends in "vite-8.3.7.tgz"

#### Scenario: ninguna copia vulnerable
- **WHEN** running `npm ls vite --all` after `npm ci`
- **THEN** every vite listed is 8.3.7 and none is below 8.3.7

### Requirement: Sin otros cambios
The update SHALL change only package-lock.json. package.json and source, test and documentation files MUST remain unchanged, and other locked packages SHALL change only where vite 8.3.7's own dependency ranges require it.

#### Scenario: diff acotado
- **WHEN** diffing the branch against main
- **THEN** package-lock.json is the only modified file

### Requirement: Tests en verde
After the update, `npm ci`, `npm run typecheck` and `npm test` MUST succeed.

#### Scenario: suite completa
- **WHEN** running npm ci, then npm run typecheck, then npm test
- **THEN** all three exit with code 0
