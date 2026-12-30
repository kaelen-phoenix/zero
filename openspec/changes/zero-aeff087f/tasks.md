# Tasks

## 1. Etapa 1: Declarar, validar y mostrar dependencias

- [x] 1.1 Cambio de OpenSpec
- [x] 1.2 Campo `after` en el store
- [x] 1.3 src/line/after.ts con parseo, validación y ciclos
- [x] 1.4 `--despues-de`, `after` en zero_request y rechazo para líneas de otra máquina
- [x] 1.5 Mostrar «espera a X» en CLI, chat y panel
- [x] 1.6 Tests de pedido, validación y vistas

## 2. Etapa 2: Respetar el orden y preguntar si se rompe

- [ ] 2.1 Pase de dependencias y su cableado en el daemon
- [ ] 2.2 Saltar retenidos en la cola y excluirlos de waitsItsTurn
- [ ] 2.3 Consulta `dependency` con respuesta y retiro
- [ ] 2.4 Tests del pase, del daemon y de las respuestas

## 3. Etapa 3: Fábrica distribuida y documentación

- [ ] 3.1 No publicar retenidos en la cola compartida
- [ ] 3.2 Datos de entrega en el registro de cierre y su lectura
- [ ] 3.3 Tests de coordinación
- [ ] 3.4 README.md, README.es.md y docs/agents/production-line.md
