# Proposal

## Why

Vite pasa de 8.3.5 a 8.3.7, la versión que corrige la alerta crítica de Dependabot #11 (un servidor de desarrollo expuesto a la red permitía ejecutar código remoto). Vite llega a zero solo como herramienta de los tests, a través de vitest. Por eso alcanza con cambiar el archivo de versiones fijadas (package-lock.json), sin tocar el código ni package.json. Los tests y la verificación de tipos tienen que seguir pasando.

## What Changes

- Actualizar vite a 8.3.7 en package-lock.json (GHSA-p4f5-76q4-ffq7)
- Supuesto: vite is not a direct dependency: vitest 5.0.5 pulls it in with peer range ^6.4.0 || ^7.0.0 || ^8.0.0. `npm install vite@8.3.7` would add it to package.json devDependencies, which goes against 'sin otros cambios'. The build must keep package.json untouched and change only the lockfile entry.
- Supuesto: vite 8.3.7 may require newer versions of its dependencies (rolldown ~1.2.x, lightningcss, postcss). Bumping those inside the lockfile is accepted as part of the update.
- Supuesto: 8.3.7 could not be checked against the registry during spec (no shell access). If it doesn't exist, the task falls back to the lowest fixed version.
- Supuesto: There is no OpenSpec change for this because it is a dependency bump with no behaviour change, and the request asks for no other changes. The capability 'dependency-security' is new and has no spec under openspec/specs/.

## Capabilities

### New Capabilities
- `dependency-security`: Actualizar vite a 8.3.7 en package-lock.json (GHSA-p4f5-76q4-ffq7)

### Modified Capabilities

## Impact

Generado por zero para el trabajo 15535b59.
