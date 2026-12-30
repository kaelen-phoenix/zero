# Proposal

## Why

La fábrica ya no va a fundir un pull request cuya rama quedó atrás de la rama base, aunque esté en verde. Primero lo actualiza, por el mismo camino que renumera las migraciones repetidas, espera los checks nuevos y recién entonces lo funde. Vale para la fusión automática, el tren y `zero fusionar`. Actualiza de a un pull request por repositorio y como máximo 3 veces cada uno; si llega al tope, te dice el motivo. Un pull request en borrador queda «en espera porque es borrador», sin errores repetidos y sin frenar al resto del tren. Si pedís `zero fusionar` sobre un pull request atrasado, no se funde en el momento: la fábrica lo actualiza y lo funde sola cuando los checks nuevos pasan. Si es un pull request que no entregó la fábrica, te dice que primero uses `zero actualizar-pr`.

## What Changes

- No fundir pull requests atrasados respecto de la base
- Supuesto: Cada actualización vuelve a correr verify y las revisiones del trabajo: gasta más tiempo y presupuesto del motor que el botón de GitHub. Con niveles de autonomía que preguntan antes de integrar, la actualización puede quedar esperando respuesta.
- Supuesto: La API de GitHub solo fija la punta del pull request al fundir: si la base avanza entre la consulta behind y el merge, no se detecta. Cerrar esa ventana requiere la protección de rama «up to date» en GitHub.
- Supuesto: Si una persona actualiza la rama a mano o con el botón de GitHub, la fábrica la ve al día y no renumera una migración repetida.
- Supuesto: El chequeo de atraso se hace cuando la API ofrece behind y el pull request informa su base; el adaptador real siempre da ambos, pero algunos fakes de tests no.
- Supuesto: El tope de 3 se comparte entre las actualizaciones por checks fallidos y las previas a fundir; el tren lo repone una vez cuando un pull request pasa a ser cabeza, como hoy.
- Supuesto: Las actualizaciones por conflicto conservan su propio límite y comportamiento; no toman la retención por repositorio.
- Supuesto: Cambia un comportamiento existente: con trabajos que tienen spec, un pull request rojo y atrasado ya no usa updateBranch, y varias pruebas actuales pueden necesitar ajuste.
- Supuesto: Se supone que un zero fusionar pendiente necesita la fábrica encendida y que en una línea pausada la actualización espera a que se reanude. El vencimiento de 14 días sigue valiendo, también para borradores.
- Supuesto: Se supone que rechazar un pull request ajeno atrasado es preferible a adoptarlo solo, porque eso correría modelos sobre código de terceros sin que se haya pedido.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: No fundir pull requests atrasados respecto de la base

## Impact

Generado por zero para el trabajo 70583e18.
