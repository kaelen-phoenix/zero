# Proposal

## Why

El panel y las tareas periódicas de la fábrica van a dejar de releer todo el historial para mostrar o buscar unas pocas cosas. La lista «Pedidos» va a leer como máximo los 200 trabajos que muestra (cuando la fábrica tiene una sola máquina), el registro de invitados va a leer solo la página que se ve, y las búsquedas internas por prefijo van a usar el índice de la base. En pantalla no cambia nada: mismos datos, mismo orden y mismos enlaces. La base existente suma un índice nuevo sola, la primera vez que se abre, sin tocar los datos. No se midieron tiempos: la mejora es que el trabajo deja de crecer con el historial.

## What Changes

- Leer por índice las claves por prefijo y solo las filas que muestra el panel
- Supuesto: No se midieron tiempos ni se pudo ejecutar SQLite en esta estación: los planes de consulta esperados son un razonamiento y los tests tienen que confirmarlos. Si `+status` o `+line` no alcanzan, `INDEXED BY jobs_created` es una alternativa válida.
- Supuesto: Con una línea que tiene pocos trabajos, la lectura recorre el índice por fecha hasta juntar 200 y puede pasar por todo el historial, aunque solo devuelve las filas mostradas. Se acepta: no es peor que hoy y evita un índice más.
- Supuesto: Con los filtros «activos» y «esperando», SQLite puede ordenar aparte los trabajos vivos, que son pocos; por eso no se exige un plan sin ordenamiento en esos casos.
- Supuesto: Diferencia deliberada en un borde: hoy un prefijo con caracteres fuera del plano básico (emojis) no encuentra claves más largas, porque JavaScript y SQLite cuentan distinto. La búsqueda por rango las encuentra. Los prefijos literales que se revisaron en el código son ASCII; los que llevan nombres de repositorios, equipos o proyectos no se comprobaron.
- Supuesto: La primera página del registro de invitados puede figurar como SCAN en el plan aunque se detenga en 201 filas, porque recorre la clave primaria al revés; los tests deben comprobar el límite y no la ausencia de SCAN en ese caso.
- Supuesto: El índice nuevo se crea al abrir la base por primera vez, con una demora única según el historial, y suma un costo mínimo al crear trabajos. Una versión anterior de zero puede seguir usando la misma base.
- Supuesto: Con varias máquinas, «Pedidos» sigue leyendo todo el historial, como pide la propuesta.

## Capabilities

### New Capabilities
- `control-panel`: Leer por índice las claves por prefijo y solo las filas que muestra el panel

### Modified Capabilities

## Impact

Generado por zero para el trabajo f78f97fa.
