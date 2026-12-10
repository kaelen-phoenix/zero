# Proposal

## Why

Los servidores locales que levantan los tests dentro de la caja (127.0.0.1, localhost, ::1) dejan de contar como salidas sospechosas, así que un trabajo ya no falla ni queda esperando respuesta por culpa de sus propios tests. La puerta sigue bloqueando ese loopback (nunca lo deja salir) pero lo registra como un rechazo normal, que no afecta al trabajo. Las IP privadas reales (192.168.x.x, 10.x.x.x), los metadatos de la nube y los sitios sospechosos siguen bloqueados y marcados como sospechosos. La caja sigue recibiendo NO_PROXY/no_proxy con localhost,127.0.0.1,::1 para que el tráfico local ni siquiera llegue a la puerta, y eso queda cubierto por tests.

## What Changes

- Loopback traffic in the box is not suspicious
- Supuesto: proxyEnv already sets NO_PROXY with loopback, so the logged refusals come from clients that ignore NO_PROXY (or tests that clear the env); the root cause cannot be fixed in the gate. This change makes such traffic harmless to the job but those tests' connections through the gate still fail with 403 if the client really goes through the proxy; the builder should not assume the e2e box is available (no Docker in tests).
- Supuesto: Reclassifying loopback as not-allowed means the egress-suspicious alert no longer fires for an agent probing the gate's own loopback; accepted because the gate's loopback is not the owner's network and the connection is still refused.
- Supuesto: A name that resolves to loopback (DNS rebinding) is deliberately kept suspicious; `localhost` by name is handled before resolution.
- Supuesto: Existing test expectation for ::1 (suspicious/red local) must change; the allow list entry for 127.0.0.1 in the gate tests still works because allow precedes the loopback check.
- Supuesto: The '120 minutes npm test' blockage noted in townhall is a separate, unconfirmed problem.

## Capabilities

### New Capabilities

### Modified Capabilities
- `egress-gate`: Loopback traffic in the box is not suspicious

## Impact

Generado por zero para el trabajo c644b1b1.
