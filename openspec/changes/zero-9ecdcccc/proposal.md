# Proposal

## Why

Some ACP agents, such as Copilot in --acp mode, approve their own tools and never ask zero for permission. For these agents, zero's refusal of permission requests never comes into play. What keeps the read-only stations read-only is the check zero runs after the call, which puts back whatever changed. You will get a test that proves this end to end. A fake ACP agent creates, edits and deletes files in a temporary git repository without asking. With read access, the call ends as a failure, the folder ends exactly as it was, and the cost and model the agent reported are kept. With write access, the changes stay. Both READMEs (English and Spanish) will gain a short warning next to `protocol: acp` explaining this. The ACP examples will use `opencode acp` instead of `gemini --experimental-acp`, since Gemini CLI is no longer available for personal accounts. If the test showed that zero does not stop such an agent, the job would report it and leave production code unchanged until there is an OpenSpec change.

## What Changes

- ACP: test that an agent that never asks permission is still stopped on read-only stations, and say so in the READMEs
- Supuesto: Whether `opencode acp` accepts a model flag is unconfirmed, so the example drops modelArgs. `hosts` depends on the provider the person in charge signed in to, so the example has to show a placeholder host with a comment rather than a single right value.
- Supuesto: On Windows, runGuarded keeps the discarded snapshot under tmpdir (`zero-readonly-*`). The new tests must clean those folders up, as readonly-guard.test.ts does, or they will pile up.
- Supuesto: The fake agent's FAKE_LOG must live outside the guarded repository. Otherwise the log write itself counts as a change and breaks the write-access and baseline expectations.
- Supuesto: The proposal says Gemini CLI was retired for personal accounts, based on a web note (73ff2778) that could not be verified here. Swapping the example is harmless either way, since `opencode acp` was already named in the README.
- Supuesto: test/engines-acp.test.ts lines 88 and 109 still use `gemini --experimental-acp` as parse fixtures. They test parsing only and can stay. Changing them is optional.

## Capabilities

### New Capabilities
- `agent-engines`: ACP: test that an agent that never asks permission is still stopped on read-only stations, and say so in the READMEs

### Modified Capabilities

## Impact

Generado por zero para el trabajo 9ecdcccc.
