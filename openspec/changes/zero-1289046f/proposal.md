# Proposal

## Why

Se agrega un archivo de tests dedicado al redactor de secretos (src/secrets.ts). Cada tipo de credencial que reconoce (Anthropic, OpenAI, GitHub, AWS, Google, Slack, claves privadas PEM) y la regla de asignación (api_key=, token:, password=) quedan cubiertos, de modo que si alguien afloja una expresión regular un test falla. No se toca código de producción y los tokens de prueba se arman por partes para que ningún escáner los tome por reales.

## What Changes

- Tests propios para el redactor de secretos
- Supuesto: findSecret iterates patterns in order, so an sk-ant- token is matched by the first pattern; the OpenAI sk- test must use a token without 'ant-' prefix to avoid ambiguity.
- Supuesto: The 'sk-' pattern allows - and _ so fixtures must avoid accidentally matching other patterns; assertions use exact equality on the token.
- Supuesto: Quoted assignment leaves the closing quote in place (value regex stops at the quote); tests assert only the prefix/absence of the value, not the trailing quote.
- Supuesto: Behaviour change process (OpenSpec change) is not needed since there is no behaviour change; no docs/agents update required for a test-only change.
- Supuesto: Test tokens assembled by concatenation must still be long enough to match; a secret-scanner-friendly construction is assumed sufficient.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-secrets`: Tests propios para el redactor de secretos

## Impact

Generado por zero para el trabajo 1289046f.
