# Spec Delta

## ADDED Requirements

### Requirement: Claude runs without remote feature flags
The Claude engine's SDK options MUST set the environment variables `CLAUDE_CODE_DISABLE_FEATURE_FLAGS` and `DISABLE_GROWTHBOOK` to "1" for every run, whatever the access level (read, web, write) and whether or not skills are assigned.

#### Scenario: every access level and with skills
- **WHEN** claudeOptions is built for access read, web and write, each with and without staged skills
- **THEN** `env.CLAUDE_CODE_DISABLE_FEATURE_FLAGS` is "1" and `env.DISABLE_GROWTHBOOK` is "1" in every result

### Requirement: Nothing overrides the feature flag switches
The feature-flag variables MUST take precedence over the request's `env` and the process environment, so a value coming from `req.env` or `process.env` SHALL NOT turn remote flags back on.

#### Scenario: request env tries to override
- **WHEN** claudeOptions is called with `req.env` = { CLAUDE_CODE_DISABLE_FEATURE_FLAGS: "0", DISABLE_GROWTHBOOK: "0" }
- **THEN** `env.CLAUDE_CODE_DISABLE_FEATURE_FLAGS` and `env.DISABLE_GROWTHBOOK` are both "1"

#### Scenario: process env tries to override
- **WHEN** process.env has CLAUDE_CODE_DISABLE_FEATURE_FLAGS="0" and DISABLE_GROWTHBOOK="0" while claudeOptions is built
- **THEN** both variables in the options' env are "1"

### Requirement: Existing environment isolation is kept
Adding the feature-flag variables MUST NOT change the rest of the environment: `CLAUDE_CODE_DISABLE_AUTO_MEMORY` SHALL stay "1", `ENABLE_CLAUDEAI_MCP_SERVERS` SHALL stay "false", and other variables from process.env and req.env SHALL still be passed through.

#### Scenario: other variables still pass
- **WHEN** process.env has ZERO_TEST_VAR="x" and req.env has a credential variable such as ANTHROPIC_API_KEY="k"
- **THEN** the options' env has ZERO_TEST_VAR "x", ANTHROPIC_API_KEY "k", CLAUDE_CODE_DISABLE_AUTO_MEMORY "1" and ENABLE_CLAUDEAI_MCP_SERVERS "false"
