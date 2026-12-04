# Spec Delta

## ADDED Requirements

### Requirement: Pausar y reanudar una línea
La fábrica MUST permitir pausar y reanudar una línea por su nombre. La pausa se guarda en el estado de ZERO_HOME con su hora de inicio y no en el archivo de la fábrica. Pausar dos veces o reanudar una línea que no está en pausa SHALL no fallar e informar el estado. Una línea que no existe SHALL dar un error.

#### Scenario: pausar y reanudar
- **WHEN** se llama pauseLine(ctx, "newoman") y después resumeLine(ctx, "newoman")
- **THEN** linePaused(store, "newoman") devuelve una fecha ISO después de pausar y undefined después de reanudar

#### Scenario: línea desconocida
- **WHEN** se llama pauseLine(ctx, "no-existe")
- **THEN** lanza un error que nombra las líneas existentes, y no se escribe nada en el estado

#### Scenario: pausar dos veces
- **WHEN** se pausa una línea que ya estaba en pausa
- **THEN** no lanza error, conserva la hora de inicio original y el texto dice que ya estaba en pausa

### Requirement: Los trabajos en cola esperan
El daemon SHALL no empezar ningún trabajo en cola de una línea en pausa. Esos trabajos SHALL quedar en estado queued, sin fallar ni cerrarse, y empezar con normalidad cuando la línea se reanude. Los trabajos de otras líneas SHALL seguir arrancando.

#### Scenario: pedido en línea pausada
- **WHEN** con la línea A en pausa se pide un trabajo para A y otro para B y corre una vuelta del daemon (once)
- **THEN** el trabajo de B corre y el de A sigue queued

#### Scenario: reanudar
- **WHEN** se reanuda A y corre otra vuelta del daemon
- **THEN** el trabajo de A empieza

#### Scenario: aviso al pedir
- **WHEN** requestWork se llama para una línea en pausa
- **THEN** el trabajo se crea queued y el texto devuelto dice que la línea está en pausa y que el pedido espera hasta reanudarla

### Requirement: Sin entrada de pedidos externos
Las pasadas de issues de GitHub, Linear y Jira y la de alertas de Dependabot MUST saltear las líneas en pausa: no crean trabajos de esas líneas ni comentan en sus issues. Las demás líneas SHALL procesarse igual.

#### Scenario: issue de GitHub
- **WHEN** una línea en pausa tiene un issue abierto con su etiqueta y corre la pasada de issues
- **THEN** no se crea ningún trabajo para ese issue y no se publica ningún comentario. Al reanudar la línea, la siguiente pasada crea el trabajo

#### Scenario: alerta de Dependabot
- **WHEN** una línea en pausa con securityAlerts.mode jobs tiene una alerta abierta y corre la pasada de alertas
- **THEN** no se crea ningún trabajo para esa alerta

### Requirement: Sin turno noche
El scout, la investigación y el destrabe (de noche, de día urgente o pedido a demanda) SHALL saltear las líneas en pausa. Un pedido a demanda de investigación o destrabe que nombra una línea en pausa SHALL rechazarse con un motivo.

#### Scenario: scout
- **WHEN** corre scoutPass con una línea en pausa y otra activa
- **THEN** el agente scout corre solo para la línea activa

#### Scenario: destrabe
- **WHEN** corre unjamPass con una línea en pausa
- **THEN** la línea en pausa no recibe diagnóstico

#### Scenario: pedido a demanda
- **WHEN** requestUnjam o requestInvestigation nombran una línea en pausa
- **THEN** devuelven ok false con un motivo que dice que la línea está en pausa

### Requirement: Sin merges ni actualizaciones
La pasada de merges automáticos (pollMerges) MUST no fundir, actualizar con la base ni reintentar los pull requests de trabajos de una línea en pausa. Los SHALL dejar como están hasta reanudarla.

#### Scenario: pull request listo
- **WHEN** un trabajo entregado de una línea en pausa con autoMerge tiene su pull request listo para fundir y corre pollMerges
- **THEN** no se llama a merge ni a la actualización de la rama en la MergeApi falsa para ese pull request

### Requirement: Estado visible
zero status, el estado del chat y el panel SHALL mostrar cada línea en pausa con la hora de inicio y la cantidad de trabajos en cola que esperan.

#### Scenario: estado
- **WHEN** una línea está en pausa con un trabajo en cola
- **THEN** FactoryStatus.pausedLines incluye {line, since, queued: 1} y formatStatus contiene el nombre de la línea y la palabra "en pausa"

### Requirement: Chat y panel
El chat (MCP) SHALL tener las herramientas zero_line_pause y zero_line_resume, y el panel SHALL tener un formulario para pausar o reanudar cada línea. Ambos usan las mismas operaciones que la CLI.

#### Scenario: herramienta del chat
- **WHEN** se llama zero_line_pause con line "newoman"
- **THEN** la línea queda en pausa y la respuesta lo dice

#### Scenario: panel
- **WHEN** se envía POST /lines/pause con line=newoman y state=on y después state=off, con la sesión válida
- **THEN** la línea queda en pausa y después reanudada, y la página vuelve con el mensaje correspondiente
