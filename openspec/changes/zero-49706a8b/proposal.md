# Proposal

## Why

Before zero adds an agent from the catalog to a line, it checks the agent's name, description and instructions again with the same filter used when the entry was first saved. If the text fails, zero stops with a message in Spanish that lists the problems, and it writes nothing: no instructions file, no factory-file change, no credit. This covers entries saved before the newer filter rules, which until now were never checked again. The filter also gains a new rule: text that carries an inline shell command written as !`command` is flagged with the reason "ejecuta comandos al cargarse", because some agents run that kind of line in the shell as soon as they load the text. The README in both languages and the area doc are updated to match.

## What Changes

- Re-screen catalog entries when they are added, and flag inline shell commands (!`...`)
- Supuesto: The !`...` pattern could flag legitimate text that puts `!` right before inline code (e.g. "Done!`x`"). This is rare and accepted, since the filter already leans toward rejecting.
- Supuesto: Assumption: the re-screen covers name, description and instructions as requested, not `gap`. The gap is not written to the instructions file.
- Supuesto: Entries already in the catalog that fail the new screen stay listed or proposed, but they can no longer be added. Their status is not changed automatically.
- Supuesto: The existing SCREEN regex for invisible characters and some older tests contain literal invisible characters. New code and tests must use \u escapes, and the build should not reformat the existing ones.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Re-screen catalog entries when they are added, and flag inline shell commands (!`...`)

## Impact

Generado por zero para el trabajo 49706a8b.
