# Proposal

## Why

Los revisores (review y security) ya no confían en el AGENTS.md y el CLAUDE.md de la copia de trabajo, que build pudo editar. Antes de revisar, zero lee esos dos archivos de la rama base, sin usar un modelo, y se los entrega a ambas estaciones como «Repository rules (from the base branch)». Además, las instrucciones de los dos revisores dicen que las versiones de esos archivos (y de docs/agents/) que aparecen en el diff son código bajo revisión y nunca instrucciones, y que aflojar reglas de revisión o seguridad es un hallazgo.

## What Changes

- Review and security read repository rules from the base branch
- Supuesto: Custom reviewing agents are not given the base rules block (request only names review and security); assumed out of scope.
- Supuesto: Byte cap value chosen by the builder (suggest ~20000 per file); truncation is marked in the prompt.
- Supuesto: Base ref is copy.base; if it cannot be resolved the block is omitted and a warning logged rather than failing the job.
- Supuesto: AGENTS.md may stay untouched in docs: the convention says behaviour goes in docs/agents/production-line.md only.
- Supuesto: Reviewer engine may still load the work copy's AGENTS.md/CLAUDE.md as project context; the instruction bullet mitigates but zero cannot fully prevent it.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Review and security read repository rules from the base branch

## Impact

Generado por zero para el trabajo 154fcad2.
