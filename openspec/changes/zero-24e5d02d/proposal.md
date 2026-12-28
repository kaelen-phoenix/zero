# Proposal

## Why

Zero va a tapar más contraseñas y tokens antes de guardar o publicar un texto. Hoy se le escapan formas comunes como `GITHUB_TOKEN=valor`, `client_secret=valor`, `"password": "valor"` o esas mismas dentro de un JSON convertido a texto. Con el cambio se tapa el valor en todos esos casos. El nombre de la clave, las comillas y la estructura quedan como estaban. No cambia qué archivos de fábrica se aceptan, y los valores de menos de 8 caracteres siguen sin taparse.

## What Changes

- Redactor de secretos: claves con prefijo, claves JSON y comillas escapadas
- Supuesto: The spec station could not run code: the suggested pattern and its linear cost were checked by reasoning only. The build must confirm them with the tests.
- Supuesto: Assumption: a quoted key is redacted only when its value is quoted too. Otherwise `{"token":12345678}` would lose its closing brace and stop being valid JSON. As a result, numeric JSON secrets and YAML such as `'password': value` stay visible, as they do today.
- Supuesto: More harmless text will be hidden: a camelCase key such as `cancellationToken: CancellationToken` or code such as `const myToken = createToken()` now matches, just as `token = createToken()` already does.
- Supuesto: Existing limits remain: a value ends at the first space or quote, so a passphrase with spaces is hidden only in part or not at all. An unquoted value also takes in what is attached to it, such as `&other=1` or an escaped `\n` and the text after it.
- Supuesto: The JSON guarantee covers credential keys and assignments inside strings. An odd array such as `["token=",12345678]` can still be damaged, as it can today, because the closing quote looks like an opening one.
- Supuesto: A value of 7 characters followed by a backslash and a quote is hidden today, because the backslash counts as the eighth character. It will no longer be hidden.
- Supuesto: The time limits in the linear tests depend on the machine. One second is meant to be generous for a linear pattern while still failing a quadratic one.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-secrets`: Redactor de secretos: claves con prefijo, claves JSON y comillas escapadas

## Impact

Generado por zero para el trabajo 24e5d02d.
