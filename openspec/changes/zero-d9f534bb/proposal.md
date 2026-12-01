# Proposal

## Why

Vas a poder darle a otra persona su propio link al panel, independiente de tu clave, que solo abre lo que le corresponde. Lo creás con `zero panel invitar <nombre> --solo <paquete o pestañas> [--parte <parte>]` o desde la nueva pestaña "Invitados" del panel. Un invitado ve únicamente las pestañas y formularios que ese paquete ofrece a invitados, y si le diste una parte (por ejemplo una categoría, como una marca), solo los datos de esa parte. No ve las líneas, el estado de la fábrica, los secretos, el chat remoto ni ninguna acción tuya (fundir, andon, aprobar, salidas, ajustes): todo eso le responde "sin acceso", y lo controla zero en el servidor, no el paquete. Cada paquete declara en su manifiesto qué pestañas y qué estaciones a demanda puede ofrecer a un invitado y si se pueden limitar por parte. Queda registrado todo lo que hace cada invitado (`zero panel registro <id>` y el panel), y al revocarlo (`zero panel revocar <id>` o desde el panel) su link y su sesión dejan de servir enseguida. Funciona igual por el túnel desde el celular, y nada de la base nombra un paquete en particular.

## What Changes

- Accesos de invitados al panel con alcance limitado
- Supuesto: Assumption: a guest's scope covers one package; the `--solo` list may not mix packages. 'Una parte de un paquete' is a category of its guest tabs (manifest `parts: true`), since categories are the only partition tabs have today.
- Supuesto: Assumption: 'formularios de un paquete' are the run and upload forms of on-demand stations the package offers to guests. Package tabs stay read-only.
- Supuesto: The guest's link is shown only once, when it is created, because only a hash is stored. If it gets lost, you revoke it and create a new one.
- Supuesto: Guests share the `zero_panel` cookie name, so a browser holds one session at a time. A guest who opens your link becomes the owner in that browser, which is expected.
- Supuesto: The per-guest log is a kv JSON array, so two requests landing at the same moment may race and drop one entry. That is acceptable for an activity log, not for an audit trail.
- Supuesto: A guest's text in a station run reaches package code and agents. It is cleaned with stationText like your own request, but the station should treat it as third-party data.
- Supuesto: test/wording.test.ts: visible text must not say 'dueño' or 'owner'. Use 'invitado' and 'vos'.
- Supuesto: Superseded on merge: main already carries the same feature from job 67e0e04c (change zero-67e0e04c, capability control-panel), with its own manifest shape (`guests: { scope, tabs, run, upload }`, item `scope`), guest store, routes, `/guests` tab, docs and tests. The merge of origin/main keeps that implementation as is and drops this branch's parallel one, since the two cannot coexist (same manifest key, same routes, same kv prefix) and main's tests must not be removed. This change keeps that implementation and its tests, and adds on top of it what this request asked and zero-67e0e04c lacks: `guests.stations` (on-demand stations offered whole), `guests.parts` (guests limited to a category of the tabs' items), `--parte`, comma lists in `--solo`, and revoking and reading the log by the guest's id. Details of this job's first design that contradict the shipped and tested behaviour (403 instead of 404 for pages out of reach, the cookie's value, a kv log of 200 entries instead of the guest_events table, `guest: { id, name, part }` in a station's pass) were dropped.
- Supuesto: This run did not execute the full Windows suite. The townhall notes say conflict tests can hit time limits, which has nothing to do with this change.

## Capabilities

### New Capabilities
- `panel-guest-access`: Accesos de invitados al panel con alcance limitado

### Modified Capabilities

## Impact

Generado por zero para el trabajo d9f534bb.
