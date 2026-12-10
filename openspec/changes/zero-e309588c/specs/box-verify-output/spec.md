# Spec Delta

## Purpose

Cuando `npm test` falla dentro de la caja, el mensaje que ve el agente de build (y el townhall) ahora termina con el resumen de fallas del runner de tests, que sale por stdout, en lugar de quedar tapado por avisos de stderr. Así el agente sabe qué test falló y no gasta intentos a ciegas.

## ADDED Requirements

### Requirement: stdout last in box shell output
The box executor's shell() MUST return output with stderr first and stdout last, so the tail of stdout is the tail of the output.

#### Scenario: order
- **WHEN** runInBox returns stdout 'OUT-END' and stderr 'ERR-TEXT' for a shell command
- **THEN** shell() returns output that contains 'ERR-TEXT' before 'OUT-END' and ends with 'OUT-END'

### Requirement: verify feedback keeps the failure summary
When a verify command fails in the box with more than 8000 characters of stderr and a failure summary on stdout, the feedback of verifyChange SHALL contain the stdout summary.

#### Scenario: noisy stderr
- **WHEN** verifyChange runs a command through a box executor whose faked run exits 1 with 20000 chars of stderr and stdout 'FAIL test/x.test.ts > does y\nTests 1 failed'
- **THEN** the result is ok:false kind 'failed' and its feedback contains 'FAIL test/x.test.ts > does y' and 'Tests 1 failed'

### Requirement: unchanged on success and gate errors
The box shell MUST keep returning the same code and timedOut values, and the gate-error output, as before.

#### Scenario: gate error
- **WHEN** the gate fails to open
- **THEN** shell() returns code 1 with the gate error text and timedOut false

### Requirement: documented
docs/agents/box-and-egress.md SHALL describe that the box shell output puts stderr first and stdout last so verify feedback keeps the runner's summary.

#### Scenario: docs
- **WHEN** reading docs/agents/box-and-egress.md
- **THEN** it mentions the stderr-then-stdout order of the box shell output
