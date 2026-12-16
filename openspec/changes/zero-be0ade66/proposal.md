# Proposal

## Why

Si la máquina se duerme por inactividad, la fábrica se detiene. Con este cambio zero puede evitarlo sin permisos de administrador, en macOS, Windows y Linux. Hay una opción nueva en el archivo de la fábrica, `keepAwake`, con tres valores: `working` (por defecto: la máquina se mantiene despierta solo mientras hay trabajos corriendo o una estación de paquete en marcha), `always` (mientras la fábrica esté encendida) y `off` (como hoy). La pantalla puede apagarse y bloquearse igual. La opción se pregunta en `zero setup` y se cambia desde el panel. En Linux hay además `keepAwakeLid: true`, apagada por defecto, que también evita la suspensión al cerrar la tapa (avisa del calor en laptops). El auxiliar que retiene la máquina (caffeinate, PowerShell o systemd-inhibit) muere cuando muere zero, y el daemon nuevo lo vuelve a tomar tras un reinicio o una autoactualización. Si la herramienta no existe (Linux sin systemd, contenedor Docker, servidor que nunca duerme), zero no hace nada y `zero status` lo dice una vez, sin error. `zero status` y el panel muestran "mantiene la máquina despierta (N trabajos corriendo)" o "la máquina puede dormirse", y avisan que cerrar la tapa en macOS y Windows duerme la máquina igual y que en una fábrica distribuida otra máquina retoma los trabajos. Se documenta en README.es.md, README.md y docs/agents.

## What Changes

- Mantener la máquina despierta mientras zero trabaja (keepAwake)
- Supuesto: Windows and macOS helpers cannot be run in Linux CI: tests cover the command choice and use a fake spawner; real behaviour is unverified on those platforms.
- Supuesto: Windows PowerShell waiting on a pid with Add-Type must not require admin or an execution policy change; pass the script with -NoProfile -NonInteractive -Command (not a file) to avoid policy issues.
- Supuesto: macOS `-s` only works on AC power; assumed detected via `pmset -g batt` through an injectable probe, falling back to omitting -s when unknown.
- Supuesto: `systemd-inhibit` must be probed for systemd presence (ENOENT or no /run/systemd/system); a failing inhibit (no active session) is treated as unavailable, not an error.
- Supuesto: Helper tied to zero's pid: Linux/Windows helpers wait on the pid (e.g. `tail --pid` / `Wait-Process`); Linux uses `systemd-inhibit ... tail --pid=<pid> -f /dev/null` or sleep loop, so on other-than-GNU userland it may be unavailable, treated as no-op.
- Supuesto: Stations of packages count as work only while a pass is in flight in the daemon; self-update switching is not counted as work.
- Supuesto: Setting keepAwake from the panel is allowed because the request asks for it; the chat gets no tool for it, consistent with the autostart convention. Panel auth is unchanged.
- Supuesto: AGENTS.md is not edited: behaviour goes in docs/agents/daemon.md and panel.md.
- Supuesto: Using 'working' as default changes behaviour for existing installs (machine stays awake during jobs); accepted since it is the requested default.
- Supuesto: test/wording.test.ts: public texts must say 'vos'/'la persona responsable', not 'owner'.

## Capabilities

### New Capabilities
- `keep-awake`: Mantener la máquina despierta mientras zero trabaja (keepAwake)

### Modified Capabilities

## Impact

Generado por zero para el trabajo be0ade66.
