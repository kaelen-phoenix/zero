# Proposal

## Why

Vas a poder decir, al pedir un trabajo, que va después de otros trabajos o pull requests. Por terminal es `zero request "..." --despues-de <trabajo>` o `--despues-de "#12"`, y se puede repetir; en el chat, `zero_request` acepta lo mismo. - El trabajo queda en cola y se ve como «espera a X» en `zero status`, en el chat y en el panel. - Empieza recién cuando todo lo que espera está fundido en la rama base. Que esté entregado no alcanza. - Si algo de lo que espera falla, se descarta o se cierra sin fundir, no empieza: te pregunta si sigue o se cancela. Si nadie responde a tiempo, se cancela. - No se aceptan dependencias que no existen ni ciclos. - Con varias máquinas, ninguna lo toma antes de tiempo: lo retiene la máquina donde lo pediste hasta que se pueda empezar. Limitación de esta versión: no se pueden poner dependencias a un pedido para una línea que no está en la máquina desde la que pedís.

## What Changes

- Dependencias entre trabajos: «este va después de aquel»
- Supuesto: «Fundido en la rama base» en líneas `merge` o `branch` se toma sobre la base local o la remota desde la que arrancará el dependiente. Si la base local no tiene lo fundido en GitHub, el trabajo espera hasta que se actualice.
- Supuesto: La respuesta por defecto de la consulta es cancelar (no seguir), aunque approvals.onTimeout diga otra cosa: nunca se trabaja fuera de orden sin una persona.
- Supuesto: Las dependencias se fijan solo al crear el trabajo y solo apuntan a cosas que ya existen, así que hoy no se puede armar un ciclo desde la CLI ni el chat. La validación de ciclos queda como resguardo y se prueba directamente.
- Supuesto: Una dependencia rota pregunta enseguida, aunque después alguien la reintente; si se reintenta, la consulta se retira sola.
- Supuesto: Un pull request entregado que queda bloqueado o que zero deja de vigilar pero sigue abierto no cuenta como roto: el dependiente sigue esperando.
- Supuesto: En la fábrica distribuida, el trabajo retenido depende de que la máquina donde se pidió esté encendida. Las demás no lo ven como «espera a» hasta que se publica.
- Supuesto: Si la dependencia la terminó una máquina con una versión anterior, el registro no trae el pull request y no se puede comprobar: el trabajo sigue esperando. Se puede descartar y pedir de nuevo con `#N`.
- Supuesto: Los trabajos de otra máquina cuya línea no está aquí no figuran en la base local y se rechazan como inexistentes.
- Supuesto: Sin acceso a GitHub o durante una pausa por cuota no se comprueban los pull requests: los dependientes esperan y el estado lo dice.
- Supuesto: En `zero request`, `#12` tiene que ir entre comillas porque la shell toma `#` como comentario; documentarlo.
- Supuesto: Se pueden declarar dependencias de trabajos de otra línea; se cumplen cuando se funden en la base de su propia línea.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Dependencias entre trabajos: «este va después de aquel»

## Impact

Generado por zero para el trabajo aeff087f.
