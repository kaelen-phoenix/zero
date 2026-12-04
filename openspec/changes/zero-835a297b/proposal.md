# Proposal

## Why

Vas a poder pausar una línea con `zero line pause <línea>` y reanudarla con `zero line resume <línea>`. También vas a poder hacerlo desde el chat y desde el panel. Mientras una línea está en pausa, la fábrica no empieza trabajos nuevos en ella. No toma sus issues de GitHub, Linear ni Jira, no convierte sus alertas de Dependabot en trabajos y no la incluye en el turno noche (scout, investigación, destrabe). Tampoco funde ni actualiza sus pull requests. Los pedidos que hagas para esa línea se guardan en la cola y arrancan cuando la reanudes. Los issues siguen en GitHub y se toman después de reanudarla. `zero status`, el chat y el panel muestran qué líneas están en pausa, desde cuándo y cuántos trabajos esperan. Un trabajo que ya estaba corriendo cuando pausaste la línea termina normalmente. Cuando este cambio esté instalado, vas a pausar newoman con `zero line pause newoman`. La fábrica no lo hace sola.

## What Changes

- Pausar y reanudar una línea de producción
- Supuesto: La pausa vive en el kv de state.db de cada máquina, igual que el andon. En una fábrica distribuida solo vale en la máquina donde se pausó, y otra máquina podría tomar trabajos de esa línea.
- Supuesto: Interpretación de «los pedidos quedan en cola»: los pedidos directos (CLI, chat y paquetes) se crean queued y esperan. Los issues, Linear, Jira y alertas no se toman durante la pausa y entran por la pasada normal al reanudar, así que no se pierden.
- Supuesto: Los trabajos que ya corrían cuando se pausó la línea terminan su ejecución en curso; la pausa no los detiene. Para eso existe zero stop <id>.
- Supuesto: Un merge pedido explícitamente por la persona (zero merge / chat) no se bloquea; solo se frenan los automáticos.
- Supuesto: Pausar newoman es una acción operativa: no se hace en este cambio y hay que correr `zero line pause newoman` después de instalarlo.
- Supuesto: Recruiter y estaciones de paquetes no se mencionan en el pedido y no se tocan.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-daemon`: Pausar y reanudar una línea de producción

## Impact

Generado por zero para el trabajo 835a297b.
