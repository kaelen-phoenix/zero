# Proposal

## Why

Two fixes that unblock the person in charge. (1) The distributed factory can talk to its coordination repository again. Before, every check failed with "Invalid tree info" because zero asked GitHub to create an empty tree, which GitHub refuses. Now each record goes on a tree with one small fixed file, created once and reused. The way machines take and hand over jobs does not change, and records already written can still be read and updated. (2) `zero line pause <línea>` and `zero line resume <línea>` work again instead of printing the help and exiting with code 2. `archive`, `restore` and `remove` keep working, and a test runs the real command for each of the five subcommands.

## What Changes

- Coordination records on a tree GitHub accepts, and a single `zero line` handler
- Supuesto: Assumption: a fixed one-file tree is used rather than the tree of the default branch's commit. It needs one API call per adapter instead of several, and GitHub returns the same sha for the same content. Its file name and content are an internal detail. They are never checked out, because coordination refs are not the default branch.
- Supuesto: The fake only imitates GitHub's refusal. Nothing tests against real GitHub, and no test checks that createTree with inline `content` works on a private repository that has a first commit. The GitHub documentation says it does, but this has not been confirmed here.
- Supuesto: A repository with no commits at all still fails, because GitHub returns 409 on git data endpoints. This is already documented: coordRepoHelp and `zero repo crear --coordinacion` create a first commit.
- Supuesto: The CLI tests start a tsx process per subcommand (about 6 spawns), so they are slow. Keep them in one describe block and use a long enough timeout.
- Supuesto: `line remove` asks for confirmation when stdin is not a TTY, so the test must pass -y. archiveLine refuses a line with running jobs, so the test factory should have none.
- Supuesto: If the build reads kv in-process right after the CLI subprocess writes it, it may need a fresh store handle (openFactory) instead of the testFactory's cached ctx.store. test/interface.test.ts does read ctx.store after a spawn, so SQLite probably shows the change.

## Capabilities

### New Capabilities
- `distributed-factory`: Coordination records on a tree GitHub accepts, and a single `zero line` handler

### Modified Capabilities

## Impact

Generado por zero para el trabajo 0272c207.
