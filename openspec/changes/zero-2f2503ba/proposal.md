# Proposal

## Why

Vas a poder abrir el panel en cualquiera de tus máquinas y ver ahí toda la fábrica: los trabajos de todas, su estado, por qué falló cada uno, las preguntas pendientes, la traza y el costo. Desde ese mismo panel vas a poder responder, reintentar, descartar o detener un trabajo de otra máquina. La acción se ejecuta en la máquina que tiene el trabajo, con las mismas validaciones que si la pidieras ahí. Para conectarlas, en el archivo de la fábrica de cada máquina escribís su dirección privada (por ejemplo, la de Tailscale) y guardás en todas la misma clave de la fábrica. Esa clave es distinta de la de tu link y nunca viaja por la red. zero no instala Tailscale: el README lo explica paso a paso. Si una máquina está dormida o sin red, el panel la muestra «sin conexión», con lo último que publicó, y sigue con las demás. Las respuestas que des quedan guardadas y se aplican cuando vuelva, sin que la pregunta venza antes de leerlas. Reintentar, descartar y detener quedan deshabilitados hasta que se reconecte. Alcanza con dejar el acceso desde el celular en una sola máquina para ver toda la fábrica.

## What Changes

- Panel unificado y en vivo de la fábrica distribuida
- Supuesto: Supuesto: «en vivo» es un estado de hasta 5 segundos al servir la página, que ya se refresca sola. No hay una conexión permanente entre máquinas.
- Supuesto: Supuesto: sin conexión, solo las respuestas se encolan. Reintentar, descartar y detener se deshabilitan, porque una orden vieja aplicada horas después podría caer sobre un trabajo que ya cambió o que tomó otra máquina.
- Supuesto: Supuesto: «sin vencer preguntas por eso» significa que la máquina lee las respuestas pendientes antes de vencerlas. Si nadie respondió, al volver se aplica la respuesta por defecto. El plazo no se extiende por el tiempo dormida.
- Supuesto: Con la coordinación caída, una pregunta puede vencer hasta 60 minutos más tarde que hoy. El máximo evita que la línea quede trabada.
- Supuesto: La vista en vivo necesita `distributed` con el sondeo aprobado, como la vista actual de toda la fábrica. La terminal y el chat siguen usando el último latido.
- Supuesto: Las direcciones salen de zero-coord y alguien con acceso a ese repositorio podría cambiarlas. Por eso se limitan a redes privadas, no se siguen redirecciones y la clave nunca se envía. No se comprueba a qué dirección resuelve un nombre permitido.
- Supuesto: Con http, la firma protege la integridad pero no oculta el contenido. La guía debe decir que conviene usarlo dentro de una red cifrada como Tailscale, no en una red local compartida.
- Supuesto: Los relojes con más de 5 minutos de diferencia impiden la conexión. El mensaje de rechazo lo menciona.
- Supuesto: Quien tenga la clave de la fábrica puede actuar en todas las máquinas. Para cambiarla hay que cargar la nueva en cada una y, mientras tanto, las que no coinciden figuran sin conexión.
- Supuesto: No se pudo comprobar la sintaxis actual de `tailscale serve` ni que conserve el Host original, del que depende la ruta entre máquinas. Hay que verificarlo contra la documentación oficial. Las pruebas no usan Tailscale real.
- Supuesto: El costo cambia mientras un trabajo corre, así que el resumen puede escribirse en cada latido. Redondear a centavos lo limita y sigue pasando por el medidor de GitHub.
- Supuesto: Las máquinas con una versión anterior de zero ignoran los campos nuevos y figuran sin dirección hasta actualizarse.
- Supuesto: `openspec/specs/` no tiene `distributed-factory`: vive en cambios sin archivar. Por eso los requisitos van como agregados con nombres nuevos.

## Capabilities

### New Capabilities
- `distributed-factory`: Panel unificado y en vivo de la fábrica distribuida

### Modified Capabilities

## Impact

Generado por zero para el trabajo 2f2503ba.
