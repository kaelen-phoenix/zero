# Spec Delta

## ADDED Requirements

### Requirement: Indicación para ponerse al día
Con commits fundidos faltantes, `installAdvice` MUST indicar `zero actualizar` y, con `selfUpdate.enabled` apagado, también prenderlo; con selfUpdate prendido NO MUST sugerirlo. Si solo está vieja la compilación MUST indicar `npm run build` y no `zero actualizar`; al día devuelve texto vacío. `zero estado`, el panel y el resumen SHALL mostrarla, y `FactoryStatus` SHALL llevar si selfUpdate está prendido.

#### Scenario: atrasada con selfUpdate apagado
- **WHEN** installAdvice recibe {behind: 3} y selfUpdate apagado
- **THEN** el texto contiene `zero actualizar` y `selfUpdate.enabled`
