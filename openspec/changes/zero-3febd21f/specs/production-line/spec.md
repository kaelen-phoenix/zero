# Spec Delta

## ADDED Requirements

### Requirement: Pinned Stryker development dependencies
package.json MUST list `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` in devDependencies, both with the same exact version (no range operator), 10.1.1 or later, and package-lock.json SHALL resolve those same versions.

#### Scenario: Exact versions
- **WHEN** a test reads package.json and package-lock.json
- **THEN** both devDependencies match `^\d+\.\d+\.\d+$`, are equal, are at least 10.1.1, equal the versions of their `node_modules/@stryker-mutator/...` lock entries, and neither appears in `dependencies`

### Requirement: Stryker configuration for the factory machine
The repository MUST have a `stryker.config.json` that SHALL use the `vitest` test runner, include the `json` reporter writing `reports/mutation/mutation.json`, not enable `incremental`, and set `concurrency` to at most 2 together with explicit `timeoutMS` and `dryRunTimeoutMinutes`.

#### Scenario: Configuration values
- **WHEN** a test parses stryker.config.json
- **THEN** `testRunner` is `vitest`, `reporters` contains `json`, `jsonReporter.fileName` equals the default `report` that parseFactory gives a line with checkMutation, `incremental` is absent or false, `concurrency` is 1 or 2, `timeoutMS` is greater than 5000 and `dryRunTimeoutMinutes` is greater than 5

### Requirement: Mutation script
package.json MUST have a `mutation` script that SHALL run `stryker run`, so that `npm run mutation -- --mutate <ranges>` and `npx stryker run --mutate <ranges>` use the same configuration.

#### Scenario: Script defined
- **WHEN** a test reads the scripts of package.json
- **THEN** `scripts.mutation` is `stryker run`

### Requirement: Mutation output stays out of commits and test runs
`.gitignore` MUST ignore `reports/` and Stryker's temporary folder `.stryker-tmp/`, and the Vitest configuration SHALL exclude `.stryker-tmp/**` in addition to Vitest's default exclusions, so a sandbox left by a killed run is neither committed nor collected by `npm test`.

#### Scenario: Ignored folders
- **WHEN** a test reads the lines of .gitignore
- **THEN** they include `reports/` and `.stryker-tmp/`

#### Scenario: Leftover sandbox
- **WHEN** a test imports the default export of vitest.config.ts
- **THEN** `test.exclude` contains `.stryker-tmp/**` and every entry of `configDefaults.exclude` of vitest/config

### Requirement: Mutation ranges work in every shell
buildMutationCommand SHALL replace `{mutate}` with the comma-joined ranges without quotes when they contain only ASCII letters, digits and the characters `_ . / : , @ -`, and MUST keep the POSIX single-quoted form for any other text.

#### Scenario: Safe paths
- **WHEN** buildMutationCommand gets `npx stryker run --mutate {mutate}` and the ranges `src/a.ts:5-7` and `src/b.ts:1-1`
- **THEN** it returns `npx stryker run --mutate src/a.ts:5-7,src/b.ts:1-1`

#### Scenario: Unsafe path
- **WHEN** buildMutationCommand gets `m {mutate}` and the range `src/it's $(rm -rf /).ts:1-2`
- **THEN** it returns the same single-quoted and escaped argument as before this change

#### Scenario: Real shell of the platform
- **WHEN** a test runs, through `sh` of src/shell.ts, a command built from a small Node script that prints its last argument and the range `src/a.ts:5-7`
- **THEN** the output is exactly `src/a.ts:5-7` with no quote characters, on Windows and on POSIX

### Requirement: Activation documented in both READMEs
The `checkMutation` section of README.md and README.es.md MUST explain how to turn the check on in the zero line, with an identical yaml example, the manual `npm run mutation` command, the need for installed dependencies in the work copy and the fact that the repository does not turn it on; the documentation SHALL also describe the new quoting.

#### Scenario: Same valid example
- **WHEN** a test reads the `checkMutation` subsection of both READMEs
- **THEN** both have the same raw yaml block with a line named `zero` whose `checkMutation` is accepted by the line schema and has the command `npx stryker run --mutate {mutate}`, and both have an sh block with `npm run mutation -- --mutate`
