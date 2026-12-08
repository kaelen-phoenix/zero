# Proposal

## Why

zero va a evitar que la máquina se duerma por inactividad mientras trabaja, en macOS, Windows y Linux, sin permisos de administrador. Hay una opción nueva en el archivo de la fábrica, `keepAwake`: `working` (por defecto: solo mientras hay trabajos corriendo o una estación de paquete en marcha), `always` (mientras la fábrica esté encendida) y `off` (como hoy). Se pregunta en `zero setup` y se cambia desde el panel. La pantalla se puede apagar y bloquear igual. En Linux hay una opción aparte, `keepAwakeLid` (apagada por defecto), para que cerrar la tapa tampoco suspenda, con aviso de calor en laptops. Si falta la herramienta (Linux sin systemd, un contenedor Docker, un servidor), zero no hace nada ni da error, y lo dice una vez en `zero status`. `zero status` y el panel muestran "mantiene la máquina despierta (N trabajos corriendo)" o "la máquina puede dormirse", y avisan que cerrar la tapa en macOS y Windows duerme la máquina igual y que, en una fábrica distribuida, otra máquina retoma sus trabajos. Se documenta en README.es.md, README.md y en docs/agents.

## What Changes

- Mantener la máquina despierta mientras zero trabaja (keepAwake)
- Supuesto: Windows and macOS helpers cannot be run on the Linux CI, so tests use a fake spawner and only check the chosen command and arguments.
- Supuesto: Linux helper uses `tail --pid` (GNU coreutils) to wait for zero's pid; on systems without it (e.g. busybox) the helper exits immediately and the state is treated as not holding; the fallback is the no-op message.
- Supuesto: `systemd-inhibit` may exist but fail (no logind in the session); an early helper exit is treated as unavailable after a short grace and not retried every tick.
- Supuesto: 'Package station in progress' is interpreted as the daemon's scheduled, on-demand and whenBusy station passes; their counts are added to the running jobs number shown, and the displayed N is jobs only plus stations as stated in the text.
- Supuesto: The panel is the owner's surface, so the POST route is not exposed to guests or to chat tools, consistent with `autostart`.
- Supuesto: The lid inhibitor is requested only on Linux; macOS/Windows only get the warning, no change.
- Supuesto: AGENTS.md is not edited (no new area); behaviour is documented in the existing area files.
- Supuesto: Previous townhall blockers (400 from the API, npm ci failures) were environmental and not related to this change.

## Capabilities

### New Capabilities
- `keep-awake`: Mantener la máquina despierta mientras zero trabaja (keepAwake)

### Modified Capabilities

## Impact

Generado por zero para el trabajo 53db2d4f.
