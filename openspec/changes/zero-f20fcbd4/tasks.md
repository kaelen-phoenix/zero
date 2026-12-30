# Tasks

## 1. Implementación

- [x] 1.1 Crear el change de OpenSpec en openspec/changes/ con el delta de project-site para estos requisitos.
- [x] 1.2 Escribir el prompt en español e inglés: texto plano con saltos de línea, sin <, > ni &, con todos los comandos entre comillas invertidas. Cubre: detectar el sistema y revisar node, npm y git pidiendo permiso antes de instalar (si hace falta administrador, lo instala la persona); contar el plan y esperar el sí; advertir sobre la terminal interactiva y ofrecer el instalador corrido por la persona o los pasos manuales (carpeta permanente, npm install y npm run build por separado); preguntar el proyecto; correr init desde la carpeta del proyecto con la ruta completa a dist/cli.js (o zero si existe, o por ruta completa si la terminal todavía no lo encuentra), line add si la fábrica ya existe; install y chat nuevo; box setup; zero setup lo corre la persona; comprobar con --version y status; explicar el primer pedido; prohibiciones de contraseñas, tokens, sudo, administrador y --yes.
- [x] 1.3 En site/index.html agregar el bloque en #install después del h2 y antes de los comandos: título install.ai.title, línea install.ai.note y el div.code con botón Copiar y pre/code id=install-prompt data-i18n=install.prompt.
- [x] 1.4 En site/main.js agregar a EN las claves install.ai.title, install.ai.note e install.prompt (cuidando los escapes de las comillas invertidas si se usa un template literal).
- [x] 1.5 En site/styles.css agregar la regla que hace que el pre del prompt parta líneas (white-space: pre-wrap; overflow-wrap: anywhere).
- [x] 1.6 En README.es.md y README.md agregar al principio de «## Empezar» / «## Getting started» un párrafo «**Pedíselo a tu IA.**» / «**Ask your AI.**» con la aclaración y el bloque ```text idéntico al del sitio, sin agregar títulos nuevos.
- [x] 1.7 En test/site.test.ts agregar los tests: posición y traducción del bloque, copia en cada idioma, contenido obligatorio del prompt, igualdad con los README, existencia de los comandos y regla de CSS; sin debilitar los existentes.
- [x] 1.8 Documentar en docs/agents/site.md el prompt, que vive en tres lugares que el test mantiene iguales y por qué no corre el instalador desde la IA.
- [x] 1.9 Correr npm run typecheck, npm test, npm run build y npx openspec validate --all.
