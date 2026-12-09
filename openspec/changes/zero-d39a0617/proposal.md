# Proposal

## Why

Vas a recibir zero listo para publicar, pero sin publicar nada: - **npm:** package.json pasa a ser publicable. El nombre propuesto es `zero-in-the-loop`; la alternativa es `@zerointheloop/zero`. El paquete lleva solo lo que zero necesita para funcionar (dist, agents, skills, box, LICENSE y los README). `npm i -g zero-in-the-loop` y `npx zero-in-the-loop --version` funcionan. - **Versión:** se corrige `zero --version`, que hoy no encontraría la versión en una instalación hecha con npm. - **Publicación:** un workflow de GitHub Actions publica en npm con provenance y después en el registro oficial de MCP. Solo arranca cuando lo lanzás a mano o con una etiqueta vX.Y.Z, nunca en cada push. - **Registro MCP:** un `server.json` para el registro oficial, que la CI valida en cada pull request. - **Plugin de Claude Code:** queda en `integrations/claude-code/` y solo registra el servidor MCP. Trae una lista de lo que falta para presentarlo. - **Guía:** `docs/distribucion.md` explica el orden (npm → registro MCP → plugin de Claude y adaptadores de los demás clientes en paralelo) con los comandos exactos y los botones que tenés que apretar. El instalador de un paso (`install.sh` / `install.ps1`) sigue funcionando igual.

## What Changes

- Distribución neutral de zero: paquete npm, registro MCP y plugin de Claude Code (sin publicar)
- Supuesto: `.github/**` is in the default limits.protectedPaths (src/config.ts:502), so the change to publish.yml and ci.yml gets a 'protected' verify result. The person in charge has to approve those paths for the job to deliver.
- Supuesto: Name availability could not be checked from the spec station (no network). The spec picks zero-in-the-loop and falls back to @zerointheloop/zero, which needs an npm org created by the person in charge. Tests check consistency across files, not a literal name.
- Supuesto: The current server.json schema URL and the `mcp-publisher validate` command come from memory of the registry as of 2025–2026. If the installed mcp-publisher has no `validate`, the build should use the closest command that validates without publishing and say so in the PR.
- Supuesto: npm trusted publishing needs npm >= 11.5.1 (Node 22 ships npm 10), so the workflow must upgrade npm. npm may also require the package to exist before a trusted publisher can be configured, so the docs cover a first manual publish.
- Supuesto: The claude.com plugin submission pages could not be read. The checklist marks unverified items as pending to check against the live page.
- Supuesto: npm never includes package-lock.json in a tarball, and box/Dockerfile plus CONTEXT in src/box/image.ts copy it. `zero box setup` from an npm install would therefore fail. This is out of scope (follow-up), and the docs should mention that the box needs the clone install for now.
- Supuesto: Self-update and install freshness assume a git checkout. An npm install shows a 'not a git repository' problem instead of updating. This is out of scope.
- Supuesto: The test that runs `npm pack --dry-run --json --ignore-scripts` needs npm on PATH in the test environment, but no network.

## Capabilities

### New Capabilities
- `distribution`: Distribución neutral de zero: paquete npm, registro MCP y plugin de Claude Code (sin publicar)

### Modified Capabilities

## Impact

Generado por zero para el trabajo d39a0617.
