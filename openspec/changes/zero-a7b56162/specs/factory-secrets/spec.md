# Spec Delta

## ADDED Requirements

### Requirement: Quoted value redacted whole
When a credential assignment's value starts with a quote (double, single, or escaped as in serialised JSON), `redact` MUST replace everything up to the closing quote of the same type and escape level, on the same line, with a single `[REDACTED]`, keeping key, separator and both quotes.

#### Scenario: Phrase with spaces in double quotes
- **WHEN** redact receives `use password="una frase larga" now`
- **THEN** it returns `use password="[REDACTED]" now`

#### Scenario: Single quotes
- **WHEN** redact receives `api_key: 'una frase larga'`
- **THEN** it returns `api_key: '[REDACTED]'`

#### Scenario: Escaped quotes
- **WHEN** redact receives `token=\\"una frase larga\\" fin`
- **THEN** it returns `token=\\"[REDACTED]\\" fin`

#### Scenario: Apostrophe inside double quotes
- **WHEN** redact receives `password="frase con d'espacios aqui"`
- **THEN** the whole text between the double quotes is replaced and the closing double quote stays

#### Scenario: Already-redacted prefix
- **WHEN** redact receives `{"password": "[REDACTED] muy larga"}`
- **THEN** the value becomes `[REDACTED]` alone

### Requirement: Serialised JSON stays valid
Redacting JSON serialised once or twice that holds a quoted value with spaces MUST yield text that parses as valid JSON and equals the same JSON built with `[REDACTED]` as the value.

#### Scenario: Once
- **WHEN** redact receives JSON.stringify({password:'una frase larga', name:'harmless value'})
- **THEN** the result equals JSON.stringify with password '[REDACTED]' and name unchanged, and JSON.parse succeeds

#### Scenario: Twice
- **WHEN** redact receives JSON.stringify(JSON.stringify({password:'una frase larga'}))
- **THEN** the result equals the same double serialisation with '[REDACTED]' and parses twice

### Requirement: Several secrets and unclosed quotes
`redact` MUST handle each quoted value independently on a line, and when the opening quote has no closing quote of the same type on that line it SHALL keep the previous behaviour (value ends at the first whitespace or quote).

#### Scenario: Two secrets on one line
- **WHEN** redact receives `password="una frase larga" token='otra frase larga'`
- **THEN** both values are replaced and the text between them is unchanged

#### Scenario: Unclosed quote
- **WHEN** redact receives `password="abcdefghij klm` and `password="abcdefghij klm` followed by a newline and `x "`
- **THEN** the output equals the previous behaviour: only `abcdefghij` is replaced, and the closing quote on a later line is not used

### Requirement: Minimum length on the whole value
The 8-character minimum MUST be counted on the full quoted value, and a quoted value shorter than 8 characters, even with spaces, MUST be left unchanged; unquoted values SHALL still end at the first whitespace.

#### Scenario: Short value with spaces
- **WHEN** redact receives `password="a b c d"` (7 characters inside)
- **THEN** the text is returned unchanged

#### Scenario: Short words but long total
- **WHEN** redact receives `"password": "una frase larga"`
- **THEN** the value is replaced by `[REDACTED]`

#### Scenario: Unquoted value
- **WHEN** redact receives `token: abcdefgh ijk`
- **THEN** it returns `token: [REDACTED] ijk`

### Requirement: Linear time with unclosed quotes
`redact` MUST stay linear: a 200,000-character input with many assignment openings whose quotes never close MUST be processed in under 1 second.

#### Scenario: Many unclosed quotes
- **WHEN** redact receives `token="`.repeat(~40000) or `password="a ` repeated up to 200,000 characters on one line
- **THEN** it returns in under 1000 ms

### Requirement: findSecret unchanged
`findSecret` MUST NOT change its behaviour: assignments with quoted values containing spaces SHALL still not be rejected by it.

#### Scenario: Assignment not rejected
- **WHEN** findSecret receives `password="una frase larga"`
- **THEN** it returns undefined
