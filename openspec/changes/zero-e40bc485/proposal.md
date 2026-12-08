# Proposal

## Why

La fábrica se vigila y se recupera sola cuando la caja (Docker/Colima) falla. En cada pasada el demonio compara los contenedores zero-* con las ejecuciones vivas y elimina los huérfanos; al cortar un paso por tiempo confirma que el contenedor murió. Si Docker no puede matar un contenedor, no responde o la puerta de salida no tiene IP, la caja pasa a "no sana": los trabajos esperan en la cola (no fallan), zero status y el panel muestran la traba con el arreglo (`colima restart`) y, si lo habilitás con `box.autoRestartRuntime`, el runtime se reinicia solo cuando no hay trabajos en curso. La puerta se revisa en cada apertura y se recrea sin conflicto de nombre. Los errores de caja, puerta, Docker o falta de recursos en el setup devuelven el trabajo a la cola con espera, sin gastar intentos ni contar como fallo. Si la máquina está saturada por otro proceso no arrancan ejecuciones en caja y status lo dice. Los resúmenes de egress se calculan en SQL y las ráfagas de rechazos idénticos se agrupan en una fila con contador. `zero box doctor` revisa todo y dice qué hacer. Documentado en README.md y README.es.md.

## What Changes

- Robustez de la caja: vigilante, salud, puerta autorreparable y fallas de infraestructura sin intentos
- Supuesto: Alcance muy grande: se parte en 5 etapas; cada una debe dejar typecheck y tests en verde.
- Supuesto: Agrupar rechazos cambia el significado de una fila de egress (count); todos los lectores deben sumar count. `at` queda como primera vez del día y se agrega la última ocurrencia en `last_at`.
- Supuesto: Existente waitsForBox solo aplica dentro de contenedor; se asume que con la caja no sana también en el anfitrión los trabajos deben esperar (no caer a L2 local), solo si isolation es container.
- Supuesto: El reinicio del runtime se asume por detección: `colima restart` si hay Colima, reinicio de `podman machine` si Podman; otros runtimes solo muestran el arreglo. Es opt-in (default false) por la convención de no actuar sin consentimiento.
- Supuesto: Umbral de carga (box.maxLoadPerCore=3) y plazos de kill/cooldown son una interpretación razonable; configurables o constantes con tests inyectando reloj y loadavg.
- Supuesto: Clasificar 'falta de recursos' en setup es heurístico (timeout con carga alta, ENOMEM, ENOSPC, exit 137); una falla real de npm ci sigue contando.
- Supuesto: El contenedor que Docker no puede matar solo se resuelve reiniciando la VM: zero lo detecta y avisa pero no puede arreglarlo sin autoRestartRuntime.
- Supuesto: Esperas de reencolado necesitan un campo 'no antes de' en el trabajo; si no existe se agrega con migración o se usa kv, a decidir en la etapa 4.
- Supuesto: Las notas del townhall sobre errores 400 de spec no tienen relación con este pedido.

## Capabilities

### New Capabilities

### Modified Capabilities
- `isolation-box`: Robustez de la caja: vigilante, salud, puerta autorreparable y fallas de infraestructura sin intentos

## Impact

Generado por zero para el trabajo e40bc485.
