# Tasks

## 1. Etapa 1: Diagnóstico y pregunta

- [x] 1.1 Crear el cambio de OpenSpec openspec/changes/zero-fcd36438/ y validarlo
- [x] 1.2 En automerge.ts, registrar el historial de arreglos en fixChecks y, al agotarse con unjam encendido, guardar el pedido kv rescue:<job> y dejar el pull request blocked sin comentar
- [x] 1.3 En unjam.ts, agregar RescueOutput (causa, diagnóstico, enfoque, dependsOn, paths, qué falta), el prompt de rescate y rescuePass con topes (uno por punta, presupuesto, andon, pausa, concurrency, prioridad); actualizar agents/unjam.md
- [x] 1.4 Conectar rescuePass en daemon.ts con test de cableado
- [x] 1.5 Al haber veredicto, publicar una sola vez la pregunta (en esta etapa para todas las causas) y mostrarla en el estado; con salida inválida, el mensaje de hoy
- [x] 1.6 Tests en test/rescue.test.ts y ajuste de los existentes

## 2. Etapa 2: Actualizar, relanzar y esperar

- [ ] 2.1 Aplicar la causa atrás de la base con takeBack refresh y sus topes
- [ ] 2.2 Aplicar la causa de entorno con un rerun más por punta, respetando el turno del repositorio
- [ ] 2.3 Aplicar la causa de dependencia: validar el otro pull request, esperarlo y después actualizar o relanzar
- [ ] 2.4 Cuando una acción no se puede o no alcanza, preguntar; no actuar sobre trabajos detenidos ni pull requests cerrados; tests de cada caso

## 3. Etapa 3: Último arreglo y documentación

- [ ] 3.1 Implementar el último arreglo único por trabajo: enfoque obligatorio, rutas protegidas rechazadas, sin approvals.integrate, attempt 0, marca prRefreshKey con checks y el enfoque, y comentario con la diferencia
- [ ] 3.2 Contarlo en unjamJobsLeft y esperar si no hay cupo
- [ ] 3.3 Tests, incluidos último arreglo fallido y ruta protegida
- [ ] 3.4 Actualizar docs/agents/auto-merge.md, docs/agents/initiative.md y los README si corresponde
