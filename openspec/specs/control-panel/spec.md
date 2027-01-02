# control-panel Specification

## Purpose
Permite ver y manejar la fábrica desde el navegador, en la computadora o en el celular, con un panel que sirve el daemon en la propia máquina. Define quién entra y con qué (la persona responsable con la clave del panel, los invitados con la suya, el chat remoto y las otras máquinas de la fábrica con su propia autenticación), cómo se rechazan los pedidos de otros sitios y cómo se abre el panel desde afuera por un túnel.

## Requirements

### Requirement: Panel en el navegador
Mientras la fábrica está en marcha, el daemon SHALL servir un panel en la dirección `panel.host` (`127.0.0.1` por defecto) y el puerto `panel.port` (4848 por defecto; `0` lo desactiva). El panel SHALL mostrar:
- el estado de la fábrica;
- los trabajos esperando, en curso, en cola y terminados;
- el detalle de cada trabajo con su traza y sus salidas;
- el informe de salidas;
- el informe para la persona responsable.

Las páginas SHALL funcionar en la pantalla de un celular.

#### Scenario: Resumen
- **WHEN** la persona responsable abre el panel con la fábrica en marcha
- **THEN** ve el nivel efectivo, el presupuesto de hoy y los trabajos con su estado, con los mismos números que `zero status`

### Requirement: Acciones desde el panel
Desde el panel la persona responsable SHALL poder:
- pedir un trabajo;
- aprobar o rechazar una consulta;
- detener un trabajo;
- detener y reanudar la fábrica;
- bloquear, permitir o quitar un sitio de las reglas de salida;
- cambiar el modo de salida.

Cada acción SHALL usar la misma operación que la CLI.

#### Scenario: Aprobar desde el celular
- **WHEN** un trabajo espera una respuesta y la persona responsable toca "Aprobar"
- **THEN** el trabajo vuelve a la cola con la aprobación registrada, igual que con `zero approve`

### Requirement: Acceso con clave
Las páginas y las acciones del panel MUST exigir una sesión válida; sin ella SHALL responder 401 con la página de ingreso. Las únicas rutas que se atienden sin esa sesión son las del requisito "Rutas con autenticación propia".

`zero panel` SHALL mostrar un link con la clave en el fragmento de la URL. La página SHALL borrar la clave de la barra de direcciones y canjearla por una cookie de sesión `HttpOnly` y `SameSite=Strict`, y también `Secure` cuando el pedido llega por `https`.

#### Scenario: Sin clave
- **WHEN** alguien abre la dirección del panel sin sesión
- **THEN** la respuesta es 401 y ve solo la página de ingreso, sin ninguna información de la fábrica

#### Scenario: Con el link
- **WHEN** la persona responsable abre el link que mostró `zero panel`
- **THEN** la clave desaparece de la barra de direcciones y la página queda con una cookie de sesión `HttpOnly` y `SameSite=Strict`

### Requirement: Rutas con autenticación propia
Estas rutas MUST atenderse sin exigir la sesión del panel, cada una con su propia autenticación:
- `POST /login`: la clave del panel o la de un invitado; con cualquier otra responde 401.
- `/mcp`, del chat remoto: un token `Bearer` vigente emitido por zero; sin él responde 401.
- `/.well-known/oauth-*`, `/oauth/register`, `/oauth/token` y `/oauth/revoke`, del chat remoto: lo que indica el protocolo OAuth, sin sesión.
- `POST /peer`, de las otras máquinas de la fábrica: la firma hecha con la clave de la fábrica, `ZERO_FACTORY_KEY`. Se atiende antes de mirar cualquier sesión, y ninguna sesión reemplaza la firma.

`/oauth/authorize` sí MUST exigir la sesión de la persona responsable, y SHALL entregar un código solo ante un POST del mismo origen con `confirm=1`.

Las rutas del chat remoto MUST responder 404 mientras está apagado. `/peer` MUST responder 404 cuando la conexión entre máquinas no está configurada en esta máquina o el pedido llega a otra dirección, y 401 cuando la firma no es válida.

#### Scenario: Chat remoto sin token
- **WHEN** el chat remoto está encendido, el túnel está abierto y llega un pedido a `/mcp` sin un token `Bearer` válido, aunque traiga la cookie de sesión del panel
- **THEN** la respuesta es 401

#### Scenario: Chat remoto apagado
- **WHEN** el chat remoto está apagado y llega un pedido a `/mcp` o a `/oauth/token`
- **THEN** la respuesta es 404

#### Scenario: Autorizar una conexión sin sesión
- **WHEN** el chat remoto está encendido, el túnel está abierto y alguien abre `/oauth/authorize` sin la sesión de la persona responsable
- **THEN** la respuesta es 401 con la página de ingreso y no se entrega ningún código

#### Scenario: Otra máquina con una firma inválida
- **WHEN** la conexión entre máquinas está configurada y llega a su dirección un `POST /peer` con una firma que no corresponde a `ZERO_FACTORY_KEY`, aunque traiga la cookie de sesión del panel
- **THEN** la respuesta es 401 y no se ejecuta nada

### Requirement: Acceso limitado de los invitados
Un invitado SHALL entrar por `POST /login` con su propia clave, distinta de la del panel. Su sesión MUST alcanzar solo su página de inicio, las pestañas de paquetes que se le dieron y sus archivos, las acciones de paquetes que se le dieron y `/logout`. Cualquier otra ruta del panel MUST responder 404. `/oauth/authorize` MUST tratarlo como a alguien que no entró.

Revocar a un invitado MUST cortar su acceso desde el pedido siguiente. Rotar la clave del panel con `zero panel rotate` MUST NOT cortar las sesiones de los invitados.

#### Scenario: Página que no se le dio
- **WHEN** un invitado con sesión abre `/requests` o una pestaña de paquete que no se le dio
- **THEN** la respuesta es 404

#### Scenario: Clave del panel rotada
- **WHEN** la persona responsable ejecuta `zero panel rotate`
- **THEN** la sesión de un invitado sigue funcionando con el mismo alcance

#### Scenario: Invitado revocado
- **WHEN** la persona responsable revoca a un invitado que tiene la sesión abierta
- **THEN** su pedido siguiente responde 401 y su clave deja de servir para entrar

### Requirement: Guarda y rotación de la clave
zero SHALL guardar la clave del panel en el llavero del sistema o, dentro de un contenedor, en el almacén cifrado del volumen de la fábrica. MUST NOT escribirla en texto plano en ningún archivo ni en registros.

`zero panel rotate` SHALL reemplazar la clave guardada. Los links anteriores y las sesiones anteriores de la persona responsable MUST dejar de servir en 10 segundos como máximo.

#### Scenario: Clave rotada
- **WHEN** la persona responsable ejecuta `zero panel rotate` y pasan 10 segundos
- **THEN** los links anteriores y sus sesiones anteriores ya no funcionan

### Requirement: Acceso remoto temporal
`zero panel remote on` SHALL abrir un túnel rápido de Cloudflare hacia el panel, con una dirección `https` al azar, y mostrar su link con la clave. El daemon SHALL mantener el túnel mientras esté activado y, si se cae, reabrirlo con esperas crecientes de hasta 5 minutos. `zero panel remote off` SHALL cerrarlo.

Si `cloudflared` no está disponible, en Windows x64 y en Linux x64 o arm64 zero SHALL descargarlo de las releases oficiales; MUST pedir confirmación antes, salvo con `--yes`, y en Windows MUST verificar su firma de Cloudflare antes de usarlo. En los demás sistemas SHALL indicar cómo instalarlo a mano, sin descargar nada.

#### Scenario: Ver la fábrica desde el celular
- **WHEN** la persona responsable ejecuta `zero panel remote on` y abre el link en el celular
- **THEN** ve el panel de su fábrica a través de `https`

#### Scenario: Cerrar el acceso
- **WHEN** la persona responsable ejecuta `zero panel remote off`
- **THEN** el túnel se cierra y el link remoto deja de responder

#### Scenario: Sistema sin descarga automática
- **WHEN** la persona responsable ejecuta `zero panel remote on` en macOS sin `cloudflared` instalado
- **THEN** zero muestra cómo instalarlo y no descarga nada

### Requirement: Dirección fija con un túnel con nombre
Con el acceso remoto activado, cuando están `panel.tunnel.hostname` en el archivo de la fábrica y el secreto `CLOUDFLARE_TUNNEL_TOKEN`, el daemon SHALL usar el túnel con nombre de Cloudflare en lugar del temporal, con la dirección `https://<panel.tunnel.hostname>`. SHALL publicar esa dirección recién cuando la conexión del túnel quedó registrada, y reabrirlo con las mismas esperas que el temporal.

El token MUST llegar a `cloudflared` solo por su entorno, nunca en sus argumentos. Sin el token, zero SHALL usar el túnel temporal e informar que falta el secreto.

#### Scenario: Con dirección y token
- **WHEN** el acceso remoto está activado con `panel.tunnel.hostname` y `CLOUDFLARE_TUNNEL_TOKEN`, y la conexión queda registrada
- **THEN** el link remoto usa `https://<panel.tunnel.hostname>` y sigue siendo el mismo después de reiniciar la fábrica

#### Scenario: Sin token
- **WHEN** está `panel.tunnel.hostname` pero falta `CLOUDFLARE_TUNNEL_TOKEN`
- **THEN** se abre el túnel temporal y el estado del túnel dice que falta el secreto

### Requirement: Política de referrer same-origin
Las páginas HTML del panel MUST declarar la política de referrer `same-origin`, tanto en el encabezado `Referrer-Policy` de su respuesta como en el meta `referrer`, y MUST NOT declarar `no-referrer`. Las redirecciones y las respuestas de `/mcp` y `/peer` no son páginas y no llevan esa política.

#### Scenario: Encabezado de la respuesta
- **WHEN** se pide `GET /` con una sesión válida
- **THEN** el encabezado `referrer-policy` de la respuesta es exactamente `same-origin`

#### Scenario: Meta de la página
- **WHEN** se lee el HTML de `GET /` con una sesión válida
- **THEN** contiene `<meta name="referrer" content="same-origin">` y no contiene `no-referrer`

### Requirement: Acciones del propio panel aceptadas
Una acción POST con sesión válida SHALL procesarse cuando su `Origin` coincide con el `Host`, cuando su `Origin` es `null` y `Sec-Fetch-Site` es `same-origin`, o cuando no trae `Origin`. En todos los casos, salvo que `Sec-Fetch-Site` indique un origen distinto.

#### Scenario: Origin igual al Host
- **WHEN** se hace `POST /request` con la cookie de sesión y `Origin` igual a la dirección del panel
- **THEN** la respuesta es 303 y queda un trabajo creado

#### Scenario: Origin null del mismo sitio
- **WHEN** se hace `POST /request` con la cookie de sesión, `Origin: null` y `Sec-Fetch-Site: same-origin`
- **THEN** la respuesta es 303 y queda un trabajo creado

#### Scenario: Sin Origin
- **WHEN** se hace `POST /request` con la cookie de sesión, sin `Origin` ni `Sec-Fetch-Site`
- **THEN** la respuesta es 303 y queda un trabajo creado

### Requirement: Pedidos de otros sitios rechazados
Una acción POST con sesión válida MUST responder 403 sin ejecutar nada cuando su `Origin` es de otro sitio, cuando `Sec-Fetch-Site` indica un origen distinto, o cuando su `Origin` es `null` y `Sec-Fetch-Site` no es `same-origin`.

#### Scenario: Origin null sin Sec-Fetch-Site
- **WHEN** se hace `POST /request` con la cookie de sesión y `Origin: null`, sin `Sec-Fetch-Site`
- **THEN** la respuesta es 403 y no se crea ningún trabajo

#### Scenario: Origin null con Sec-Fetch-Site none
- **WHEN** se hace `POST /request` con la cookie de sesión, `Origin: null` y `Sec-Fetch-Site: none`
- **THEN** la respuesta es 403 y no se crea ningún trabajo

#### Scenario: Origin de otro sitio
- **WHEN** se hace `POST /request` con la cookie de sesión y `Origin: https://evil.example`
- **THEN** la respuesta es 403 y no se crea ningún trabajo

#### Scenario: Origin de otro sitio aunque Sec-Fetch-Site diga same-origin
- **WHEN** se hace `POST /request` con la cookie de sesión, `Origin: https://evil.example` y `Sec-Fetch-Site: same-origin`
- **THEN** la respuesta es 403 y no se crea ningún trabajo

#### Scenario: Sec-Fetch-Site cross-site
- **WHEN** se hace `POST /request` con la cookie de sesión y `Sec-Fetch-Site: cross-site`, con o sin `Origin: null`
- **THEN** la respuesta es 403 y no se crea ningún trabajo
