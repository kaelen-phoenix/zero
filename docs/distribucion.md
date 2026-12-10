# Distribución de zero

Cómo llega zero a quien lo quiere usar sin depender de un cliente ni de un proveedor de IA: el paquete de npm, el registro oficial de MCP y, encima de eso, el plugin de Claude Code y los adaptadores de los demás clientes.

Nada de esto se publica solo. El repositorio deja todo listo, pero cada publicación la hacés vos: el workflow `publish.yml` corre únicamente cuando lo lanzás a mano o cuando subís una etiqueta `vX.Y.Z`, nunca en un push a una rama ni en un pull request.

## El orden

1. **npm**: el paquete `zero-in-the-loop`. Todo lo demás lo instala desde ahí.
2. **Registro oficial de MCP** (registry.modelcontextprotocol.io): verifica que el paquete de npm exista y que su `mcpName` coincida con el nombre de `server.json`, así que va después de npm. El mismo workflow lo publica apenas termina npm.
3. **Plugin de Claude Code y adaptadores de los demás clientes, en paralelo**: todos lanzan `npx -y zero-in-the-loop mcp`, así que solo necesitan que el paquete de npm exista; ninguno depende de otro.

## Qué hay en el repositorio

- `package.json`: el paquete `zero-in-the-loop`, con el comando `zero` (`dist/cli.js`), Node 22 o posterior y `mcpName` para el registro de MCP. `files` deja en el paquete solo `dist/`, `agents/`, `skills/`, `box/`, los README, `LICENSE` y `TRADEMARK.md`. `prepack` compila antes de empaquetar; no hay `prepare`, así que `npm ci` (lo que usa el instalador de un paso) no cambia.
- `server.json`: la ficha del servidor para el registro oficial de MCP, con transporte stdio y el argumento `mcp`.
- `.github/workflows/publish.yml`: publica en npm con provenance y después en el registro de MCP, las dos cosas por OIDC de GitHub, sin tokens guardados como secretos.
- `.github/workflows/ci.yml`: en cada pull request valida `server.json` con `mcp-publisher validate`, sin publicar nada.
- `integrations/claude-code/`: el plugin de Claude Code (solo registra el servidor MCP) y `PRESENTACION.md`, el checklist para presentarlo.

## 1. npm

### El nombre

El nombre elegido es `zero-in-the-loop`; la alternativa es `@zerointheloop/zero` (un scope necesita la organización `zerointheloop` creada en npmjs.com). Para ver si un nombre está libre, sin publicar nada:

```sh
npm view zero-in-the-loop
npm view @zerointheloop/zero
```

Un `404` quiere decir que el nombre está libre. Si `zero-in-the-loop` ya estuviera tomado, cambiá `name` en `package.json`, `identifier` en `server.json` y el argumento de `npx` en `integrations/claude-code/.claude-plugin/plugin.json` (los tests de `test/distribution.test.ts` controlan que coincidan).

### Probarlo en tu máquina

Desde la raíz del repositorio:

```sh
npm pack --dry-run
npm pack
npm install -g ./zero-in-the-loop-0.1.0.tgz
zero --version
npx --yes ./zero-in-the-loop-0.1.0.tgz --version
npm uninstall -g zero-in-the-loop
```

`npm pack --dry-run` muestra la lista de archivos sin crear nada; `npm pack` compila (por `prepack`) y deja el `.tgz` en la carpeta. Borralo después: no se sube al repositorio.

### La primera publicación

npm solo deja configurar un trusted publisher en un paquete que ya existe. Si es así cuando lo hagas, la primera versión la publicás a mano, con tu cuenta y el segundo factor:

```sh
npm login
npm publish --access public
```

npm te pide el código del segundo factor. Desde la segunda versión en adelante publica el workflow y no hace falta tu token.

### Configurar el trusted publisher

En npmjs.com, con tu cuenta:

1. Entrá al paquete `zero-in-the-loop` y abrí **Settings**.
2. En **Trusted Publisher**, elegí **GitHub Actions**.
3. Completá el usuario u organización y el repositorio de `github.com/kaelen-phoenix/zero` (repositorio `zero`), y en **Workflow filename** poné `publish.yml`. Dejá vacío el environment.
4. Apretá **Set up connection**.
5. Opcional, recomendado: en **Publishing access**, elegí que se exija segundo factor y no se permitan tokens, así solo publica el workflow.

## 2. Publicar una versión

### Preparar la versión

La versión tiene que ser la misma en `package.json`, `server.json` (dos veces: `version` y la del paquete) y `integrations/claude-code/.claude-plugin/plugin.json`:

```sh
npm version 0.2.0 --no-git-tag-version
```

Después cambiá a mano `0.1.0` por `0.2.0` en `server.json` y en `plugin.json`, corré `npm test` (falla si alguna quedó distinta) y mergeá ese cambio a `main` con un pull request.

### Lanzar la publicación

Con la versión ya en `main`, una de estas dos:

- Por etiqueta:

  ```sh
  git checkout main
  git pull
  git tag v0.2.0
  git push origin v0.2.0
  ```

  `zero liberar` también publica una etiqueta `vX.Y.Z`, así que liberar una versión con él dispara el mismo workflow.

- A mano: en GitHub, **Actions → publish → Run workflow**, elegí la rama `main` y apretá **Run workflow**.

El workflow controla que la etiqueta (si la hay) coincida con la versión de `package.json`, corre `npm ci`, `npm run typecheck` y `npm test`, y publica con `npm publish --provenance --access public`. Si esa versión ya está en npm, falla sin tocar nada.

Para confirmar que salió:

```sh
npm view zero-in-the-loop version
npx -y zero-in-the-loop --version
```

## 3. Registro oficial de MCP

No tenés que hacer nada aparte: el job `mcp` de `publish.yml` corre después del de npm, instala `mcp-publisher` y corre:

```sh
mcp-publisher validate
mcp-publisher login github-oidc
mcp-publisher publish
```

El login usa el token OIDC del propio workflow, que el registro acepta para los nombres `io.github.<usuario u organización>/...` del repositorio que corre el workflow. Para verlo publicado, buscá `zero` en https://registry.modelcontextprotocol.io.

Si falla solo este paso (por ejemplo, el registro estaba caído), no lances el workflow de nuevo: el job de npm fallaría porque la versión ya existe. Abrí la ejecución fallida en **Actions** y apretá **Re-run failed jobs**, que repite solo el job `mcp`.

## 4. Plugin de Claude Code y adaptadores de los demás clientes

Con el paquete en npm, esto va en paralelo y en cualquier orden:

- **Plugin de Claude Code**: probalo con `claude --plugin-dir integrations/claude-code` y seguí `integrations/claude-code/PRESENTACION.md`, que lista lo hecho y lo que falta antes de enviar el formulario de https://claude.com/docs/plugins/submit.
- **Demás clientes**: cada adaptador registra el mismo servidor (`npx -y zero-in-the-loop mcp`) con el formato de su cliente y se presenta por el canal de ese cliente. Ninguno necesita al otro ni al plugin de Claude Code.
