# Tasks

## 1. Etapa 1: Dirección, clave y resumen publicado

- [x] 1.1 En src/config.ts agregar `distributed.panelUrl` opcional, con un validador de direcciones privadas en un módulo sin dependencias de app.ts, para que lo use también src/coord/protocol.ts.
- [x] 1.2 Agregar el campo opcional de dirección a `MachineRecord`, escribirlo en `heartbeat` desde `coordPass` y validarlo en `readMachine`, descartando solo ese campo si es inválido.
- [x] 1.3 Agregar a `StatusJob` los campos opcionales `reason`, `pullRequest` y `costUsd`; completarlos en `ownStatusJob` y `ownStatus` (limpiar el texto entero antes de cortarlo) y validarlos en `statusJob`, usando el patrón de `pullRequestOf` para la dirección.
- [x] 1.4 Mostrar esos campos, escapados, en `factoryJobPage`, `awayLine` y `formatFactoryJob`.
- [x] 1.5 En src/panel/key.ts agregar la lectura y creación de `ZERO_FACTORY_KEY` (mínimo 32 caracteres), y en src/cli.ts el comando `zero panel fabrica clave` con su ayuda.
- [x] 1.6 Pruebas en test/config.test.ts, test/coord-protocol.test.ts y test/coord-status.test.ts, incluidos registros sin los campos nuevos.

## 2. Etapa 2: Conexión autenticada entre paneles

- [x] 2.1 Crear src/panel/peer.ts: firma HMAC-SHA256 de pedidos y respuestas con etiquetas distintas por sentido, comparación en tiempo constante, ventana de 5 minutos y números de un solo uso (en memoria para lecturas, en kv con limpieza para acciones).
- [x] 2.2 Agregar el cliente con conector inyectable: 3 segundos para lecturas, 30 para acciones, sin redirecciones, con tamaño máximo de respuesta y validación estricta.
- [x] 2.3 Servir `POST /peer` en src/panel/server.ts antes de las rutas con sesión: 404 sin clave, sin `panelUrl` o con otro Host; 401 con firma inválida; cuerpo limitado; operaciones `status` (el resultado de `ownStatus`) y `job` (detalle y `trace`, limpios y con tope).
- [x] 2.4 Rechazar en `job` los trabajos cuya copia que cuenta es de otra máquina (`jobElsewhere`).
- [x] 2.5 Pruebas en test/panel-peer.test.ts con dos servidores en 127.0.0.1 y un conector que traduce las direcciones anunciadas: firmas, repetición, Host, impostora y ausencia de claves en capturas y logs.

## 3. Etapa 3: Vista en vivo de toda la fábrica

- [ ] 3.1 Crear un concentrador de máquinas (en src/panel/peer.ts o un módulo vecino) que consulte en paralelo, reutilice estados de hasta 5 segundos y espere 15 tras una falla; guardarlo como campo opcional en memoria de `FactoryContext`.
- [ ] 3.2 Hacer que `factoryView` y `proposalsElsewhere` usen el registro en vivo en lugar del guardado de esa máquina, y agregar a `JobMachine` el estado de conexión.
- [ ] 3.3 Actualizar el concentrador antes de servir `/`, `/requests`, `/proposals` y `/job/<id>`, sin llegar nunca a las personas invitadas.
- [ ] 3.4 Mostrar en el bloque Máquinas y junto a cada trabajo si la máquina está en vivo o sin conexión, con la hora del último resumen, y avisar si falta la clave o la dirección.
- [ ] 3.5 Mostrar en `factoryJobPage` el pedido, la entrega, el costo y la traza remotos, o un aviso si no se pudieron traer.
- [ ] 3.6 Agregar `zero panel fabrica` para comprobar la conexión con cada máquina.
- [ ] 3.7 Pruebas: cambio visible sin pase de coordinación, una máquina que no contesta, reconexión, redirección, escapado, túnel y una sola máquina sin cambios.

## 4. Etapa 4: Acciones en la máquina dueña

- [ ] 4.1 Agregar la operación de acción a `/peer`: responder (con `askedAt`), reintentar, descartar y detener, llamando a `answer`, `retryJob`, `discardJob` con `PanelOptions.merges` y `stop`, tras comprobar con `jobElsewhere` que la copia local es la que cuenta.
- [ ] 4.2 Crear en app.ts las operaciones que eligen entre ejecutar en local, enviar a la máquina conectada o tratarla como sin conexión, y usarlas en `/job/<id>/*` y `/requests/<id>/*`, incluida la confirmación de detener para trabajos remotos.
- [ ] 4.3 Agregar la ruta y el botón `/job/<id>/retry` para trabajos locales y remotos.
- [ ] 4.4 Con la máquina sin conexión, o si se corta una respuesta, usar la cola de `answerAnywhere`; mostrar las otras tres acciones deshabilitadas con el motivo y rechazarlas también en el servidor.
- [ ] 4.5 Ante un corte en reintentar, descartar o detener, decir que el resultado es desconocido, sin reenviar.
- [ ] 4.6 Pruebas de cada acción, sus rechazos, la pérdida de dueño, los cortes, la repetición y la cola.

## 5. Etapa 5: Preguntas que no vencen por la desconexión

- [ ] 5.1 Guardar en kv el comienzo del último pase en el que `decisionsPass` terminó de leer y aplicar las decisiones (src/coord/pass.ts).
- [ ] 5.2 En `expireQuestions` (src/daemon.ts), con `coordReady` y coordinación en uso, esperar un pase comenzado después del vencimiento, con un máximo de 60 minutos desde que el daemon la vio vencida.
- [ ] 5.3 Conservar el comportamiento actual sin `distributed` y en corridas `once` sin coordinación inyectada.
- [ ] 5.4 Pruebas en test/coord-daemon.test.ts con reloj controlado: vuelve con respuesta, vuelve sin respuesta, coordinación inalcanzable y una sola máquina.

## 6. Etapa 6: Documentación y guía de Tailscale

- [ ] 6.1 Escribir docs/adr/0011-panel-entre-maquinas.md con la decisión: conexión directa firmada, clave que no viaja, zero-coord como respaldo, y qué cambia respecto del ADR 0007.
- [ ] 6.2 Actualizar docs/agents/distributed.md y docs/agents/panel.md, corrigiendo que detener, descartar y la traza quedan solo en la máquina dueña.
- [ ] 6.3 Agregar en README.md y README.es.md, dentro de Several machines / Varias máquinas, la guía paso a paso: instalar Tailscale por cuenta propia, iniciar sesión, activar MagicDNS, publicar el puerto local con `tailscale serve`, escribir `panelUrl`, crear y copiar la clave, reiniciar, comprobar con `zero panel fabrica` y dejar `zero panel remote on` en una sola máquina.
- [ ] 6.4 Corregir en ambos README los párrafos que dicen que las máquinas nunca se conectan entre sí y el punto de la hoja de ruta sobre red privada; verificar los comandos contra la documentación oficial de Tailscale si hay acceso.
- [ ] 6.5 Extender test/docs.test.ts con las piezas de la guía, y correr typecheck, las pruebas, la compilación y la validación de OpenSpec.
