# Spec Delta

## Purpose

Vas a poder abrir el panel en cualquiera de tus máquinas y ver ahí toda la fábrica: los trabajos de todas, su estado, por qué falló cada uno, las preguntas pendientes, la traza y el costo. Desde ese mismo panel vas a poder responder, reintentar, descartar o detener un trabajo de otra máquina. La acción se ejecuta en la máquina que tiene el trabajo, con las mismas validaciones que si la pidieras ahí. Para conectarlas, en el archivo de la fábrica de cada máquina escribís su dirección privada (por ejemplo, la de Tailscale) y guardás en todas la misma clave de la fábrica. Esa clave es distinta de la de tu link y nunca viaja por la red. zero no instala Tailscale: el README lo explica paso a paso. Si una máquina está dormida o sin red, el panel la muestra «sin conexión», con lo último que publicó, y sigue con las demás. Las respuestas que des quedan guardadas y se aplican cuando vuelva, sin que la pregunta venza antes de leerlas. Reintentar, descartar y detener quedan deshabilitados hasta que se reconecte. Alcanza con dejar el acceso desde el celular en una sola máquina para ver toda la fábrica.

## ADDED Requirements

### Requirement: Dirección privada del panel en el archivo de la fábrica
El bloque `distributed` SHALL aceptar un campo opcional `panelUrl` con una dirección http o https sin usuario, contraseña, ruta, consulta ni fragmento, cuyo host sea privado (10/8, 172.16/12, 192.168/16, 100.64/10, fc00::/7, un nombre sin puntos, o terminado en `.ts.net`, `.local` o `.internal`), y SHALL rechazar cualquier otra con un mensaje en español.

#### Scenario: Dirección de Tailscale
- **WHEN** el archivo tiene `distributed.panelUrl: http://pc-vieja.mi-red.ts.net:4848`
- **THEN** la configuración se carga y conserva esa dirección

#### Scenario: Dirección no permitida
- **WHEN** `panelUrl` es `https://example.com`, `http://127.0.0.1:4848`, `http://169.254.169.254`, `http://u:p@pc:4848` o `http://pc:4848/ruta`
- **THEN** la carga falla con un error que nombra `distributed.panelUrl`

### Requirement: El latido anuncia cómo llegar al panel
El latido de una máquina con `panelUrl` SHALL llevar esa dirección en `machines/<id>`, y quien lo lee MUST descartar una dirección que no cumpla la misma regla sin descartar el resto del latido.

#### Scenario: Se anuncia
- **WHEN** una máquina con `panelUrl` completa un pase de coordinación
- **THEN** su registro `machines/<id>` contiene la dirección y las demás máquinas la guardan en su lista

#### Scenario: Sin dirección
- **WHEN** la máquina no tiene `panelUrl`
- **THEN** su latido es el de antes, sin ese campo

#### Scenario: Dirección inválida en zero-coord
- **WHEN** un latido leído trae `http://169.254.169.254` como dirección
- **THEN** la máquina figura en la lista sin dirección y nunca se le hace un pedido

### Requirement: Clave de la fábrica en el almacén de secretos
La clave entre máquinas SHALL ser el secreto `ZERO_FACTORY_KEY`, independiente de `ZERO_PANEL_KEY`, leído solo del almacén de secretos, y con menos de 32 caracteres MUST tratarse como ausente; sin ella no SHALL haber conexión entre paneles.

#### Scenario: Crear la clave
- **WHEN** se corre `zero panel fabrica clave` en una máquina sin clave
- **THEN** se crea una clave aleatoria en el almacén, distinta de la del panel, y se muestra en la terminal con la indicación de cargarla en las demás con `zero secret set ZERO_FACTORY_KEY`

#### Scenario: Clave corta o ausente
- **WHEN** falta `ZERO_FACTORY_KEY` o tiene menos de 32 caracteres
- **THEN** no sale ningún pedido a otra máquina, la ruta entre máquinas responde 404 y el resumen del panel dice qué falta

### Requirement: Las claves no viajan ni se escriben
Ni la clave de la fábrica ni la clave o la cookie del panel MUST aparecer en un pedido o respuesta entre máquinas, en un registro de zero-coord ni en los logs.

#### Scenario: Captura completa
- **WHEN** una prueba captura los pedidos y respuestas entre dos máquinas, los registros de coordinación y los logs mientras se abre el panel y se ejecuta una acción, también con una clave equivocada
- **THEN** en ninguno aparece `ZERO_FACTORY_KEY`, `ZERO_PANEL_KEY` ni la cookie `zero_panel`

### Requirement: Pedidos y respuestas autenticados entre máquinas
Todo pedido entre máquinas SHALL ir firmado con HMAC-SHA256 de la clave de la fábrica sobre la máquina de origen, la de destino, la hora, un número de un solo uso y el cuerpo; quien lo recibe MUST rechazar sin efecto una firma inválida, otro destino, una hora a más de 5 minutos o un número repetido, y quien pregunta MUST descartar una respuesta que no esté firmada para ese pedido.

#### Scenario: Firma inválida
- **WHEN** llega un pedido firmado con otra clave, con el cuerpo cambiado, para otra máquina o con hora de hace 6 minutos
- **THEN** la respuesta es 401, sin datos, y ningún trabajo cambia

#### Scenario: Acción repetida
- **WHEN** se reenvía idéntico un pedido de detener ya atendido, incluso después de recrear el servidor del panel
- **THEN** se rechaza y no se ejecuta otra vez

#### Scenario: Máquina impostora
- **WHEN** la dirección anunciada contesta con un resumen sin firma válida
- **THEN** su contenido no se muestra y la máquina figura sin conexión

### Requirement: La ruta entre máquinas solo existe en la dirección privada
La ruta entre máquinas SHALL responder 404 cuando el Host del pedido no es el de `panelUrl` de esa máquina, y una sesión del panel o de una persona invitada no SHALL reemplazar la firma.

#### Scenario: Por el túnel
- **WHEN** un pedido bien firmado llega con el Host del túnel público
- **THEN** la respuesta es 404

#### Scenario: Con sesión y sin firma
- **WHEN** un navegador con la cookie de quien está a cargo o de una persona invitada llama a la ruta sin firma
- **THEN** no recibe datos ni se ejecuta nada

### Requirement: El panel muestra en vivo los trabajos de todas las máquinas
Al servir el resumen, Pedidos, Propuestas o la página de un trabajo, el panel SHALL usar un estado de cada máquina alcanzable pedido hace no más de 5 segundos, sin esperar el próximo latido, y SHALL mostrar para cada trabajo su máquina, estado, motivo, pregunta, pull request y costo cuando existen.

#### Scenario: Cambio inmediato
- **WHEN** un trabajo de A pasa a fallido y, sin otro pase de coordinación, se vuelve a pedir el resumen de B pasados 5 segundos
- **THEN** B lo muestra fallido, con su motivo, su costo y la máquina A

#### Scenario: Textos hostiles
- **WHEN** el motivo o el título que cuenta A contiene HTML
- **THEN** B lo muestra escapado

### Requirement: Traza y detalle de un trabajo de otra máquina
La página de un trabajo que tiene otra máquina conectada SHALL mostrar su pedido, motivo, entrega, costo y traza pedidos a esa máquina en ese momento, limpios de secretos y rutas locales, y escapados.

#### Scenario: Traza remota
- **WHEN** se abre en B `/job/<id>` de un trabajo de A con estaciones registradas
- **THEN** la página muestra la traza y el costo que da A

#### Scenario: Trabajo que ya no está ahí
- **WHEN** A responde que la copia que cuenta es de otra máquina
- **THEN** la página muestra el último resumen conocido y avisa que no pudo traer la traza

### Requirement: Una máquina que no responde no frena a las demás
El panel SHALL consultar a las máquinas en paralelo, con un límite de 3 segundos por consulta y sin seguir redirecciones, SHALL marcar «sin conexión» a la que falla mostrando su último resumen de zero-coord, y no SHALL volver a consultarla antes de 15 segundos.

#### Scenario: Una dormida y otra despierta
- **WHEN** A no contesta nunca, C contesta y se abre el resumen de B
- **THEN** la página llega en menos de 5 segundos, con C en vivo y A «sin conexión», con los trabajos y la hora de su último resumen

#### Scenario: Redirección
- **WHEN** la dirección de A responde con una redirección
- **THEN** no se hace ningún pedido al destino y A figura sin conexión

#### Scenario: Reconexión
- **WHEN** A vuelve a contestar y pasan 15 segundos
- **THEN** el siguiente resumen la muestra en vivo

### Requirement: El resumen publicado lleva motivo, pull request y costo
El registro `status/<id>` SHALL incluir por trabajo, cuando existen, el motivo (limpio de rutas y secretos, hasta 2000 caracteres), la dirección del pull request y el costo en dólares redondeado a centavos, y los lectores SHALL seguir aceptando registros sin esos campos.

#### Scenario: Trabajo fallido
- **WHEN** A publica un trabajo fallido cuyo motivo contiene la ruta del repositorio y un token
- **THEN** el registro lleva el motivo sin la ruta ni el token, y el costo

#### Scenario: Versión anterior
- **WHEN** se lee un registro `status/<id>` sin los campos nuevos
- **THEN** sus trabajos se muestran como hasta ahora

#### Scenario: Dirección falsa
- **WHEN** un registro trae como pull request una dirección `javascript:` o que no es un pull request de GitHub
- **THEN** el registro no se acepta y no se genera ningún enlace

### Requirement: Las acciones se ejecutan y validan en la máquina dueña
Responder, reintentar, descartar y detener un trabajo de otra máquina conectada SHALL ejecutarse en esa máquina con las mismas operaciones y validaciones que una acción local, y el panel SHALL mostrar su resultado o su rechazo.

#### Scenario: Aprobar
- **WHEN** desde B se aprueba la pregunta de un trabajo de A conectada
- **THEN** el trabajo vuelve a la cola en A sin esperar un latido y no se crea ninguna decisión en zero-coord

#### Scenario: Acciones sobre el trabajo
- **WHEN** desde B se reintenta un trabajo fallido, se descarta uno en espera y se detiene uno en marcha de A
- **THEN** en A quedan, respectivamente, en cola, detenido y con el pedido de detención, y B no crea copias

#### Scenario: Rechazo de la dueña
- **WHEN** desde B se descarta un trabajo en marcha o se responde una pregunta que ya cambió
- **THEN** A no cambia nada y B muestra el motivo que da A

#### Scenario: Ya no es la dueña
- **WHEN** el trabajo de A fue tomado por otra máquina antes de llegar la acción
- **THEN** A la rechaza sin efecto

### Requirement: Reintentar desde el panel
La página de un trabajo fallido SHALL ofrecer «Reintentar», tanto para uno local como para uno de otra máquina conectada, con la misma operación que `zero reintentar`.

#### Scenario: Trabajo local
- **WHEN** se envía el formulario Reintentar de un trabajo local fallido con especificación
- **THEN** vuelve a la cola desde su checkpoint

#### Scenario: No se puede
- **WHEN** se envía para un trabajo entregado sin problemas en su pull request
- **THEN** no cambia nada y la página muestra el motivo del rechazo

### Requirement: Acciones con la máquina sin conexión
Cuando la máquina dueña no está conectada, una respuesta SHALL encolarse en zero-coord para que la aplique al volver, y reintentar, descartar y detener SHALL aparecer deshabilitadas con el motivo, sin efecto aunque se envíe el formulario.

#### Scenario: Respuesta encolada
- **WHEN** A no responde y desde B se aprueba su pregunta
- **THEN** B avisa que se entrega cuando A vuelva, publica una única decisión y A la aplica en su siguiente pase

#### Scenario: Corte a mitad de una respuesta
- **WHEN** A aplica la respuesta pero el resultado no llega a B
- **THEN** B la deja encolada y A no la aplica por segunda vez

#### Scenario: Detener sin conexión
- **WHEN** A no responde y se envía a B el formulario de detener su trabajo
- **THEN** B explica que la máquina está sin conexión y no guarda ninguna orden

#### Scenario: Corte a mitad de otra acción
- **WHEN** se pierde la respuesta de A a un reintento, un descarte o una detención
- **THEN** B dice que no sabe si se aplicó y no la reenvía sola

### Requirement: Una pregunta no vence por la desconexión
Con la coordinación activa, una máquina MUST NOT vencer una pregunta hasta haber leído y aplicado las decisiones de zero-coord en un pase comenzado después de su vencimiento, con un máximo de 60 minutos desde que el daemon la vio vencida.

#### Scenario: Vuelve con una respuesta esperando
- **WHEN** A vuelve después del vencimiento y en zero-coord hay una aprobación para esa pregunta
- **THEN** se aplica la aprobación y no la respuesta por defecto

#### Scenario: Vuelve sin respuesta
- **WHEN** A completa un pase posterior al vencimiento y no hay decisión
- **THEN** se aplica la respuesta por defecto

#### Scenario: Coordinación inalcanzable
- **WHEN** pasan 60 minutos de la primera vez que se la vio vencida sin ningún pase completo
- **THEN** se aplica la respuesta por defecto

#### Scenario: Una sola máquina
- **WHEN** no hay `distributed`
- **THEN** la pregunta vence en su momento, como hoy

### Requirement: Acceso desde afuera en una sola máquina
Con el acceso remoto activado en una sola máquina, su panel SHALL mostrar los trabajos de todas y permitir actuar sobre ellos, y el navegador MUST comunicarse solo con esa máquina.

#### Scenario: Desde el celular
- **WHEN** se pide por el túnel de B, con sesión, el resumen y la página de un trabajo de A
- **THEN** se ven los datos de A, y ningún formulario, script ni conexión de la página apunta a la dirección de A

#### Scenario: Personas invitadas
- **WHEN** una persona invitada pide la página de un trabajo de A o envía una acción sobre él
- **THEN** recibe el mismo 404 de siempre y no sale ningún pedido hacia A

### Requirement: Compatibilidad sin conexión configurada
Sin `distributed`, el panel no SHALL hacer pedidos a otras máquinas ni mostrar datos de conexión; con `distributed` y máquinas sin dirección, SHALL seguir mostrando sus trabajos y entregando respuestas por zero-coord.

#### Scenario: Una sola máquina
- **WHEN** se abre el panel sin `distributed`
- **THEN** no hay pedidos salientes ni textos de conexión

#### Scenario: Máquina sin dirección
- **WHEN** A no anuncia `panelUrl` y tiene una pregunta pendiente
- **THEN** B la muestra con su último resumen y la respuesta sale por zero-coord

### Requirement: Comprobar la conexión desde la terminal
`zero panel fabrica` SHALL mostrar la dirección de esta máquina, si tiene la clave y, para cada otra máquina, si está conectada, sin dirección, sin respuesta o rechazó la firma, sin mostrar la clave.

#### Scenario: Claves distintas
- **WHEN** la otra máquina responde 401
- **THEN** el texto pide revisar que `ZERO_FACTORY_KEY` sea la misma y que los relojes estén en hora

### Requirement: Documentación con guía de Tailscale
`README.md` y `README.es.md` SHALL explicar con la misma estructura y los mismos bloques cómo configurar Tailscale paso a paso, `panelUrl`, la clave, la comprobación, el acceso desde el celular en una sola máquina y qué pasa sin conexión; `docs/agents/distributed.md` y `docs/agents/panel.md` SHALL describir el comportamiento.

#### Scenario: Guía completa en ambos idiomas
- **WHEN** corren las pruebas de documentación
- **THEN** ambos README contienen `tailscale serve`, `panelUrl`, `ZERO_FACTORY_KEY`, `zero panel fabrica` y `zero panel remote on`, dicen que zero no instala Tailscale, y ya no dicen que las máquinas nunca se conectan entre sí
