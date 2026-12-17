# Spec Delta

## Purpose

Se actualiza vite (dependencia indirecta de vitest) de 8.3.5 a 8.3.7 en package-lock.json para cerrar la alerta crítica de Dependabot #11 (GHSA-p4f5-76q4-ffq7), sin otros cambios.

## ADDED Requirements

### Requirement: vite locked at fixed version
The lockfile MUST resolve node_modules/vite to version 8.3.7 or higher, with matching resolved URL and integrity.

#### Scenario: lockfile version
- **WHEN** package-lock.json is parsed
- **THEN** packages['node_modules/vite'].version is 8.3.7 and resolved ends with vite-8.3.7.tgz

### Requirement: No other changes and suite still passes
The change MUST NOT alter package.json dependencies or other packages beyond what vite 8.3.7 requires, and the typecheck and tests SHALL pass.

#### Scenario: checks
- **WHEN** npm run typecheck and npm test run after the update
- **THEN** both succeed and git diff touches only package-lock.json
