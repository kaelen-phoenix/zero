# Spec Delta

## ADDED Requirements

### Requirement: Claude adapter reads permission denials
The Claude adapter's `claudeResult` MUST copy every entry of the SDK result's `permission_denials` into a neutral `denied: { tool: string; input: string }[]` field of `EngineResult`. `tool` is `tool_name`. `input` is `JSON.stringify(tool_input)` passed through `redact` from src/secrets.ts first and then cut to at most 200 characters. This applies to both success and error subtypes.

#### Scenario: denials present
- **WHEN** claudeResult gets a result with permission_denials [{tool_name:'Bash', tool_use_id:'t1', tool_input:{command:'npm test'}}]
- **THEN** the EngineResult has denied equal to [{tool:'Bash', input:'{"command":"npm test"}'}]

#### Scenario: secret in input is redacted
- **WHEN** a denial's tool_input holds a value that src/secrets.ts recognises as a secret, for example the command 'curl -H token=abcdefghijklmnop'
- **THEN** denied[0].input contains '[REDACTED]' and does not contain 'abcdefghijklmnop'

#### Scenario: long input is trimmed
- **WHEN** a denial's tool_input serialises to more than 200 characters
- **THEN** denied[0].input has at most 200 characters

#### Scenario: error subtype keeps denials
- **WHEN** claudeResult gets an 'error_during_execution' result with one permission denial
- **THEN** the EngineResult is ok:false and its denied field has one entry

### Requirement: No field, no change
When the SDK result has no `permission_denials`, or has an empty or non-array one, `claudeResult` MUST leave `denied` out of the EngineResult, and the agent runner MUST NOT add denial attributes to the span or denial text to the feedback.

#### Scenario: field missing
- **WHEN** claudeResult gets a result without permission_denials
- **THEN** the returned object has no 'denied' key

#### Scenario: field empty
- **WHEN** claudeResult gets a result with permission_denials: []
- **THEN** the returned object has no 'denied' key

### Requirement: Denials on the agent span
When an engine result has a non-empty `denied`, the agent runner (createAgentRunner in src/agent.ts) MUST carry it to `AgentRun.denied`. It MUST also end the station's agent span (AGENT_SPAN) with `zero.engine.denied.count`, the number of denials, and `zero.engine.denied.tools`, the distinct tool names in order of first appearance joined with ', '. It MUST NOT put tool inputs on the span.

#### Scenario: span attributes recorded
- **WHEN** an execute stub returns denied [{tool:'Bash',input:'a'},{tool:'WebFetch',input:'b'},{tool:'Bash',input:'c'}] for a station call
- **THEN** the agent span's attributes include zero.engine.denied.count = 3 and zero.engine.denied.tools = 'Bash, WebFetch', and the AgentRun has denied with 3 entries

#### Scenario: no denials, no attributes
- **WHEN** an execute stub returns a result without denied
- **THEN** the agent span has neither zero.engine.denied.count nor zero.engine.denied.tools

### Requirement: Denials in the build retry feedback
When the build call of an attempt reports denied tools and that attempt then fails, for any reason that stores feedback through failAttempt (abnormal end, no change, verify failure, later checks), the feedback stored for the next attempt MUST end with a line «Se te negaron estas herramientas: <distinct tool names joined with ', '>.». When the build call reported no denials, the feedback MUST NOT contain that line.

#### Scenario: verify fails after denials
- **WHEN** a fake build agent returns ok with denied [{tool:'Bash',input:'x'}] and writes code, and the line's verify command fails
- **THEN** the next build prompt's 'Feedback from the previous attempt' section contains 'Se te negaron estas herramientas: Bash.'

#### Scenario: no denials
- **WHEN** a fake build agent returns ok without denied and verify fails
- **THEN** the next build prompt does not contain 'Se te negaron estas herramientas'
