# Spec Delta

## ADDED Requirements

### Requirement: Bloque «Pedíselo a tu IA» en la instalación
La sección #install de site/index.html SHALL mostrar, después de su título y antes de cualquier bloque de comandos, un bloque con el título traducible «Pedíselo a tu IA» (en inglés «Ask your AI»), el prompt completo en un <pre><code id="install-prompt" data-i18n="install.prompt"> y un <button type="button" class="copy" data-copy="install-prompt" data-i18n="install.copy">.

#### Scenario: Posición y estructura
- **WHEN** el test lee section('install')
- **THEN** el título, el elemento con id install-prompt y su botón Copiar aparecen antes de id="install-unix", y los bloques install-unix, install-windows e install-code siguen presentes con sus comandos y botones

#### Scenario: Textos traducidos
- **WHEN** se recorren las claves data-i18n de la sección y el EN de site/main.js
- **THEN** cada clave nueva tiene un valor en inglés no vacío y los tests existentes de completitud de traducción y de texto visible traducible pasan

### Requirement: Se copia el prompt del idioma elegido
El botón del bloque MUST copiar el texto completo del prompt en el idioma activo del sitio, con el mecanismo de copia existente.

#### Scenario: Español
- **WHEN** se ejecuta copyCode sobre el botón con un portapapeles falso y el documento en español (el textContent del destino es el del marcado)
- **THEN** writeText recibe exactamente el prompt en español y se anuncia el resultado en #announce

#### Scenario: Inglés y vuelta
- **WHEN** se aplica applyLanguage con en, se copia, y después con es
- **THEN** en inglés se copia EN['install.prompt'] y al volver el elemento tiene otra vez el prompt en español

#### Scenario: Sin marcado dentro del prompt
- **WHEN** se revisan el prompt en español del HTML y EN['install.prompt']
- **THEN** ninguno contiene los caracteres <, > ni &, así que lo que se copia es igual a lo que se lee

### Requirement: Aclaración de en qué chats sirve
El bloque SHALL tener una línea traducible que diga que el prompt sirve en chats que pueden usar la terminal de tu máquina (Claude Code, Codex, OpenCode, Antigravity, Cursor) y no en un chat web común.

#### Scenario: Los dos idiomas
- **WHEN** se leen la línea en el HTML y su valor en EN
- **THEN** ambos nombran Claude Code, Codex, OpenCode, Antigravity y Cursor y la palabra terminal, y aclaran que no sirve en un chat web común

### Requirement: El prompt revisa requisitos y pide consentimiento
El prompt MUST pedirle a la IA que detecte si el sistema es macOS, Linux o Windows, revise Node 22 o posterior, npm y git sin instalar nada, explique lo que falte y pida permiso antes de instalarlo, cuente en palabras simples qué va a hacer y espere el sí de la persona antes de cambiar nada.

#### Scenario: Contenido en los dos idiomas
- **WHEN** el test lee los dos prompts
- **THEN** ambos contienen macOS, Linux, Windows, Node 22, npm, git, `node --version`, `npm --version` y `git --version`, y las frases que piden permiso antes de instalar y esperar el sí antes de cambiar nada

### Requirement: El prompt instala sin depender de una terminal interactiva
El prompt MUST advertir que el instalador y `zero setup` necesitan una terminal interactiva y que la IA no debe correrlos, y SHALL ofrecer dos caminos: que la persona corra el instalador en su terminal (install.sh en macOS y Linux, install.ps1 en PowerShell) o que la IA siga los pasos manuales desde https://github.com/kaelen-phoenix/zero.

#### Scenario: Camino del instalador
- **WHEN** el test lee los dos prompts
- **THEN** ambos contienen `curl -fsSL https://zerointheloop.com/install.sh | sh` y `irm https://zerointheloop.com/install.ps1 | iex` indicados para que los corra la persona, y mencionan el mensaje o la necesidad de una terminal interactiva

#### Scenario: Camino manual
- **WHEN** el test lee los dos prompts
- **THEN** ambos contienen `git clone https://github.com/kaelen-phoenix/zero`, `npm install` y `npm run build` como comandos separados (sin &&), piden clonar en una carpeta permanente fuera del proyecto (~/.local/share/zero en macOS y Linux, %LOCALAPPDATA%\zero en Windows) y no tocar esa carpeta si ya existe y no es una copia de zero

#### Scenario: El instalador conserva su confirmación
- **WHEN** se corren los tests de test/installer.test.ts
- **THEN** pasan sin cambios y site/install.sh y site/install.ps1 no se modifican

### Requirement: El prompt configura el proyecto y el chat
El prompt MUST pedirle a la IA que pregunte qué proyecto sumar, corra `init` desde la carpeta de ese proyecto (o `line add` si la fábrica ya existe o el proyecto no quedó como línea), registre zero en el chat con `install`, siga lo que imprima para clientes que no sean Claude Code y prepare la caja con `box setup`.

#### Scenario: Sin comando zero
- **WHEN** el test lee los dos prompts
- **THEN** ambos explican que tras los pasos manuales no hay comando `zero` y que se usa `node` con la ruta completa a dist/cli.js de la carpeta de zero, corrido desde la carpeta del proyecto, y contienen init, line add, install y box setup, y piden abrir un chat nuevo después de install

#### Scenario: Caja sin terminal
- **WHEN** el test lee los dos prompts
- **THEN** ambos dicen que si `box setup` necesita confirmar o instalar algo, lo corre la persona en su terminal

### Requirement: El prompt comprueba y enseña el primer pedido
El prompt SHALL pedirle a la IA que compruebe la instalación con `zero --version` y `zero status` (o su forma con dist/cli.js) y explique cómo hacer el primer pedido desde el chat o con `zero request`, indicando que motores y credenciales se configuran con `zero setup` en la terminal de la persona.

#### Scenario: Contenido
- **WHEN** el test lee los dos prompts
- **THEN** ambos contienen `zero --version`, `zero status`, `zero request` y `zero setup`

### Requirement: El prompt protege secretos y confirmaciones
El prompt MUST prohibir pedir o mostrar contraseñas o tokens en el chat (esos pasos los hace la persona en su terminal), usar permisos de administrador o sudo, y saltear confirmaciones (por ejemplo con --yes o -y).

#### Scenario: Prohibiciones
- **WHEN** el test lee los dos prompts
- **THEN** ambos contienen las prohibiciones sobre contraseñas y tokens, administrador y sudo, y --yes, y ningún comando entre comillas invertidas contiene sudo, --yes ni -y

### Requirement: El mismo prompt en los README, sin desfasarse
README.es.md MUST contener en «## Empezar» un bloque ```text igual al prompt en español del sitio, y README.md en «## Getting started» uno igual a EN['install.prompt'], cada uno con la misma aclaración sobre en qué chats sirve.

#### Scenario: Igualdad
- **WHEN** el test compara cada bloque con el prompt del sitio normalizando finales de línea y espacios de los extremos
- **THEN** son idénticos en cada idioma

#### Scenario: Paridad de los README
- **WHEN** se corre test/docs.test.ts
- **THEN** pasa: mismos niveles de títulos y mismos tipos de bloques de código en los dos README

### Requirement: Los comandos que nombra el prompt existen
Todo comando del prompt MUST ir entre comillas invertidas y SHALL existir en el repositorio o ser una comprobación de versión de node, npm o git.

#### Scenario: Verificación contra el código
- **WHEN** el test extrae los fragmentos entre comillas invertidas de los dos prompts
- **THEN** cada subcomando usado tras `zero` o tras dist/cli.js existe en src/cli.ts (init, install, box setup, line add, status, request, setup, --version), cada `npm run` existe en los scripts de package.json, cada URL de install.sh o install.ps1 corresponde a un archivo de site/, y ningún fragmento de comando queda sin clasificar

### Requirement: Legible en el celular y accesible
El bloque del prompt SHALL partir sus líneas dentro del ancho disponible sin desplazamiento horizontal, usando el estilo de bloques de código y las variables de color del sitio.

#### Scenario: Regla de CSS
- **WHEN** el test lee la regla del <pre> del prompt en site/styles.css
- **THEN** declara white-space: pre-wrap y overflow-wrap: anywhere, sin colores fijos

#### Scenario: Tests del sitio
- **WHEN** se corre test/site.test.ts
- **THEN** pasan los tests existentes de accesibilidad, privacidad y contenido
