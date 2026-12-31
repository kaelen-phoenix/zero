# Proposal

## Why

Cuando zero revisa la interfaz de un cambio, el agente puede declarar capturas de pantalla que nunca llegaron al disco, y hoy la revisión las recibe como si fueran evidencia. Con este cambio, zero comprueba cada captura antes de pasarla: tiene que ser un archivo de verdad, con contenido y ubicado dentro de la carpeta de capturas del trabajo. Las que no cumplen se quitan, y a la revisión se le dice cuántas se declararon sin encontrarse. El resto del informe (errores de consola, elementos faltantes y accesibilidad) se conserva y no se gasta otra corrida del agente. La cantidad de capturas quitadas queda registrada en la traza del trabajo. Este cambio no hace que las capturas tomadas dentro de la caja de aislamiento lleguen al disco: solo evita presentar evidencia que no está.

## What Changes

- Revisión de interfaz: no pasarle a review capturas que no existen
- Supuesto: Supuesto: «la carpeta del trabajo» es la carpeta de capturas `jobs/<trabajo>/ui`, la misma que ya usa `reportInside`, y no toda la carpeta `jobs/<trabajo>`.
- Supuesto: Supuesto: un enlace simbólico que apunta a un archivo válido dentro de la misma carpeta se conserva; solo se quita el que sale de ella o está roto.
- Supuesto: Supuesto: la ruta real de la carpeta también se resuelve, para que un ZERO_HOME ubicado detrás de un enlace no haga descartar capturas válidas.
- Supuesto: Supuesto: la cantidad cuenta entradas declaradas, así que una ruta inexistente repetida dos veces suma 2, y «no encontradas» incluye archivos vacíos, carpetas y enlaces hacia afuera.
- Supuesto: El campo `summary` del informe es texto libre y se conserva, así que podría mencionar una captura quitada; la frase de zero en el bloque lo aclara.
- Supuesto: La comprobación se hace una sola vez, antes de armar el pedido a review: un archivo borrado o cambiado después no se detecta. Tampoco se verifica que el contenido sea una imagen.
- Supuesto: La carpeta `ui` se comparte entre los intentos del mismo trabajo, así que una captura de un intento anterior pasa la comprobación aunque el agente no la haya vuelto a tomar.
- Supuesto: En Windows el test del enlace simbólico se omite si el sistema no permite crearlo; ese caso queda cubierto solo donde se pueda crear.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Revisión de interfaz: no pasarle a review capturas que no existen

## Impact

Generado por zero para el trabajo 32214084.
