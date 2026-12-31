# Proposal

## Why

Cuando zero revisa una pantalla que cambió, guarda capturas para que la estación de revisión las tenga en cuenta. Hoy todos los intentos de un trabajo comparten la misma carpeta, así que una captura vieja puede pasar por actual. Con este cambio, cada intento guarda las suyas en una carpeta propia (`jobs/<trabajo>/ui/<intento>`), que se vacía justo antes de empezar. Si el informe nombra una captura de otro intento, zero no lo usa, igual que hoy con una ruta de afuera. Las capturas de los intentos anteriores quedan en disco para que puedas consultarlas. Si la carpeta no se puede preparar, el trabajo no falla: la revisión sigue y se le avisa que el control de interfaz no se pudo completar.

## What Changes

- Revisión de interfaz: una carpeta de capturas por intento
- Supuesto: El pull request #454 todavía no está en la base de esta copia y toca las mismas líneas del runner, de los dos README, de docs/agents/production-line.md y de test/ui-station.test.ts. Conviene fundirlo antes. El que se integre segundo va a tener conflictos, y los tests de #454 que usan `jobs/<trabajo>/ui` tienen que pasar a `ui/1`.
- Supuesto: El número de intento vuelve a empezar cuando se reintenta un trabajo o cuando el pull request vuelve a build por un control fallido. En esos casos se reutiliza y se vacía la carpeta del mismo número, así que se pierden las capturas de esa ronda anterior. Se asume aceptable: review nunca recibe una vieja como actual, y el pedido propone numerar por intento.
- Supuesto: Las dos corridas posibles del agente dentro de un mismo intento comparten carpeta. Se asume correcto porque miran el mismo commit.
- Supuesto: zero no puede detectar que el agente copie una captura vieja dentro de la carpeta nueva; solo comprueba dónde está el archivo.
- Supuesto: El pedido no dice qué hacer si la carpeta no se puede vaciar o crear, por ejemplo por un archivo abierto en Windows. Se eligió seguir sin el control de interfaz, de acuerdo con el requisito existente de que esa estación no hace fallar el trabajo.
- Supuesto: Las capturas que ya existen sueltas en `jobs/<trabajo>/ui` no se mueven ni se borran; quedan fuera de la carpeta del intento y por eso no son válidas en un informe nuevo.
- Supuesto: Las capturas de más intentos ocupan más disco en ZERO_HOME; este cambio no agrega una limpieza.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Revisión de interfaz: una carpeta de capturas por intento

## Impact

Generado por zero para el trabajo 8c12dbb9.
