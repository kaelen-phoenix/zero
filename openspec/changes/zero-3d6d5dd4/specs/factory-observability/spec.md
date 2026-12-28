# Spec Delta

## ADDED Requirements

### Requirement: Claude adapter reads permission denials
The Claude adapter's `claudeResult` MUST copy every entry of the SDK result's `permission_denials` into a neutral `denied: { tool: string; input: string }[]` field of `EngineResult`, for both success and error subtypes. `tool` is `tool_name`; `input` is `JSON.stringify(tool_input)` passed through `redact` from src/secrets.ts first and then cut to at most 200 characters.

#### Scenario: denials present
- **WHEN** claudeResult gets a success result with permission_denials [{tool_name:'Bash', tool_use_id:'t1', tool_input:{command:'npm test'}}]
- **THEN** the EngineResult has denied equal to [{tool:'Bash', input:'{"command":"npm test"}'}]

#### Scenario: secret in input is redacted
- **WHEN** a denial's tool_input is {command:'curl -H token=abcdefghijklmnop'}
- **THEN** denied[0].input contains '[REDACTED]' and does not contain 'abcdefghijklmnop'

#### Scenario: long input is trimmed
- **WHEN** a denial's tool_input serialises to more than 200 characters
- **THEN** denied[0].input has at most 200 characters

#### Scenario: error subtype keeps denials
- **WHEN** claudeResult gets an 'error_during_execution' result with one permission denial
- **THEN** the EngineResult is ok:false and its denied field has one entry

### Requirement: No denials, no field
When the SDK result's `permission_denials` is missing, empty or not an array, `claudeResult` MUST leave the `denied` key out of the EngineResult.

#### Scenario: field missing, empty or not an array
- **WHEN** claudeResult gets results without permission_denials, with [] and with the string 'nope'
- **THEN** none of the returned objects has a 'denied' key

### Requirement: Denials on the agent span
When an engine result has a non-empty `denied`, createAgentRunner MUST carry it to `AgentRun.denied` and end the agent span (AGENT_SPAN) with `zero.engine.denied.count` (number of denials) and `zero.engine.denied.tools` (distinct tool names in order of first appearance, joined with ', '), and MUST NOT put tool inputs on the span. Without denials it MUST add neither the field nor the attributes.

#### Scenario: span attributes recorded
- **WHEN** an execute stub returns denied [{tool:'Bash',input:'a'},{tool:'WebFetch',input:'b'},{tool:'Bash',input:'c'}] for a station call
- **THEN** the agent span has zero.engine.denied.count = 3 and zero.engine.denied.tools = 'Bash, WebFetch', none of its attributes holds an input, and AgentRun.denied has 3 entries

#### Scenario: no denials, no attributes
- **WHEN** an execute stub returns a result without denied
- **THEN** the agent span has neither attribute and the AgentRun has no 'denied' key

### Requirement: Denials in the build retry feedback
When the build call of an attempt reports denied tools and that attempt then fails through `failAttempt`, the feedback stored for the next attempt MUST end with the line «Se te negaron estas herramientas: <distinct tool names joined with ', '>.». When the build call reported none, the feedback MUST NOT contain that line.

#### Scenario: verify fails after denials
- **WHEN** a fake build agent writes code and returns denied [{tool:'Bash',input:'x'}], and the line's verify command fails
- **THEN** the next build prompt's 'Feedback from the previous attempt' section contains 'Se te negaron estas herramientas: Bash.'

#### Scenario: no denials
- **WHEN** a fake build agent writes code without denied and verify fails
- **THEN** the next build prompt does not contain 'Se te negaron estas herramientas'

### Requirement: Outdated engine handling is kept
The change MUST keep main's `outdated` behaviour next to `denied`: `EngineResult.outdated` and `AgentRun.outdated` stay, the agent span keeps `zero.engine.outdated`, and `engineOut` in src/line/runner.ts still treats an outdated run as an engine that is out.

#### Scenario: both marks on one call
- **WHEN** an execute stub returns {ok:false, text:'old', outdated:'0.1.0', denied:[{tool:'Bash',input:'a'}]}
- **THEN** the AgentRun has both outdated '0.1.0' and one denied entry, and the agent span has zero.engine.outdated = '0.1.0' and zero.engine.denied.count = 1

#### Scenario: existing tests of main still pass
- **WHEN** npm test runs test/engines-signed-out.test.ts, test/runner.test.ts, test/ui-station.test.ts and test/mutation.test.ts, unmodified
- **THEN** all of them pass
