# Tasks

## 1. Etapa 1: Actualizar antes de fundir en la fusión automática y el tren

- [x] 1.1 Crear el cambio de OpenSpec
- [x] 1.2 Consultar behind antes de fundir y actualizar por takeBack con tope y motivo
- [x] 1.3 Retención de una actualización por repositorio
- [x] 1.4 Usar el mismo camino en unblock
- [x] 1.5 Tests: al día, atrás, misma migración, tope y turno; ajustar las pruebas existentes
- [x] 1.6 Documentar en docs/agents/auto-merge.md

## 2. Etapa 2: Borradores

- [x] 2.1 draft en PullRequestState, githubMerges, mergeDecision y watch
- [x] 2.2 El tren saltea las entradas en borrador
- [x] 2.3 Tests de borrador suelto, en tren y en zero fusionar
- [x] 2.4 Documentar

## 3. Etapa 3: zero fusionar y demonio

- [x] 3.1 MergeState.requested en mergeRequested, watchedJobs y takeBack
- [x] 3.2 Rechazo de un pull request ajeno atrasado
- [x] 3.3 El demonio corre pollMerges con pedidos o trenes pendientes y zero fusionar lo enciende
- [x] 3.4 Tests y documentación; correr typecheck, tests y openspec validate
