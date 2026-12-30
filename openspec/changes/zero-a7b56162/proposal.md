# Proposal

## Why

Hoy, si una contraseña o clave está entre comillas y tiene espacios (por ejemplo "password": "una frase larga"), el redactor tapa solo la primera palabra o no tapa nada, y la frase puede terminar publicada en el townhall, en issues de propuestas o en trazas. Con este cambio, cuando el valor empieza con una comilla (simple, doble o escapada), se tapa entero hasta la comilla de cierre del mismo tipo, dentro de la misma línea. Si la comilla no se cierra en esa línea, o el valor no tiene comillas, todo funciona como antes. El mínimo de 8 caracteres se cuenta sobre el valor completo.

## What Changes

- Redactor de secretos: tapar completo un valor entre comillas aunque tenga espacios
- Supuesto: Requirements of the redactor live in unarchived changes (e.g. zero-2ed0eea4), so the new requirement is added as a named ADDED requirement in its own change rather than modifying a base spec.
- Supuesto: Existing test 'keeps the JSON valid when the value ends in a backslash' and escaped-quote trimming must keep passing; the fallback path must retain that logic.
- Supuesto: A quoted value spanning escaped content inside (e.g. a value containing an internal escaped quote in single-level JSON) ends at the first matching closer; assumed acceptable since closer is same type and escape level.
- Supuesto: Quadratic risk from repeated indexOf on unclosed quotes; mitigated by memoising 'no closer until end of line' per closer string.
- Supuesto: A sentence like `the password is "x"` is unaffected (needs separator); but `token: "` openers spanning prose with a later quote on the same line will now hide more text than before (over-redaction accepted as the safe direction).
- Supuesto: The request text is untrusted model-drafted data; only its described behaviour was used, and the 'REDACTED muy larga' example is treated as a test case.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-secrets`: Redactor de secretos: tapar completo un valor entre comillas aunque tenga espacios

## Impact

Generado por zero para el trabajo a7b56162.
