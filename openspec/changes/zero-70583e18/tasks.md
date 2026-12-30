# Tasks

## 1. Etapa 1: Actualizar antes de fundir en la fusión automática y el tren

- [ ] 1.1 Crear el cambio de OpenSpec
- [ ] 1.2 Consultar behind antes de fundir y actualizar por takeBack con tope y motivo
- [ ] 1.3 Retención de una actualización por repositorio
- [ ] 1.4 Usar el mismo camino en unblock
- [ ] 1.5 Tests: al día, atrás, misma migración, tope y turno; ajustar las pruebas existentes
- [ ] 1.6 Documentar en docs/agents/auto-merge.md

## 2. Etapa 2: Borradores

- [ ] 2.1 draft en PullRequestState, githubMerges, mergeDecision y watch
- [ ] 2.2 El tren saltea las entradas en borrador
- [ ] 2.3 Tests de borrador suelto, en tren y en zero fusionar
- [ ] 2.4 Documentar

## 3. Etapa 3: zero fusionar y demonio

- [ ] 3.1 MergeState.requested en mergeRequested, watchedJobs y takeBack
- [ ] 3.2 Rechazo de un pull request ajeno atrasado
- [ ] 3.3 El demonio corre pollMerges con pedidos o trenes pendientes y zero fusionar lo enciende
- [ ] 3.4 Tests y documentación; correr typecheck, tests y openspec validate
