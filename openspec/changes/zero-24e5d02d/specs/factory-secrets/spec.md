# Spec Delta

## ADDED Requirements

### Requirement: Prefixed credential keys are redacted
`redact` MUST hide the value of an assignment whose key ends in password, passwd, secret, token or api key (any letter case) even when letters, digits, hyphens or underscores come right before that word, keeping the whole key and the separator as written.

#### Scenario: Environment variable and client secret
- **WHEN** `redact` receives `GITHUB_TOKEN=<value>`, `client_secret=<value>`, `MY_API_KEY: <value>` and `accessToken=<value>`, each inside a longer text, with a value of at least 8 characters that matches no credential shape
- **THEN** it returns the same texts with only the value replaced by `[REDACTED]`

#### Scenario: Two secrets on one line
- **WHEN** `redact` receives `A_TOKEN=<value1> B_SECRET=<value2>`
- **THEN** it returns `A_TOKEN=[REDACTED] B_SECRET=[REDACTED]`

### Requirement: Quoted keys with quoted values are redacted
`redact` MUST hide a quoted value whose credential key is itself closed by a quote before the separator, and valid JSON holding such pairs MUST still parse afterwards with the same keys.

#### Scenario: JSON object
- **WHEN** `redact` receives the output of `JSON.stringify`, compact and with 2-space indentation, for an object with a `password` string, a `client_secret` string and a harmless field
- **THEN** `JSON.parse` of the result gives the same object with both secret values equal to `[REDACTED]` and the harmless field unchanged

#### Scenario: Unquoted JSON value
- **WHEN** `redact` receives `{"token":12345678}` and `{"a":{"token":null}}` followed by enough nested closing braces to reach 8 characters after the separator, both valid JSON
- **THEN** it returns the input unchanged

### Requirement: Escaped quotes are recognised and kept
`redact` MUST hide an assigned value surrounded by quotes preceded by one or more backslashes, keeping every backslash and quote around the value.

#### Scenario: Assignment inside a serialised string
- **WHEN** `redact` receives `JSON.stringify({ command: 'run token="<value>" now' })`
- **THEN** `JSON.parse` of the result gives `{ command: 'run token="[REDACTED]" now' }`

#### Scenario: JSON serialised twice
- **WHEN** `redact` receives `JSON.stringify(JSON.stringify({ password: <value> }))`
- **THEN** parsing the result twice gives `{ password: "[REDACTED]" }`

#### Scenario: Value ending in a backslash
- **WHEN** `redact` receives `JSON.stringify({ command: <text> })`, where the text is `password=<value>` followed by one backslash
- **THEN** the result is still valid JSON and does not contain the value

#### Scenario: Escaped short value
- **WHEN** `redact` receives a value of exactly 7 characters between escaped quotes, as in `token=\"vvvvvvv\"`
- **THEN** it returns the input unchanged, because the backslash of the closing quote does not count towards the 8-character minimum

### Requirement: Harmless keys and short values stay unchanged
`redact` MUST return unchanged a text where the credential word is followed by other key characters or where the assigned value has fewer than 8 characters.

#### Scenario: Counters
- **WHEN** `redact` receives `maxTokens: 12345678` and `token_count: 12345678`
- **THEN** it returns each text unchanged

#### Scenario: Short values in the new forms
- **WHEN** `redact` receives `GITHUB_TOKEN=<7 characters>` and `{"password":"<7 characters>"}`
- **THEN** it returns each text unchanged

### Requirement: Redaction time stays linear
`redact` MUST process long texts that almost match an assignment in time proportional to their length.

#### Scenario: Long texts without a separator
- **WHEN** `redact` receives, one at a time, 200,000-character texts made of a repeated letter, repeated `token`, repeated `a-`, `token` followed by spaces, and `token` followed by backslashes
- **THEN** each one comes back unchanged in under 1 second

#### Scenario: Long assigned value
- **WHEN** `redact` receives `token=` followed by 200,000 letters, and `token=` followed by 200,000 backslashes and a quote
- **THEN** each call ends in under 1 second without throwing, and the first returns `token=[REDACTED]`

### Requirement: Rejection of texts does not change
`findSecret` MUST keep recognising only the shapes in `PATTERNS`, so no text accepted today becomes rejected.

#### Scenario: New assignment forms are not rejected
- **WHEN** `findSecret` receives `GITHUB_TOKEN=<value>`, `{"password":"<value>"}` and `token=\"<value>\"` with a value that matches no credential shape
- **THEN** it returns undefined for each one

### Requirement: Recognised assignment forms are documented
docs/agents/core.md MUST describe the prefixed keys, quoted keys and escaped quotes that `redact` recognises, and MUST state that a quoted key needs a quoted value.

#### Scenario: Documentation names the new forms
- **WHEN** a test reads docs/agents/core.md
- **THEN** the `src/secrets.ts` entry contains `GITHUB_TOKEN=`, `client_secret=`, `"password": "..."` and the words `escaped quotes`
