# Tasks

## 1. Etapa 1: Pausa básica: estado, CLI, daemon y status

- [x] 1.1 Crear src/line-pause.ts (kv `line-paused:<nombre>`, linePaused, pausedLines, pauseLine, resumeLine).
- [x] 1.2 Agregar `zero line pause|resume <línea>` a src/cli.ts y a la ayuda.
- [x] 1.3 Hacer que el bucle de cola de src/daemon.ts saltee los trabajos de líneas en pausa sin finalizarlos.
- [x] 1.4 Agregar el aviso de pausa al texto de requestWork.
- [x] 1.5 Agregar FactoryStatus.pausedLines y la línea en formatStatus.
- [x] 1.6 Tests: pausa/reanudación/idempotencia/error, daemon once con dos líneas, requestWork y formatStatus.
- [x] 1.7 Cambio OpenSpec zero-835a297b (proposal, tasks, specs/factory-daemon/spec.md) y docs/agents/daemon.md.

## 2. Etapa 2: Las pasadas respetan la pausa

- [x] 2.1 Saltear las líneas en pausa en las pasadas de issues de GitHub, Linear, Jira y alertas de Dependabot.
- [x] 2.2 Saltearlas en scoutPass, researchPass (researchLines), unjamPass, urgentUnjamPass y el destrabe a demanda. Hacer que requestUnjam y requestInvestigation rechacen una línea en pausa.
- [x] 2.3 Saltear los trabajos de líneas en pausa en pollMerges (sin fundir, actualizar ni reintentar).
- [x] 2.4 Tests de cada grupo con los fakes existentes (fakeGitHub, fakeAgents, MergeApi falsa).
- [x] 2.5 Documentar en docs/agents/intake.md, night-shift.md y auto-merge.md.

## 3. Etapa 3: Chat, panel y README

- [x] 3.1 Agregar las herramientas MCP zero_line_pause y zero_line_resume.
- [x] 3.2 Mostrar las líneas en pausa en el panel, con el formulario por línea y la ruta POST /lines/pause.
- [x] 3.3 Tests de la herramienta MCP y de la ruta del panel.
- [x] 3.4 Documentar los comandos en README.md y README.es.md con la misma estructura (test/docs.test.ts) y en docs/agents/panel.md.
