# Tasks

## 1. Implementación

- [x] 1.1 En src/line/verify.ts, agregar una función que quite las secuencias CSI y OSC, con OSC terminada en BEL o en `ESC \` y contenido con espacios, en tiempo lineal. Por ejemplo `/\x1b\[[0-?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b\n]*(?:\x07|\x1b\\)/g`. Si se prefiere `util.stripVTControlCharacters`, comprobar con los tests que cubre los casos OSC en Node 22.
- [x] 1.2 En `verifyChange`, limpiar `r.output` apenas vuelve el comando (dentro de `once` o justo después), para que `machineTrouble`, `dropNodeWarnings` y el recorte `slice(-MAX_FEEDBACK)` trabajen sobre el texto limpio.
- [x] 1.3 Agregar tests en test/line-parts.test.ts usando la opción `run` de `verifyChange` con resultados armados: colores, OSC, tiempo límite, recorte, reintento por timeout partido por colores y aviso de Node coloreado. Escribir ESC como `\x1b` en el código del test.
- [x] 1.4 Contar el comportamiento en el punto de `src/line/verify.ts` de docs/agents/production-line.md: la salida de un comando fallido se limpia de secuencias ANSI antes de detectar problemas de la máquina y de recortar.
