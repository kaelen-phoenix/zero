# Spec Delta

## Purpose

Vas a recibir zero listo para publicar, pero sin publicar nada: - **npm:** package.json pasa a ser publicable. El nombre propuesto es `zero-in-the-loop`; la alternativa es `@zerointheloop/zero`. El paquete lleva solo lo que zero necesita para funcionar (dist, agents, skills, box, LICENSE y los README). `npm i -g zero-in-the-loop` y `npx zero-in-the-loop --version` funcionan. - **Versión:** se corrige `zero --version`, que hoy no encontraría la versión en una instalación hecha con npm. - **Publicación:** un workflow de GitHub Actions publica en npm con provenance y después en el registro oficial de MCP. Solo arranca cuando lo lanzás a mano o con una etiqueta vX.Y.Z, nunca en cada push. - **Registro MCP:** un `server.json` para el registro oficial, que la CI valida en cada pull request. - **Plugin de Claude Code:** queda en `integrations/claude-code/` y solo registra el servidor MCP. Trae una lista de lo que falta para presentarlo. - **Guía:** `docs/distribucion.md` explica el orden (npm → registro MCP → plugin de Claude y adaptadores de los demás clientes en paralelo) con los comandos exactos y los botones que tenés que apretar. El instalador de un paso (`install.sh` / `install.ps1`) sigue funcionando igual.

## ADDED Requirements

### Requirement: Paquete npm publicable
package.json MUST be publishable: it SHALL NOT have "private": true, SHALL use the package name `zero-in-the-loop` (or `@zerointheloop/zero` if the build finds the first one taken with `npm view`), SHALL declare `bin.zero` = `dist/cli.js`, `engines.node` `>=22`, `repository` (git URL of github.com/kaelen-phoenix/zero), `homepage` (https://zerointheloop.com), non-empty `keywords`, `mcpName` = `io.github.kaelen-phoenix/zero`, and a `prepack` script that runs the build, with no `prepare` script.

#### Scenario: campos del paquete
- **WHEN** a test reads package.json
- **THEN** private is absent or false, bin.zero is dist/cli.js, engines.node is >=22, mcpName is io.github.kaelen-phoenix/zero, repository.url points to github.com/kaelen-phoenix/zero, homepage and keywords are set, scripts.prepack runs the build and scripts.prepare is absent

### Requirement: El paquete lleva solo lo necesario
The npm tarball MUST contain only package.json, the README files, LICENSE, TRADEMARK.md and the folders dist/, agents/, skills/ and box/; it SHALL NOT contain src/, test/, openspec/, site/, scripts/, docker/, integrations/, .github/ or any configuration file of the repository.

#### Scenario: lista de npm pack
- **WHEN** a test runs `npm pack --dry-run --json --ignore-scripts` at the repository root
- **THEN** every listed path is package.json, README.md, README.es.md, LICENSE, TRADEMARK.md or starts with dist/, agents/, skills/ or box/, and the list includes agents/build.md and box/Dockerfile

### Requirement: La versión se encuentra desde el comando instalado
`zero --version` MUST report the version of the package.json next to the real dist/ folder even when it is launched through a symlink (as npm's global bin and npx do), and SHALL include a commit only when the install folder is itself the top-level of a git checkout.

#### Scenario: lanzado por un enlace
- **WHEN** installFolder receives the path of a symlink bin/zero pointing to pkg/dist/cli.js, where pkg/package.json has version 9.9.9
- **THEN** installFolder returns pkg and versionText for it starts with `zero 9.9.9`

#### Scenario: sin commit ajeno
- **WHEN** versionText runs on a folder with a package.json that is not a git repository but sits inside another git repository
- **THEN** the text is `zero <version>` with no commit

#### Scenario: copia clonada
- **WHEN** versionText runs on the top-level folder of a git repository
- **THEN** the text includes the short commit in parentheses as today

### Requirement: Workflow de publicación solo a mano o por etiqueta
The repository SHALL have `.github/workflows/publish.yml` that runs only on `workflow_dispatch` or on a push of tags matching `v*.*.*`, never on branches or pull requests. Its permissions SHALL grant `id-token: write`. It MUST check that the tag (when there is one) matches the package.json version, build, test and run `npm publish --provenance --access public` without any npm token secret. A later job that needs the npm job MUST install mcp-publisher, run `mcp-publisher validate`, `mcp-publisher login github-oidc` and `mcp-publisher publish`.

#### Scenario: disparadores
- **WHEN** a test parses publish.yml with the yaml package
- **THEN** the `on` keys are only workflow_dispatch and push, and push has `tags` and no `branches`

#### Scenario: publicación con OIDC
- **WHEN** a test reads publish.yml
- **THEN** it contains `id-token: write`, `npm publish --provenance`, `mcp-publisher login github-oidc` and `mcp-publisher publish`, the MCP job has `needs` on the npm job, and it does not mention NPM_TOKEN or NODE_AUTH_TOKEN secrets

### Requirement: server.json válido y coherente
The repository root SHALL have a `server.json` for the official MCP registry using the current published server schema URL. Its `name` is `io.github.kaelen-phoenix/zero`, its `version` and npm package `version` MUST equal package.json's version, its single package has `registryType` npm, `identifier` equal to package.json's name, `transport.type` stdio and the positional argument `mcp`, and its `description` SHALL have at most 100 characters and name no AI vendor or client (Claude, Anthropic, Codex, OpenAI, OpenCode, Cursor).

#### Scenario: coherencia con package.json
- **WHEN** a test reads server.json and package.json
- **THEN** name, versions, identifier, transport, positional argument mcp and mcpName all match as stated

#### Scenario: descripción neutral
- **WHEN** a test reads server.json's description
- **THEN** it has 1 to 100 characters and none of the vendor or client names

### Requirement: Validación del registro MCP en cada PR
The CI workflow (`.github/workflows/ci.yml`) MUST validate server.json with `mcp-publisher validate` on every pull request, without publishing anything.

#### Scenario: paso en la CI
- **WHEN** a test parses ci.yml
- **THEN** some job runs on pull_request and has a step whose run contains `mcp-publisher validate`, and no step in ci.yml contains `mcp-publisher publish` or `npm publish`

### Requirement: Plugin de Claude Code que solo registra el servidor MCP
`integrations/claude-code/.claude-plugin/plugin.json` SHALL declare the plugin `zero` with version equal to package.json's, description, author, homepage, repository, license Apache-2.0 and keywords, and a single MCP server `zero` launched as `npx -y <package name> mcp`. The plugin MUST NOT contain commands, agents, skills or hooks.

#### Scenario: solo el servidor MCP
- **WHEN** a test reads the plugin folder
- **THEN** plugin.json parses, its mcpServers has exactly the key zero with command npx and args [-y, <package.json name>, mcp], its version equals package.json's, and there are no commands/, agents/, skills/ or hooks/ folders and no hooks key

### Requirement: Checklist de presentación del plugin
`integrations/claude-code/` SHALL include a README and a submission checklist based on the official plugin submission and pre-submission checklist pages, written for the person in charge in Spanish (vos), with every item marked done ([x]) or pending ([ ]) and the pending ones saying what is missing.

#### Scenario: checklist presente
- **WHEN** a test reads the checklist file
- **THEN** it links to claude.com/docs/plugins/submit and the pre-submission checklist, and has at least one `- [x]` and one `- [ ]` item

### Requirement: Guía de distribución
`docs/distribucion.md` SHALL explain, in Spanish addressing the reader as vos, the order npm → MCP registry → Claude Code plugin and the adapters of the other clients in parallel. It SHALL give the exact commands and buttons for each publication, including configuring the npm trusted publisher (repository kaelen-phoenix/zero, workflow publish.yml) and how to cut a vX.Y.Z tag or launch the workflow by hand. It MUST state that nothing is published automatically.

#### Scenario: orden y comandos
- **WHEN** a test reads docs/distribucion.md
- **THEN** it mentions npm before the MCP registry and the MCP registry before the plugin, and contains `publish.yml`, `npm view`, `npm pack`, `git tag v` and `trusted publisher` (case-insensitive)

#### Scenario: redacción
- **WHEN** test/wording.test.ts runs
- **THEN** docs/distribucion.md passes the existing wording checks

### Requirement: El instalador de un paso no cambia
site/install.sh and site/install.ps1 MUST keep their behaviour (clone, `npm ci`, `npm run build`, `zero setup`), and the package scripts SHALL NOT add a lifecycle step that runs during `npm ci`.

#### Scenario: tests del instalador
- **WHEN** test/installer.test.ts runs after the change
- **THEN** it passes unchanged
