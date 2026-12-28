# Proposal

## Why

Vas a tener un archivo de pruebas dedicado, `test/secrets.test.ts`, para la última barrera que evita que se filtren credenciales. Revisa cada forma de credencial que zero reconoce (Anthropic, OpenAI, GitHub, AWS, Google, Meta, Slack y claves privadas de varias líneas): que la detecte exacta y que la tape con `[REDACTED]` sin alterar el texto de alrededor. También comprueba que en asignaciones como `api_key="..."` o `PASSWORD=...` se tape solo el valor, y que los valores cortos y los textos sin secretos queden iguales. Las credenciales de prueba son falsas y se arman por partes para que ningún escáner las confunda con reales. No cambia nada del funcionamiento de zero. Reemplaza al trabajo 1289046f.

## What Changes

- Tests propios para el redactor de secretos
- Supuesto: Supuesto: "un caso por patrón" incluye `ghp_`, `IGAA` y `EAA`, aunque ya tengan pruebas indirectas. Los tests existentes no se tocan.
- Supuesto: El patrón `sk-ant-` está cubierto también por el patrón general `sk-`: si alguien borrara solo el de Anthropic, el resultado sería el mismo y el test no lo notaría. Se prueba el comportamiento, no qué patrón coincidió.
- Supuesto: `findSecret` no mira la regla de asignación: devuelve undefined también para `password=...` con un valor largo. Es el comportamiento actual y no se cambia; los tests no deben esperar otra cosa.
- Supuesto: La revisión del propio archivo de test es un agregado chico para volver comprobable el pedido de armar los tokens por partes. Solo cubre las formas que reconoce zero, no las de todos los escáneres externos.
- Supuesto: No se actualiza docs/agents/core.md porque el comportamiento no cambia y ya está descrito ahí.
- Supuesto: En esta estación no se pudo ejecutar código: los resultados esperados salen de leer las expresiones regulares. Si un caso fallara, hay que corregir el test o informarlo, no cambiar src/secrets.ts.
- Supuesto: No se verificó el estado del trabajo 1289046f en la otra máquina; si se reanudara, podría crear el mismo archivo y entrar en conflicto.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-secrets`: Tests propios para el redactor de secretos

## Impact

Generado por zero para el trabajo 2ed0eea4.
