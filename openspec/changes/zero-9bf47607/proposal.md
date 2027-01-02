# Proposal

## Why

El panel de control va a tener una especificación vigente en openspec/specs/control-panel/spec.md. Hoy sus reglas están repartidas en cambios sin archivar. Se archivan los dos cambios base (acceso y acciones, y origen de los pedidos) y se corrige lo que ya no coincide con el código: qué rutas no usan la sesión del panel y cómo se autentican, qué pueden ver los invitados, dónde se guarda la clave y el túnel con dirección fija. Un test corto avisa si se pierden las garantías de clave, rotación o rechazo de otros sitios. El panel funciona igual que antes, y los otros once cambios quedan para más adelante.

## What Changes

- Especificación vigente del panel (control-panel) a partir de sus dos cambios base
- Supuesto: Alcance: la especificación nueva cubre los dos cambios base y las correcciones necesarias para que sea cierta. Las pestañas y vistas de los otros once cambios siguen descritas solo en sus deltas hasta que se archiven.
- Supuesto: Invitados y túnel con nombre quedan resumidos en la especificación y detallados en zero-67e0e04c y zero-5a9eafd1. Al archivar esos cambios va a haber algo de repetición para unificar. Los nombres se eligen distintos para que el archivo no falle.
- Supuesto: La tarea 3.1 de add-control-panel (probar el panel por el túnel desde el celular) sigue sin marcar. Se archiva igual con `--yes`, como pide la propuesta, sin darla por hecha.
- Supuesto: Los requisitos de este trabajo hablan del contenido de la especificación, no de un comportamiento nuevo del panel. Al archivar este cambio se van a sumar a control-panel, y ahí conviene decidir si se conservan.
- Supuesto: El test comprueba que los textos estén, no que el código los cumpla. El comportamiento de clave, rotación y origen ya lo prueba test/panel.test.ts.
- Supuesto: Si `ZERO_PANEL_KEY` viene del entorno o de un Docker secret, ese valor gana sobre el guardado y `zero panel rotate` no lo reemplaza. Se supone que no es el uso normal: la especificación habla de la clave que guarda zero, y el caso va a los trabajos siguientes.
- Supuesto: En la estación spec no se pudo correr `npx openspec validate --all`. Si ya fallaba antes por otro cambio, build tiene que informarlo y no arreglarlo acá.

## Capabilities

### New Capabilities
- `control-panel`: Especificación vigente del panel (control-panel) a partir de sus dos cambios base

### Modified Capabilities

## Impact

Generado por zero para el trabajo 9bf47607.
