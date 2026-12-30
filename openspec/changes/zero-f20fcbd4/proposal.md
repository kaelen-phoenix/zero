# Proposal

## Why

En la sección de instalación de zerointheloop.com vas a ver primero un bloque «Pedíselo a tu IA», antes de los comandos. Tiene un texto completo y el botón Copiar. Lo pegás en un chat que pueda usar la terminal de tu máquina (Claude Code, Codex, OpenCode, Antigravity o Cursor) y la IA te guía para instalar zero en macOS, Linux o Windows. Revisa lo que hace falta, te cuenta qué va a hacer, espera tu sí y nunca te pide contraseñas en el chat. Los pasos que necesitan tu confirmación o tus claves los hacés vos en tu terminal. El texto sale en español o en inglés según el idioma elegido, y es el mismo que queda en los dos README.

## What Changes

- Instalar zero pidiéndoselo a tu IA: prompt para copiar en el sitio y los README
- Supuesto: «Funciona de verdad en macOS, Linux y Windows» no se puede probar con un test: los tests verifican el contenido y que los comandos existan, no una instalación hecha por una IA real. Conviene probar el prompt a mano en cada sistema.
- Supuesto: La página muestra `node dist/cli.js init` corrido dentro de la carpeta de zero, lo que sumaría zero como proyecto. El prompt indica correrlo desde la carpeta del proyecto con la ruta completa.
- Supuesto: Con los pasos manuales no queda un comando `zero`, así que la comprobación usa `node .../dist/cli.js`. Quien quiera el comando `zero` corre el instalador en su terminal.
- Supuesto: Se interpreta que instalar Node o git, si necesita administrador, lo hace la persona, para cumplir a la vez con «pedir permiso antes de instalar» y «no usar permisos de administrador».
- Supuesto: `box setup` sin terminal no instala nada, y en Windows preparar WSL2 puede pedir administrador o reiniciar. El prompt deja ese paso a la persona; mientras la caja no esté lista la fábrica trabaja en L2.
- Supuesto: En Windows, PowerShell puede bloquear npm.ps1 según su política de ejecución; el prompt puede sugerir npm.cmd sin cambiar la política.
- Supuesto: El aviso al copiar sigue diciendo «Comando copiado.» aunque se copie un prompt, porque se reutiliza el botón tal como está.
- Supuesto: El texto del sitio no puede contener palabras que los tests prohíben (por ejemplo «descargas», «company» o «accompany», rutas /home/ o /Users/, ~/.zero, zero.factory.yaml); el prompt debe evitarlas.
- Supuesto: El prompt queda largo y empuja los comandos hacia abajo, sobre todo en el celular. Se prefiere mostrarlo completo antes que recortarlo con desplazamiento.

## Capabilities

### New Capabilities

### Modified Capabilities
- `project-site`: Instalar zero pidiéndoselo a tu IA: prompt para copiar en el sitio y los README

## Impact

Generado por zero para el trabajo f20fcbd4.
