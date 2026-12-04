# Proposal

## Why

The spec station gets a fixed self-review step before it hands in its specification. It goes through scope, terminology, edge cases, non-functional requirements and integrations. It checks that every requirement has a task and every task serves a requirement. It also flags vague requirements and clashes with the repository's rules, and moves anything that enlarges the change to follow-up work. Zero also stops accepting, without using a model, specifications with a scenario whose "when" or "then" is empty, with a blank task, or with no tasks at all. When that happens the station has to try again before a build is paid for. This should cut down on build attempts that are wasted and on scenarios that end up without coverage.

## What Changes

- Spec station: self-review and rejection of empty scenarios and tasks
- Supuesto: The request asks for an OpenSpec change under openspec/changes/. Zero writes this job's change itself (openspec/changes/zero-2f127b81) from this spec, so the build should not create a second, hand-written change for the same behaviour.
- Supuesto: Assumption: with `stages`, tasks inside the stages count as the spec's tasks, because renderOpenSpecChange uses the stage tasks and ignores the top-level `tasks`. So a staged spec with an empty top-level `tasks` stays valid.
- Supuesto: Assumption: scenario `name` and requirement `name` blankness are not part of this change; only `when`, `then` and tasks are, as the request lists.
- Supuesto: A spec rejected by specProblems makes the spec station fail or retry, which costs a model call. A spec emitted today with blank tasks will now cost a retry instead of a weak build. This is the intended trade.
- Supuesto: Coord progress records (src/coord/progress.ts:142) are also validated with specProblems. A record saved by an older version with a spec that has no tasks would now be ignored on resume. This is unlikely, because the spec station's specs and the conflict spec in src/app.ts:2012 always carry tasks.
- Supuesto: The self-review is an instruction to a model; zero only enforces the structural parts (scenarios, tasks). Whether the station actually maps requirements to tasks is not checked by code.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Spec station: self-review and rejection of empty scenarios and tasks

## Impact

Generado por zero para el trabajo 2f127b81.
