# Spec Delta

## ADDED Requirements

### Requirement: Fixed auto-compaction window
The Claude adapter MUST set CLAUDE_CODE_AUTO_COMPACT_WINDOW to "1000000" (an integer of tokens, no suffix) in the env of every run, for every access level, and the fixed value SHALL come after process.env and req.env so neither the machine nor the request can override it.

#### Scenario: default
- **WHEN** claudeOptions is called for read, web and write access
- **THEN** options.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW equals "1000000"

#### Scenario: not overridable
- **WHEN** process.env and req.env both set CLAUDE_CODE_AUTO_COMPACT_WINDOW to "200000"
- **THEN** options.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW is still "1000000" and other env values (ANTHROPIC_API_KEY) are kept

### Requirement: Compactions counted from the SDK stream
The Claude engine MUST count the SDK messages with type 'system' and subtype 'compact_boundary' during a run and SHALL report the count, the pre_tokens of the last one and its trigger in a neutral optional field of EngineResult (compactions: { count, preTokens, trigger }); when there were none the field SHALL be absent so existing results stay unchanged.

#### Scenario: two compactions
- **WHEN** the fake SDK yields two compact_boundary messages (pre_tokens 900000 auto, then 950000 auto) and then a success result
- **THEN** claudeEngine.run returns ok with compactions { count: 2, preTokens: 950000, trigger: 'auto' }

#### Scenario: also on failure paths
- **WHEN** the fake SDK yields a compact_boundary and then an error result, or ends without a result
- **THEN** the returned EngineResult still carries compactions with count 1

#### Scenario: none
- **WHEN** the fake SDK yields only init and a success result
- **THEN** the EngineResult has no compactions property

### Requirement: Compactions in the station span
When an engine result carries compactions, the agent runner MUST end the station span with the attributes zero.compactions (count) and zero.compaction.pre_tokens, and SHALL NOT add them when there were no compactions.

#### Scenario: span attributes
- **WHEN** runAgent finishes with a fake engine returning compactions { count: 1, preTokens: 400000, trigger: 'auto' }
- **THEN** the span's end attributes include zero.compactions = 1 and zero.compaction.pre_tokens = 400000

#### Scenario: no attributes
- **WHEN** the fake engine returns no compactions
- **THEN** the span has neither attribute
