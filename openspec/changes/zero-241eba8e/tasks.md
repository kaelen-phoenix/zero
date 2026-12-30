# Tasks

## 1. Implementación

- [x] 1.1 Escribir primero las pruebas en test/learning.test.ts con el arnés de solicitudes de cambio de test/performance.test.ts: opción, contenido, ubicación, apagado, otras integraciones, citas, topes, limpieza, fallos, reanudación, costo y span.
- [x] 1.2 En src/config.ts, agregar `learning: z.boolean().default(true)` a la línea con su comentario, y definir el agente propio `learning` (solo lectura, no bloqueante, 15 turnos, 5 minutos, cadena de motores de los agentes propios) sin sumarlo a lineAgents ni reservar su nombre. Ajustar el tipo Omit de lineFromRepo en src/init.ts y lo que señale typecheck.
- [x] 1.3 Crear agents/learning.md en inglés, con las reglas de redacción para quien no programa, el uso de solo lectura y el tratamiento del diff como datos.
- [x] 1.4 Crear src/line/learning.ts con el esquema (archivos, partes con línea opcional, un concepto opcional con rango, qué probar), la validación contra los archivos y líneas agregadas del diff y el dibujado de la sección. Reutilizar o extraer la lectura de rangos de src/line/mutation.ts, sin sus filtros de extensiones y pruebas. Los fragmentos se leen de HEAD y usan una cerca más larga que cualquier serie de comillas invertidas que contengan.
- [x] 1.5 En ese módulo, limpiar cada texto del agente: una sola línea, topes, stripAttribution, HTML escapado y referencias de cierre de GitHub neutralizadas. Pasar la sección completa por publicText con los repositorios de todas las líneas.
- [x] 1.6 En src/line/finish.ts, agregar la clave kv de la explicación por trabajo y borrarla en finalizeJob junto a performanceFindingsKey.
- [x] 1.7 En src/line/runner.ts, llamar al agente después de buildLoop y antes del egressStop previo a integrar, solo si la línea abre una solicitud nueva y `learning` está activo. Usar el pedido, la especificación y `git diff <base>...HEAD`, con dos intentos (el segundo recibe los problemas de citas), reemplazo de motor con goesOn, tope de costo, descarte de escrituras, span y resultado guardado con el SHA de HEAD. Una interrupción se propaga; cualquier otro fallo solo se registra.
- [x] 1.8 Hacer que deliveryBody reciba la sección ya dibujada como último parámetro opcional y la ponga entre Closes/Refs y el pie, sin cambiar el texto cuando falta.
- [x] 1.9 Ajustar las pruebas existentes con `integrate: pull-request` que cuentan llamadas o costos exactos (por ejemplo test/runner.test.ts:753), con `learning: false` cuando la explicación no es lo que prueban. Fijar en test/agents.test.ts las reglas de agents/learning.md.
- [x] 1.10 Documentar en docs/agents/production-line.md, y en README.md y README.es.md con un apartado nuevo después del de accesibilidad y la opción en el ejemplo YAML de la línea. Sumar las comprobaciones a test/docs.test.ts.
- [x] 1.11 Correr npm run typecheck, npm test, npm run build y npx openspec validate --all, y corregir lo que falle.
