# Spec Delta

## Purpose

Cuando pedís `zero liberar <commit>` sin indicar versión, zero mira la versión que declara el package.json de ese commit. Si es mayor que la última versión liberada, publica esa; si es igual o menor, sigue con el siguiente parche como hasta ahora. Antes de pedirte confirmación, el resumen avisa en castellano si la etiqueta que se va a publicar no coincide con la versión del package.json del commit, así el desajuste se ve antes de publicar una etiqueta que no se puede mover.

## ADDED Requirements

### Requirement: Versión declarada mayor
When no version is requested and the commit's package.json declares a valid X.Y.Z version greater than the newest released version, `zero liberar` MUST publish the tag of the declared version.

#### Scenario: package.json adelantado
- **WHEN** the newest release is v0.2.3, the commit's package.json says 0.3.0 and release is run with only the commit
- **THEN** the remote gets tag v0.3.0 at that commit and no mismatch warning is shown

### Requirement: Versión declarada igual o menor
When no version is requested and the declared version is not greater than the newest release, or package.json is missing or invalid, `zero liberar` SHALL publish nextPatch of the newest release (as before).

#### Scenario: package.json atrasado o igual
- **WHEN** the newest release is v1.2.0 and package.json says 0.4.2 (or 1.2.0)
- **THEN** the tag v1.2.1 is published

#### Scenario: sin package.json válido
- **WHEN** the commit has no package.json or it is not JSON
- **THEN** the tag is nextPatch and no warning is shown

#### Scenario: primera versión
- **WHEN** there are no releases
- **THEN** behaviour is unchanged: the declared version or the first version is used

### Requirement: Aviso de desajuste
Before asking for confirmation, the summary shown MUST include a Spanish warning when the tag to publish differs from the valid version in the commit's package.json, whether the version was requested explicitly or not, and SHALL NOT warn when they match or package.json has no valid version.

#### Scenario: etiqueta distinta
- **WHEN** package.json says 0.4.2 and the tag to publish is v1.2.1 or an explicit 2.0.0
- **THEN** the said text contains a warning naming 0.4.2 and the tag

#### Scenario: coincide
- **WHEN** the tag equals the package.json version
- **THEN** the said text has no warning

#### Scenario: el aviso no bloquea
- **WHEN** a warning is shown and the answer is yes
- **THEN** the tag is still pushed
