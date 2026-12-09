# Presentación del plugin de Claude Code

Checklist para que presentes el plugin `zero` en el directorio de plugins de Claude Code. Sale de las páginas oficiales:

- Cómo presentar un plugin: https://claude.com/docs/plugins/submit
- Checklist previo a la presentación: https://claude.com/docs/plugins/pre-submission-checklist

No se pudieron revisar las páginas en vivo mientras se preparaba esto: antes de presentar, abrilas y compará esta lista con lo que piden hoy. Si agregaron algo, sumalo acá como pendiente.

El orden general (npm, después el registro de MCP, después este plugin) está en `docs/distribucion.md`.

## Contenido del plugin

- [x] `.claude-plugin/plugin.json` válido, con `name`, `version`, `description`, `author`, `homepage`, `repository`, `license` y `keywords`.
- [x] El nombre `zero` está en minúsculas y sin espacios.
- [x] La versión sigue semver y coincide con la de `package.json` (`test/distribution.test.ts` lo controla).
- [x] El plugin solo registra el servidor MCP `zero` (`npx -y zero-in-the-loop mcp`), declarado en `plugin.json`; no trae comandos, agentes, skills ni hooks.
- [x] No hay secretos, tokens ni rutas de tu máquina en el plugin.
- [x] README que explica qué hace, qué necesita y cómo probarlo.
- [x] Licencia Apache-2.0 declarada, con `LICENSE` en la raíz del repositorio.
- [x] Repositorio público y página del proyecto (https://zerointheloop.com).
- [ ] `claude plugin validate integrations/claude-code` sin errores: falta correrlo con Claude Code instalado; en la fábrica no se ejecuta ningún cliente.

## Antes de presentarlo

- [ ] Paquete `zero-in-the-loop` publicado en npm: sin eso `npx -y zero-in-the-loop mcp` no arranca. Seguí los pasos de npm en `docs/distribucion.md`.
- [ ] Prueba real en Claude Code: `claude --plugin-dir integrations/claude-code`, `/mcp` muestra `zero` conectado y un pedido de prueba llega a la fábrica. Falta hacerla con el paquete ya publicado.
- [ ] Capturas de pantalla y logo, si el formulario los pide: el logo puede salir de `site/brand/` (su uso lo rige `TRADEMARK.md`); las capturas faltan.
- [ ] Política de privacidad y contacto de soporte: zero corre en tu máquina y no manda datos a servidores propios, pero falta una página o sección que lo diga y una dirección de soporte (por ejemplo, los issues del repositorio).
- [ ] Formulario de presentación completado y enviado: lo hacés vos desde https://claude.com/docs/plugins/submit.
