# Spec Delta

## Purpose

Cuando Claude Code informa hasta cuándo vale la sesión guardada de claude.ai, zero lo recuerda y, si faltan menos de 10 días, lo avisa en español en `zero status` y en el panel, para que vuelvas a iniciar sesión antes de que el trabajo quede estacionado. Si el dato no llega (por ejemplo con CLAUDE_CODE_OAUTH_TOKEN o con una clave de API), no se muestra ningún aviso. También se sube la dependencia @anthropic-ai/claude-agent-sdk a ^0.3.318, la versión que trae el dato.

## ADDED Requirements

### Requirement: Read the expiry from the SDK result
claudeResult MUST copy the result's `credential_expires_at` into `EngineResult.quota.credentialExpiresAt` as an ISO string when it is a valid date, and SHALL omit the field when it is missing or invalid, leaving results without it unchanged.

#### Scenario: field present
- **WHEN** claudeResult receives a success result with credential_expires_at set to a valid timestamp
- **THEN** the returned quota has credentialExpiresAt equal to that instant in ISO form

#### Scenario: field absent
- **WHEN** claudeResult receives a result without credential_expires_at
- **THEN** the returned EngineResult has no credentialExpiresAt anywhere and equals what it returned before

#### Scenario: invalid value
- **WHEN** credential_expires_at is not a parseable date
- **THEN** credentialExpiresAt is omitted

#### Scenario: expiry without rate-limit data
- **WHEN** the call has no rate-limit event and the result carries credential_expires_at
- **THEN** quota still reports it (billing subscription, empty windows)

### Requirement: Store the expiry with the engine's quota
The agent runner SHALL record the expiry on the agent span as an attribute next to the quota ones, and budgetState MUST expose, per engine, the latest reported expiry from agent spans of the last 8 days.

#### Scenario: recorded
- **WHEN** an agent call returns quota with credentialExpiresAt
- **THEN** quotaAttrs includes the expiry attribute and budgetState lists it for that engine

#### Scenario: latest wins
- **WHEN** two calls of one engine report different expiries
- **THEN** the later call's value is used

#### Scenario: later call without the field
- **WHEN** the latest call of an engine carries no expiry
- **THEN** the earlier expiry still stands only if the engine has billing subscription readings; otherwise it is dropped (documented choice: a later call without the field does not erase it)

### Requirement: Warn under 10 days
zero status and the panel's status page MUST show a Spanish warning naming the engine and the expiry date when fewer than 10 days remain until credentialExpiresAt, and SHALL show nothing when 10 or more days remain or when no expiry is known.

#### Scenario: under threshold
- **WHEN** the expiry is 5 days after now
- **THEN** formatStatus output and the panel HTML contain a line saying the claude.ai session expires, with the date and the sign-in hint

#### Scenario: over threshold
- **WHEN** the expiry is 20 days after now
- **THEN** no warning line appears

#### Scenario: no data
- **WHEN** no call reported an expiry (e.g. CLAUDE_CODE_OAUTH_TOKEN or API key)
- **THEN** no warning line appears

#### Scenario: already expired
- **WHEN** the expiry is in the past
- **THEN** the line says the session already expired instead of a count of days

### Requirement: SDK dependency bump
package.json and package-lock.json MUST require @anthropic-ai/claude-agent-sdk ^0.3.318 and the existing tests, typecheck and build SHALL pass with it.

#### Scenario: manifest
- **WHEN** package.json is read
- **THEN** the dependency range is ^0.3.318 and the lockfile resolves to 0.3.318 or later
