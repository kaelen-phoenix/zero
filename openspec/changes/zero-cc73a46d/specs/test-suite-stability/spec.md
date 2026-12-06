# Spec Delta

## Purpose

La suite de pruebas (`npm test`) va a tardar menos en armar los repositorios git de prueba. Hoy cada prueba que necesita un repositorio lanza 4 procesos git. Con este cambio, el helper `gitRepo` arma una sola vez por archivo de pruebas cada repositorio inicial distinto, con 3 procesos git en lugar de 4. Las siguientes pruebas que piden el mismo contenido reciben una copia independiente de esa carpeta, sin lanzar git. No se borra ninguna prueba, no se relaja ninguna comprobación y los tiempos límite de vitest.config.ts siguen igual. Lo que hace la fábrica no cambia: solo cambian el helper de pruebas, sus pruebas y una línea de documentación.

## ADDED Requirements

### Requirement: gitRepo keeps its contract
gitRepo(files) MUST return a new folder that is a git repository on branch `main` with exactly one commit whose message is `init`, containing exactly the given files (default `README.md` with `# demo\n`), with a clean working tree and `core.autocrlf` set to `false` in the repository's local config.

#### Scenario: Default repository
- **WHEN** gitRepo() is called
- **THEN** `git rev-parse --abbrev-ref HEAD` is `main`, `git rev-list --count HEAD` is `1`, `git log -1 --format=%s` is `init`, `git status --porcelain` is empty, `git config --local core.autocrlf` is `false` and README.md holds `# demo\n`

#### Scenario: Custom files with nested paths
- **WHEN** gitRepo({ 'a.txt': 'a', 'src/b.ts': 'b' }) is called
- **THEN** `git ls-files` lists exactly `a.txt` and `src/b.ts` and both files hold the given contents

#### Scenario: Second call of the same files still meets the contract
- **WHEN** gitRepo() is called twice in the same test
- **THEN** both repositories meet every check of the default scenario, and `git status --porcelain` is empty in the second one

### Requirement: Each file set is built with git at most once per worker module instance
gitRepo MUST create a repository with git processes at most once for each distinct file set (same paths and contents) within a loaded instance of test/helpers.ts. A later call with an equal file set SHALL copy that template into a new temp folder without spawning git. The first build SHALL spawn at most 3 git processes (init, add, commit). test/helpers.ts MUST export `gitRepoStats()`, which returns `{ built, copied }` counts so tests can check this.

#### Scenario: Same files are copied
- **WHEN** gitRepoStats() is read, then gitRepo({ 'x.txt': 'unique-1' }) is called twice
- **THEN** `built` grew by 1 and `copied` grew by 1, and the two returned paths are different folders

#### Scenario: Different contents are built separately
- **WHEN** gitRepo({ 'x.txt': 'unique-2' }) and gitRepo({ 'x.txt': 'unique-3' }) are called
- **THEN** `built` grew by 2 and each repository holds its own contents

#### Scenario: Key order does not matter
- **WHEN** gitRepo({ 'a': '1', 'b': '2' }) and then gitRepo({ 'b': '2', 'a': '1' }) are called with contents unique to the test
- **THEN** `built` grew by 1 and `copied` grew by 1

### Requirement: Copies are independent
A repository returned by gitRepo MUST be independent of the template and of every other copy: commits, file edits, branch changes and config changes in one SHALL NOT appear in any other repository that gitRepo returned before or after. cleanup() SHALL remove the returned repository and SHALL NOT remove the template.

#### Scenario: A commit in one copy stays there
- **WHEN** two repositories are created with the same files, a new file is committed in the first, and then a third repository with the same files is created
- **THEN** the second and third repositories have 1 commit each, do not contain the new file and have an empty `git status --porcelain`

#### Scenario: cleanup keeps the template
- **WHEN** gitRepo() is called, cleanup() runs, and gitRepo() is called again in the same file
- **THEN** the first folder no longer exists, `copied` grew on the second call and the second repository meets the default contract
