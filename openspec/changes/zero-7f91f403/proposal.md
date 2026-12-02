# Proposal

## Why

Cada línea puede prender un revisor de accesibilidad con `accessibility: true` en el archivo de la fábrica. Viene apagado. Con la opción prendida pasan dos cosas. build recibe una lista de controles de accesibilidad (la skill `zero:accessibility`). Y un revisor propio de zero lee cada cambio después de seguridad, en solo lectura, y marca lo que el cambio agrega: botones o imágenes sin nombre accesible, formularios sin etiqueta o con errores que no se anuncian, contraste bajo, foco invisible o un orden de tabulación roto, ARIA donde alcanzaba con HTML nativo, encabezados y landmarks mal armados, animaciones que no respetan el movimiento reducido y objetivos táctiles chicos. Para cada problema indica el archivo, la línea y el arreglo. Solo frena el cambio ante un hallazgo verificado alto o crítico con confianza 8 o más. Lo demás queda registrado y el cambio sigue. La lista cita solo fuentes oficiales (W3C/WAI, WAI-ARIA APG, MDN, web.dev). No se instala nada ni se manda nada afuera.

## What Changes

- Revisor de accesibilidad propio de zero (zero:accessibility), opcional por línea
- Supuesto: Assumption: when both options are on, the order is performance, then accessibility, then the other custom agents. The request only says 'after security'.
- Supuesto: Assumption: the runner's kv of non-blocking findings and the `## Rendimiento` pull-request section stay performance-only (runner.ts:1279 checks the name `performance`). The accessibility reviewer gets no pull-request section in this change, and there is no on-demand accessibility audit.
- Supuesto: Assumption: agents/build.md gets no new always-on accessibility rule, because the request only gives build the skill on lines that turn it on. Adding one would change build on every line.
- Supuesto: Reserving the name `accessibility` refuses an existing factory file that already has a custom agent with that name, but only once some line turns the option on.
- Supuesto: A wrong or dead URL in the skill would not be caught: the tests check only the host. The builder must cite pages it knows exist (WCAG 2.2 Understanding pages, the APG, MDN, web.dev).
- Supuesto: Wording checks: README text must address 'you'/'vos'. Only agent instructions may say 'owner'.

## Capabilities

### New Capabilities
- `accessibility-review`: Revisor de accesibilidad propio de zero (zero:accessibility), opcional por línea

### Modified Capabilities

## Impact

Generado por zero para el trabajo 7f91f403.
