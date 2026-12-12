# Proposal

## Why

Si lo prendés, zero mantiene encendida una sesión remota de un cliente de chat con agente (primero Claude Code con Remote Control) en tu máquina, para que puedas hablarle desde el celular u otra computadora. Está apagado por defecto y se configura con `remoteSession` en el archivo de la fábrica o en `zero setup`. Zero la enciende al arrancar la fábrica, con tu login normal del cliente (no guarda tokens) y sin modos que aprueban todo. Cada `checkMinutes` verifica que el proceso siga vivo y, si el cliente lo permite, que la sesión siga conectada. Si se cae, la reinicia con espera creciente y un tope de intentos; si no puede, lo muestra como traba con el motivo y qué hacer. Si ya abriste una sesión a mano, la detecta y la vigila sin matarla ni duplicarla. `zero status`, el briefing, el panel y una herramienta del chat muestran si está activa, desde cuándo, la última verificación, la máquina y cómo conectarte. Hay comandos `zero remoto on|off|status`. Con varias máquinas corre en una sola (`machine`), y con respaldo usa la concesión de las estaciones, así que nunca hay dos iguales. También avisa de los riesgos (tapa cerrada, acceso a la máquina desde afuera). Codex y OpenCode quedan declarados como "sin equivalente verificado", y zero lo dice claramente.

## What Changes

- Supervised remote chat-client session
- Supuesto: The exact Claude Code Remote Control command and a way to check it is connected could not be verified offline; they are isolated in the adapter and the connection check is optional (liveness only when the CLI offers nothing).
- Supuesto: Codex, OpenCode and other clients could not be researched on the web in this run. They are declared as having no adapter, and zero says so. A real adapter is a follow-up once an equivalent is confirmed.
- Supuesto: The request wants adapters 'under integrations/', but those folders hold only docs and examples and the core test forbids importing from them. Assumption: the adapter code lives in src/engines/ (where engine-specific behaviour is allowed) and integrations/<client>/ holds its documentation.
- Supuesto: `keepAwake` (job 53db2d4f) does not exist in src/ yet. Assumption: this change only warns about sleep and lid closed and uses a keep-awake setting if one exists. Keeping the machine awake is a follow-up.
- Supuesto: The failover reuses stationLeasePass, which is keyed by package and station. Assumption: a reserved pseudo-package name (e.g. `zero`/`remote-session`) is used for the lease, checking that stationSegments accepts it, without making a real station.
- Supuesto: Name chosen: `zero remoto` (Spanish, like `zero actualizar`, `zero fusionar`) and `remoteSession` in the file; `zero mcp remote` is a different feature and stays unchanged.
- Supuesto: The maximum number of retries and the backoff cap are assumed (e.g. 5 attempts, cap 1 hour) and are fixed in code, not configurable.
- Supuesto: A session adopted from a person cannot be restarted by zero without risking a duplicate; when it disappears zero starts its own. `off` never kills an adopted session.
- Supuesto: Existing wording tests: user-facing text says 'vos' or 'la persona responsable'; documentation in the third person must not say 'owner'.
- Supuesto: The suite is slow in this environment (traba repetida: npm test over 120 min); the tests of this change must use a simulated client and memoryCoord, with no real processes, network or sleeps.

## Capabilities

### New Capabilities
- `remote-session`: Supervised remote chat-client session

### Modified Capabilities

## Impact

Generado por zero para el trabajo 9ac985ce.
