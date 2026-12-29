# Spec Delta

## ADDED Requirements

### Requirement: Sección de la revisión de interfaz en los dos README
README.md and README.es.md SHALL each have one `###` section whose heading contains `stations.ui`, placed right after the `checkMutation` section and right before the `performance` section, with a YAML block that turns the option on for a line through `stations: { ui: { globs: [...] } }`, identical in both files.

#### Scenario: Misma ubicación en los dos idiomas
- **WHEN** se leen los encabezados `##` y `###` de README.md y README.es.md
- **THEN** en ambos, el encabezado que contiene (`stations.ui`) sigue inmediatamente al que contiene (`checkMutation`) y precede inmediatamente al que contiene (`performance`)

#### Scenario: Mismo bloque YAML
- **WHEN** se extraen los bloques de código de esa sección en cada README, sin quitar las cadenas entre comillas
- **THEN** cada sección tiene un bloque `yaml` que contiene `stations: { ui: { globs: [` y esa línea de configuración es idéntica en ambos

#### Scenario: El ejemplo es válido
- **WHEN** se interpreta el bloque YAML y el valor de `stations` de la línea se valida con el esquema `stations` de `LineSchema`
- **THEN** la validación pasa y `ui.globs` es una lista no vacía

### Requirement: Cuándo corre y qué archivos mira la revisión de interfaz
The `stations.ui` section of each README MUST say that it is off by default, that it runs after verify and the dependency check and before the reviewers only when the change touches a matching file, that `ui: {}` uses the default globs, and MUST list every default glob of `DEFAULT_UI_GLOBS`.

#### Scenario: Lista los patrones por defecto
- **WHEN** se recorre `DEFAULT_UI_GLOBS` de src/line/ui.ts y se busca cada patrón entre comillas invertidas en la sección de cada README
- **THEN** todos los patrones aparecen en las dos secciones

#### Scenario: Explica el encendido con los valores por defecto
- **WHEN** se lee la sección en cada README
- **THEN** contiene `ui: {}` entre comillas invertidas, nombra `verify` y dice que está apagada por defecto ("off by default" en inglés, "apagada por defecto" en español)

### Requirement: Qué recibe review y qué garantías tiene
The `stations.ui` section of each README MUST say that only the general review station receives the report (console errors, missing elements the specification asks for, and accessibility violations the base does not have), that what the page shows is treated as data and never as instructions, that whatever the agent writes in the work copy is discarded, and that zero asks for screenshots under the job's folder in `ZERO_HOME` and does not use a report that lists one elsewhere.

#### Scenario: Contenido en inglés
- **WHEN** se lee la sección `stations.ui` de README.md
- **THEN** contiene `review`, `ZERO_HOME`, "console errors", "accessibility", "never as instructions" y "discarded"

#### Scenario: Contenido en español
- **WHEN** se lee la sección `stations.ui` de README.es.md
- **THEN** contiene `review`, `ZERO_HOME`, "errores de consola", "accesibilidad", "nunca como instrucciones" y "se descarta"

### Requirement: Qué pasa sin navegador
The `stations.ui` section of each README MUST say that zero does not install a browser, that the engine must be able to start the development server and open a browser with read-only permissions, that after two tries without a usable report the review station is told the check could not be completed and the line goes on, and that this step never fails the attempt by itself.

#### Scenario: Límites en inglés
- **WHEN** se lee la sección `stations.ui` de README.md
- **THEN** contiene "does not install", "browser", "read-only", "two tries" y "never fails the attempt"

#### Scenario: Límites en español
- **WHEN** se lee la sección `stations.ui` de README.es.md
- **THEN** contiene "no instala", "navegador", "solo lectura", "dos intentos" y "nunca hace fallar el intento"

### Requirement: Ejemplo de rutas protegidas igual a los valores por defecto
The `protectedPaths` example line of README.md and README.es.md SHALL list exactly the default value of `limits.protectedPaths`, in the same order, including `.zero/**` right after `.github/**`.

#### Scenario: Los dos README muestran la lista completa
- **WHEN** se leen README.md y README.es.md
- **THEN** cada uno contiene la línea ` protectedPaths: [".github/**", ".zero/**", ".claude/**", ".agents/**", ".mcp.json", ".env", ".env.*", "**/*.pem", "**/*.key"]`

#### Scenario: El ejemplo coincide con la configuración
- **WHEN** se compara la lista de esa línea con `limits.protectedPaths` de una configuración que no la define
- **THEN** las dos listas son iguales

### Requirement: Toda opción de línea está documentada
The test suite MUST fail, naming the option and the README, when a key of `LineSchema` or a key of its `stations` object appears in README.md or README.es.md neither as a key in a YAML block nor in inline code.

#### Scenario: Todas las opciones actuales están documentadas
- **WHEN** el test recorre las claves de `LineSchema.shape` y las del objeto `stations` contra los dos README
- **THEN** la lista de opciones sin documentar es vacía para cada README

#### Scenario: Detecta una opción sin documentar
- **WHEN** la misma función de comprobación recibe una clave inventada que ningún README nombra
- **THEN** devuelve esa clave como faltante

#### Scenario: No acepta coincidencias parciales
- **WHEN** la función busca la clave `package` en un texto que solo tiene `zero package list`, `package.json` y `package:hello/note` entre comillas invertidas
- **THEN** devuelve `package` como faltante

#### Scenario: Acepta opciones comentadas en el YAML
- **WHEN** la función busca `jira` en un bloque YAML cuya única mención es una línea `# jira: { ... }`
- **THEN** la clave cuenta como documentada

### Requirement: Opciones remote y package documentadas
Both READMEs SHALL document the line option `remote` in the `lines:` entry of the factory file example, with its default `origin`, and SHALL say in the factory file section that `package` is written by zero on the lines a package creates and is not meant to be set by hand.

#### Scenario: remote en el ejemplo
- **WHEN** se lee el bloque YAML de la sección del archivo de la fábrica en cada README
- **THEN** la entrada de `lines:` contiene ` remote: origin`

#### Scenario: package explicado
- **WHEN** se lee el texto de esa sección en cada README, fuera de los bloques de código
- **THEN** contiene `package` entre comillas invertidas

### Requirement: Comentarios de src/config.ts junto a su declaración
In src/config.ts, the comments about research skills, the ui station, the mutation globs and the line platforms MUST each sit immediately above `ResearchLineSchema`, `UiLineSchema`, `DEFAULT_MUTATION_GLOBS` and `LINE_PLATFORMS` respectively, with no change to any declaration.

#### Scenario: Cada comentario sobre su declaración
- **WHEN** se lee src/config.ts
- **THEN** la línea anterior a `const ResearchLineSchema` empieza con `/** Research also names`, la anterior a `const UiLineSchema` con `/** The ui station:`, la anterior a `export const DEFAULT_MUTATION_GLOBS` con `/** What the mutation check mutates` y la anterior a `export const LINE_PLATFORMS` con `/** The platforms a line may say`

#### Scenario: Sin cambio de comportamiento
- **WHEN** se corren `npm run typecheck` y `npm test`
- **THEN** ambos pasan sin modificar ningún test de configuración existente
