# Spec Delta

## ADDED Requirements

### Requirement: Known credential shapes are found and redacted
For every single-line credential shape in PATTERNS of src/secrets.ts, `findSecret` MUST return the exact credential and `redact` MUST replace only that credential with `[REDACTED]`, leaving the surrounding text unchanged.

#### Scenario: One case per shape
- **WHEN** a fake credential of each shape (`sk-ant-`, `sk-`, `sk-proj-`, `ghp_`, `github_pat_`, `AKIA`, `AIza`, `IGAA`, `EAA`, `xoxb-`) is placed between neutral words that do not form an assignment, such as `before <credential> after`
- **THEN** `findSecret` returns exactly the credential and `redact` returns exactly `before [REDACTED] after`

### Requirement: Multi-line private keys are redacted whole
A multi-line PEM private key block MUST be recognised and redacted as a single unit, from its BEGIN line to its END line.

#### Scenario: PEM block inside a longer text
- **WHEN** a text has a line before, a fake PEM block with several body lines (once with the plain `PRIVATE KEY` label and once with `RSA PRIVATE KEY`), and a line after
- **THEN** `findSecret` returns the whole block and `redact` returns the line before, `[REDACTED]` and the line after, with no BEGIN, body or END line left

### Requirement: Assignments hide only the value
`redact` MUST replace only the value of a credential assignment whose value has 8 or more characters, keeping the key as written, the separator and any quotes, regardless of letter case.

#### Scenario: Quoted, colon and uppercase assignments
- **WHEN** `redact` receives `api_key="<value>"`, `token: <value>` and `PASSWORD=<value>`, each inside a longer text, with a value of at least 8 characters that matches no credential shape
- **THEN** it returns the same texts with `api_key="[REDACTED]"`, `token: [REDACTED]` and `PASSWORD=[REDACTED]`

#### Scenario: Eight character boundary
- **WHEN** `redact` receives `token: ` followed by a value of exactly 8 characters
- **THEN** it returns `token: [REDACTED]`

### Requirement: Harmless text is left alone
Text with no recognisable credential MUST come out of `redact` unchanged, and `findSecret` MUST return undefined for it.

#### Scenario: Short assigned value
- **WHEN** both functions receive an assignment whose value has 7 characters, with and without quotes
- **THEN** `redact` returns the input unchanged and `findSecret` returns undefined

#### Scenario: Text without secrets
- **WHEN** both functions receive an ordinary sentence without credentials
- **THEN** `redact` returns the input unchanged and `findSecret` returns undefined

### Requirement: Test credentials are assembled from parts
The source of test/secrets.test.ts MUST NOT contain any literal that `findSecret` recognises as a credential; fake credentials are built by concatenating parts at run time.

#### Scenario: The test file passes its own scan
- **WHEN** the test reads the source of test/secrets.test.ts and passes it to `findSecret`
- **THEN** it returns undefined
