# Spec Delta

## ADDED Requirements

### Requirement: Token patterns detected and redacted
findSecret MUST return the exact token and redact MUST replace it with [REDACTED] inside longer text, for each of the Anthropic (sk-ant-), OpenAI (sk- and sk-proj-), GitHub (ghp_ and github_pat_), AWS (AKIA), Google (AIza) and Slack (xox?-) shapes.

#### Scenario: each token shape
- **WHEN** a text 'before <token> after' is built with each shape, with the token assembled by concatenation
- **THEN** findSecret returns the token exactly and redact returns 'before [REDACTED] after'

#### Scenario: too short token
- **WHEN** a token shape is shorter than its minimum length (e.g. 'AKIA' + 15 chars)
- **THEN** findSecret returns undefined and redact leaves the text unchanged

### Requirement: Multi-line PEM keys
redact MUST replace a whole multi-line PEM private key block, from BEGIN to END, with a single [REDACTED], and findSecret MUST return the full block.

#### Scenario: PEM block in text
- **WHEN** a text embeds '-----BEGIN RSA PRIVATE KEY-----', several body lines and '-----END RSA PRIVATE KEY-----' between other lines
- **THEN** redact output contains neither the body nor the markers, keeps the surrounding lines, and findSecret returns the whole block

### Requirement: Assignment rule redacts only the value
redact MUST replace only the value of key/separator assignments (api_key, token, password, secret, passwd; case-insensitive; with or without quotes; ':' or '=') with [REDACTED], keeping the key and separator.

#### Scenario: quoted api_key
- **WHEN** redact is given 'api_key="abcd1234efgh"'
- **THEN** the result starts with 'api_key="[REDACTED]' and does not contain the value

#### Scenario: token with colon
- **WHEN** redact is given 'token: abcd1234efgh'
- **THEN** the result is 'token: [REDACTED]'

#### Scenario: uppercase key
- **WHEN** redact is given 'PASSWORD=abcd1234efgh'
- **THEN** the result is 'PASSWORD=[REDACTED]'

### Requirement: Non-secrets untouched
redact MUST return text unchanged and findSecret MUST return undefined when the text has no secret, including assignments whose value is shorter than 8 characters.

#### Scenario: short value
- **WHEN** redact is given 'password=short1' (value under 8 chars)
- **THEN** the text is unchanged

#### Scenario: plain text
- **WHEN** findSecret and redact get 'nothing secret here'
- **THEN** findSecret returns undefined and redact returns the same string
