# ADR 0011 — El panel entre máquinas

- **Estado:** aceptado
- **Fecha:** 2026-12-30

## Contexto

Con la fábrica distribuida (ADR 0007), el panel de cualquier máquina ya muestra los trabajos de todas, pero con lo que cada una publicó en su último latido y sin la traza. Lo que se responde llega con el latido siguiente, y detener, descartar o reintentar pide ir a la máquina que tiene el trabajo. Quien está a cargo quiere abrir un solo panel, también desde el celular, ver toda la fábrica en vivo y actuar sobre cualquier trabajo.

zero-coord no alcanza para eso: cada escritura gasta cuota de GitHub, el atraso es de un latido, y una traza no entra ni corresponde en un registro.

## Decisión

### Una conexión directa y opcional entre paneles

Cada máquina puede anunciar en su latido una dirección privada, `distributed.panelUrl`, que escribe la persona responsable. El panel que alguien abre le pregunta a las demás por `POST /peer` en el momento de servir la página: el estado (de no más de 5 segundos), el detalle de un trabajo con su traza, o una acción. No hay conexión permanente ni una máquina principal, y el navegador habla solo con el panel que abrió.

La red privada es de la persona responsable: zero no instala Tailscale ni ningún programa, y la dirección puede ser de otra red. Solo se aceptan direcciones privadas, nunca de esta misma máquina ni las de metadatos de una nube, y no se siguen redirecciones, porque la dirección llega desde zero-coord y quien escribe ahí podría cambiarla.

### Una clave que firma y no viaja

`ZERO_FACTORY_KEY` es distinta de `ZERO_PANEL_KEY`, la del link, y vive solo en el almacén de secretos de cada máquina, donde la carga la persona responsable. Cada pedido lleva una firma HMAC-SHA256 sobre el origen, el destino, la hora, un número de un solo uso y el cuerpo; la respuesta va firmada para ese pedido. Así:

- quien escucha o suplanta la dirección no obtiene la clave, y lo que conteste se descarta;
- un pedido de más de 5 minutos o repetido no tiene efecto, ni siquiera después de reiniciar;
- la ruta existe solo para el Host de `panelUrl`: por el túnel público responde 404, y ninguna sesión del navegador reemplaza la firma.

Se descartó reenviar la clave o la cookie del panel: una máquina impostora se quedaría con el acceso de la persona responsable. También un token fijo en una cabecera, que viaja en cada pedido y se puede repetir.

### La máquina que tiene el trabajo ejecuta y valida

Responder, reintentar, descartar y detener corren allá con las mismas operaciones que una acción local, después de comprobar que su copia es la que cuenta. El panel muestra el resultado o el rechazo. Fusionar sigue siendo de esa máquina.

### zero-coord como respaldo

Una máquina que no contesta en 3 segundos figura «sin conexión» con su último registro de `status/<id>`, que ahora lleva también el motivo, el pull request y el costo, y no frena a las demás. Solo las respuestas se encolan en `decisions/`, porque van atadas a su pregunta y no se pueden aplicar dos veces ni a otra cosa. Las demás acciones se deshabilitan: una orden de detener aplicada horas después podría caer sobre un trabajo que ya cambió. Si se corta la respuesta a una de ellas, el panel dice que no sabe si se aplicó y no la reenvía.

Para que la desconexión no le gane a una respuesta que espera, una pregunta vencida recibe su respuesta por defecto recién después de un pase que haya leído las decisiones, con un máximo de 60 minutos.

## Qué cambia respecto del ADR 0007

- Las máquinas pueden conectarse entre sí, solo si se configura. Lo compartido (quién tiene cada trabajo, la cola, el avance) sigue únicamente en zero-coord, y sin esta conexión todo funciona como antes.
- Desde el panel, lo que se hace sobre un trabajo de otra máquina conectada es inmediato. La terminal y el chat siguen usando zero-coord.
- Detener, descartar, reintentar y ver la traza ya no obligan a ir a la máquina que tiene el trabajo.

## Consecuencias

- Quien tenga la clave de la fábrica puede actuar en todas las máquinas. Cambiarla es cargar la nueva en cada una; mientras tanto, las que no coinciden figuran sin conexión.
- Con http, la firma protege la integridad pero no oculta el contenido: hace falta una red cifrada, como la de Tailscale.
- Los relojes con más de 5 minutos de diferencia impiden la conexión.
- No se comprueba a qué dirección resuelve un nombre permitido: se confía en el DNS de la red privada.
- La ruta depende de que quien publica el puerto conserve el Host original. La sintaxis de `tailscale serve` de la guía y ese comportamiento no se pudieron comprobar contra la documentación oficial ni con Tailscale real al escribir esto; `zero panel fabrica` lo muestra en cada instalación, como una máquina sin respuesta.
