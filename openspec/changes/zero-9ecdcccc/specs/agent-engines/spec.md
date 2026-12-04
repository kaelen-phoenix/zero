# Spec Delta

## Purpose

Some ACP agents, such as Copilot in --acp mode, approve their own tools and never ask zero for permission. For these agents, zero's refusal of permission requests never comes into play. What keeps the read-only stations read-only is the check zero runs after the call, which puts back whatever changed. You will get a test that proves this end to end. A fake ACP agent creates, edits and deletes files in a temporary git repository without asking. With read access, the call ends as a failure, the folder ends exactly as it was, and the cost and model the agent reported are kept. With write access, the changes stay. Both READMEs (English and Spanish) will gain a short warning next to `protocol: acp` explaining this. The ACP examples will use `opencode acp` instead of `gemini --experimental-acp`, since Gemini CLI is no longer available for personal accounts. If the test showed that zero does not stop such an agent, the job would report it and leave production code unchanged until there is an OpenSpec change.

## ADDED Requirements

### Requirement: Read-only ACP call that writes without asking is discarded
When an ACP engine runs with read access through runHere and its agent changes the working folder without ever sending session/request_permission, zero MUST fail the call and SHALL restore the folder to its state before the call.

#### Scenario: Unasked writes on read access
- **WHEN** A fake ACP agent creates a new file, overwrites a tracked file and deletes another tracked file in a temporary git repository without sending session/request_permission, then answers with end_turn and text, and it is run through runHere with access 'read'
- **THEN** The result has ok false and its text contains 'descart' and the changed file names. The new file no longer exists, both tracked files have their original content, and `git status --porcelain` matches its value before the call.

#### Scenario: Unasked writes on web access
- **WHEN** The same agent is run through runHere with access 'web'
- **THEN** The result has ok false and the new file does not exist afterwards

### Requirement: Discarded ACP call keeps cost and model
When zero discards a read-only ACP call's changes, the failed result SHALL keep the model and the USD cost that the agent reported over the protocol.

#### Scenario: Cost and model survive the discard
- **WHEN** The unasked-writing fake agent reports models.currentModelId 'fake-model' in session/new and a usage_update with cost { amount: 0.03, currency: 'USD' }, and runs with access 'read' through runHere
- **THEN** The result has ok false, model 'fake-model' and costUsd 0.03

### Requirement: Write access keeps an ACP agent's changes
When an ACP engine runs with write access through runHere, zero MUST NOT check or restore the folder, and the agent's changes SHALL stay.

#### Scenario: Unasked writes on write access
- **WHEN** The same unasked-writing fake agent is run through runHere with access 'write'
- **THEN** The result has ok true, the new file exists with the agent's content, the overwritten file keeps the agent's content and the deleted file stays deleted

### Requirement: READMEs warn about ACP agents that never ask
README.md and README.es.md MUST state, in their OpenCode and ACP engines section, that an ACP agent that never asks for permission is not stopped by zero's refusal of permission requests, and that on read-only stations its writes are stopped by zero restoring the folder after the call.

#### Scenario: Warning present in both languages
- **WHEN** The '### OpenCode and ACP engines' section of README.md and the '### Motores OpenCode y ACP' section of README.es.md are read
- **THEN** The English section mentions `session/request_permission` (or says the agent never asks for permission) and says that zero puts back the changes after the call. The Spanish section says the same in Spanish.

### Requirement: ACP examples use opencode acp
The ACP examples in the code blocks of README.md and README.es.md SHALL use `opencode acp` and MUST NOT mention `gemini --experimental-acp`, keeping the same code blocks in both languages.

#### Scenario: No Gemini ACP example
- **WHEN** All fenced code blocks and the prose of README.md and README.es.md are searched
- **THEN** Neither file contains 'experimental-acp'. The code blocks of both contain `["opencode", "acp"]` together with `protocol: acp`, and the existing README parity test in test/docs.test.ts still passes.
