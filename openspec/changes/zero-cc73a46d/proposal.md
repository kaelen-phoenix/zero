# Proposal

## Why

La suite de pruebas (`npm test`) va a tardar menos en armar los repositorios git de prueba. Hoy cada prueba que necesita un repositorio lanza 4 procesos git. Con este cambio, el helper `gitRepo` arma una sola vez por archivo de pruebas cada repositorio inicial distinto, con 3 procesos git en lugar de 4. Las siguientes pruebas que piden el mismo contenido reciben una copia independiente de esa carpeta, sin lanzar git. No se borra ninguna prueba, no se relaja ninguna comprobación y los tiempos límite de vitest.config.ts siguen igual. Lo que hace la fábrica no cambia: solo cambian el helper de pruebas, sus pruebas y una línea de documentación.

## What Changes

- Faster test repositories: gitRepo built once per file set and copied
- Supuesto: Copies of a template share the same commit SHA. Before this change, two gitRepo() calls made in different seconds got different SHAs. A test that, without saying so, relied on two repositories with the same files having different commit SHAs could break. The build must find and fix any such test, for example by passing distinct files, without loosening assertions.
- Supuesto: Copied files have new mtimes and inodes compared with the index, so git re-hashes them on the first status. That keeps results correct, at a small cost the first time.
- Supuesto: Vitest with isolate:true re-evaluates test/helpers.ts for each test file, so in practice the cache is per test file, which is what the request asks for. If the pool shares module instances, the cache spans more files, which is still correct.
- Supuesto: Templates of a worker that gets killed stay in os.tmpdir() with the prefix `zero-repo-template-`. That is acceptable for temp files.
- Supuesto: The request's goal of a 30 % lower full-suite time on this machine and its list of the 10 slowest files can't be checked by an automated test. Running the full suite twice for a before-and-after measurement may not fit within one build's time limit, because a run takes 20 to 28 minutes. Verify's own run gives the 'after' number. The measurement is treated as a report, not a requirement.
- Supuesto: If the build station doesn't control the pull request body, the list of the 10 slowest tests goes in its final summary rather than the PR description.
- Supuesto: The request asks not to raise timeouts in vitest.config.ts, and this spec doesn't touch it. The existing test that pins testTimeout at 120000 still holds.

## Capabilities

### New Capabilities
- `test-suite-stability`: Faster test repositories: gitRepo built once per file set and copied

### Modified Capabilities

## Impact

Generado por zero para el trabajo cc73a46d.
