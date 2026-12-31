#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { basename } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { inspectBox, saveBoxStatus, setupBox } from "./box/index.js";
import { installedRuntimes, responds } from "./box/runtime.js";
import { SecretStore } from "./keychain.js";
import { addAgent, addFromCatalog, agentCatalog, rejectCatalogEntry, adoptPullRequests, startTrain, confirmRemoteAction, createProject, pendingRemoteActions, remoteChatView, revokeRemoteChatClient, setRemoteMcp, packageAdd, packageList, packageRemove, packageUpdate, addSkill, agentList, answerAnywhere, briefing, decideProposal, daemonInfo, daemonProcesses, listProposals, listResearchNotes, mergePullRequest, monthlyReport, regenerationDrill, requestFromResearchNote, requestInvestigation, reviveDaemon, removeAgent, requestStationRun, requestUnjam, requestPerformanceAudit, requestUpdate, uploadToStation, waitResearchEnd, waitResearchStart, waitStationStart, waitUnjamStart, waitPerformanceAudit, waitUpdate, removeSkill, skillList, egressReport, ensureDaemon, factoryStatus, githubJoin, jobText, joinFactory, openFactory, panelLinks, proposalsElsewhere, remoteSessionText, requestWithDependencies, resume, retryJob, guestList, guestLog, inviteGuest, revokeGuest, setEgressMode, setEgressRule, setProtectedApproval, setIssueIntake, setAutostart, setPriority, setRemoteSession, setRemotePanel, shutdownFactory, releaseVersion, saveReport, stop, trace, type FactoryContext, type PanelLinks } from "./app.js";
import { syncAutostart } from "./autostart.js";
import { onSubscription } from "./budget.js";
import { findLine } from "./config.js";
import { gitCloneLine, type LineCloner } from "./coord/lines.js";
import { githubIssues, lineRepository } from "./intake/github.js";
import { archiveLine, removeLine, restoreLine } from "./line/archive.js";
import { discardJob } from "./line/discard.js";
import { gitCredential, githubToken } from "./line/integrate.js";
import { runDaemon } from "./daemon.js";
import { formatAdoptions, formatArchive, formatConnection, formatRemove, formatRestore, formatTrain, formatDiscard, formatRetry, formatDrill, formatEgress, formatGuestLog, formatGuests, formatInvitation, formatJob, formatMerge, formatPendingActions, formatProposalDecision, formatProposals, formatRemoteChat, formatRequest, formatResearchNotes, formatAgents, formatCatalog, formatPackages, formatSkills, formatStatus, shutdownOutcome } from "./format.js";
import { factoryHome } from "./home.js";
import { addLine, initFactory } from "./init.js";
import { pauseLine, resumeLine } from "./line-pause.js";
import { install } from "./install.js";
import { log } from "./log.js";
import { serveStdio } from "./mcp/server.js";
import { createFactoryKey, FACTORY_KEY } from "./panel/key.js";
import { checkConnection } from "./panel/live.js";
import { downloadCloudflared, downloadPlan, findCloudflared } from "./panel/tunnel.js";
import { monthlyMarkdown } from "./report.js";
import { factoryConfig } from "./packages.js";
import { versionText } from "./self-update.js";
import { runSetup } from "./setup.js";
import { onPath } from "./shell.js";

const USAGE = `zero: tu fábrica de software, en tu máquina

Primeros pasos:
  zero init                      Crea la fábrica (y agrega el repo actual como línea)
  zero install                   Registra zero en tus clientes de chat (Claude Code, Codex, OpenCode, Antigravity, Cursor…)
  zero setup                     Asistente: con qué motores trabajar (suscripción, API key o ambas), límites, caja, panel y GitHub.
                                 Se puede volver a correr; con Docker: docker compose run --rm zero setup
  zero --version                 Versión instalada (y su commit)

Uso diario (también desde el chat):
  zero request "<pedido>"        Pide un trabajo   [--line <nombre>] [--spec] [--prioridad baja|media|alta|urgente]
                                 [--despues-de <trabajo|"#PR">]... empieza cuando eso esté fundido en la rama base
  zero priority <trabajo> <nivel>    Cambia la prioridad de un trabajo que no terminó (baja, media, alta, urgente)
  zero status [trabajo]          Estado de la fábrica o de un trabajo
  zero approve <trabajo>         Aprueba una consulta   [--reject] [--note "<motivo>"]
  zero stop [trabajo]            Andon: detiene un trabajo, o toda la fábrica
  zero resume                    Reanuda la fábrica
  zero reintentar <trabajo>      Vuelve a poner en cola desde su checkpoint un trabajo fallido, o deja que la
                                 fábrica vuelva a actualizar un pull request en conflicto
  zero descartar <trabajo>       Cierra un trabajo fallido, en cola, en espera o con su pull request sin fundir: cierra ese
                                 pull request con un comentario y borra su rama   [--motivo "<texto>"]
  zero fusionar <trabajo | url>  Funde un pull request que entregó la fábrica, aunque la línea no tenga autoMerge,
                                 solo si GitHub dice que está listo (checks verdes, sin conflictos); si no, dice por qué.
                                 Si está atrás de su base, primero lo actualiza y lo funde solo cuando los checks pasan
  zero actualizar-pr <línea> <número>...
                                 Toma pull requests abiertos de la línea (de quien sea, no de un fork), en ese orden: deja
                                 un respaldo local respaldo/pr<N>, mezcla la rama base, resuelve los conflictos y sube a la
                                 misma rama, sin abrir otro pull request
  zero tren <línea> [<número>...]
                                 Arma el tren de integración de la línea con sus pull requests entregados sin fundir (o
                                 esos, en ese orden): los funde de a uno, aunque la línea no tenga autoMerge, actualizando
                                 y resolviendo el siguiente recién después, y nunca funde uno en rojo
  zero destrabar [línea]         Corre ahora el destrabador en la línea (o en todas), aunque haya trabajos en cola o
                                 corriendo y fuera de la iniciativa, con sus mismos límites; responde cuando la
                                 corrida empezó (o, pasados 2 minutos, que sigue pendiente)
  zero investigar "<tema>" [--line <nombre>] [--esperar]
                                 Investiga ahora ese tema en la web para la línea, aunque haya trabajos en cola o corriendo
                                 y fuera de la iniciativa, hasta research.usdPerRun; responde cuando la corrida empezó
                                 (o, pasados 2 minutos, que sigue pendiente); con --esperar, se queda hasta que termina y
                                 muestra sus notas
  zero rendimiento <línea>       Audita ahora el rendimiento del código de la línea con la lista de controles de zero y
                                 deja propuestas ordenadas por impacto, que esperan tu aprobación: no construye nada;
                                 responde cuando la auditoría empezó (o, pasados 2 minutos, que sigue pendiente)
  zero briefing [--days N]       Informe: producción, costo, aprendizajes, pendientes
  zero informe [línea] [--mes AAAA-MM] [--html]
                                 Informe mensual por línea, para compartir (por defecto el mes anterior, todas las líneas); --html lo guarda en ZERO_HOME/reports y muestra la ruta
  zero simulacro <línea> <capacidad> --archivos <patrón>... [--usd N] [--conservar]
                                 Simulacro de regeneración: en una copia aparte en ZERO_HOME/drills quita esos archivos,
                                 los reconstruye solo desde openspec/specs/<capacidad>/spec.md (tope: --usd o limits.usdPerJob),
                                 corre el verify de la línea y deja un informe con lo que faltaba en las especificaciones;
                                 al terminar borra la copia y deja solo el informe, salvo con --conservar
  zero trace <trabajo>           Traza paso a paso de un trabajo
  zero proposals                 Propuestas de la iniciativa que esperan tu decisión
  zero proposals approve|reject <id>   Aprueba (crea el trabajo, o integra el que la iniciativa ya construyó) o rechaza una propuesta   [--note "<motivo>"]
  zero research                  Notas de investigación de la web   [--line <nombre>] [--days N]
  zero research request <id>     Pide un trabajo en la línea de la nota, a partir de lo que encontró

Caja de aislamiento y credenciales:
  zero box status                Revisa la caja (contenedores) donde trabajan los agentes
  zero box setup [--yes]         Prepara la caja: pide permiso antes de instalar nada
  zero secret set <NOMBRE>       Guarda una credencial en el llavero del sistema o, en Docker, cifrada en el volumen (se escribe sin mostrarse)
  zero secret list | remove <NOMBRE>

Salidas a internet de la caja (todas pasan por la puerta de zero):
  zero egress [trabajo] [--days N]   Qué sitios, cuánto se envió y qué se bloqueó
  zero egress allow|block <sitio>    Permite o bloquea un sitio (incluye sus subdominios)
  zero egress remove <sitio>         Saca un sitio de tus listas
  zero egress mode blocklist|allowlist
                                 blocklist: sale todo salvo lo sospechoso y lo bloqueado; allowlist: solo lo permitido

Panel en el navegador:
  zero panel                     Muestra el link del panel (con tu clave) y enciende la fábrica si hace falta
  zero panel remote on|off       Abre o cierra el acceso desde afuera (celular) con un túnel temporal   [--yes]
  zero panel rotate              Cambia la clave: los links anteriores dejan de funcionar
  zero panel invitar <nombre> --solo <paquete | paquete/nombre>... [--alcance <valor>]... [--todo]
                                 Le da a otra persona su propio link al panel, solo con las pestañas y acciones que esos
                                 paquetes ofrecen a invitados; si se reparten por un alcance, con --alcance accede solo
                                 a esos valores y con --todo a todos. Si el paquete se reparte por partes (categorías),
                                 --parte <parte> es lo mismo que --alcance. --solo acepta también una lista separada por
                                 comas. El link se muestra una sola vez
  zero panel invitados           Invitados activos: qué ven y qué pueden pedir, desde cuándo, su último uso y su id
  zero panel revocar <nombre>    Corta el acceso de un invitado en el momento (también por su id)
  zero panel registro [<nombre>]   Qué hizo cada invitado, lo más nuevo primero (también por su id)
  zero panel fabrica             Comprueba la conexión del panel con cada una de las otras máquinas de la fábrica
  zero panel fabrica clave       Crea la clave con la que se conectan los paneles de una fábrica distribuida, o muestra la
                                 que ya hay, para cargarla en las otras máquinas

Fábrica:
  zero line add [ruta]           Agrega un repositorio como línea   [--name <nombre>]
  zero line pause <línea>        Pausa una línea: no empieza trabajos nuevos en ella
  zero line resume <línea>       Reanuda una línea en pausa
  zero line protegidas <línea> add|remove <patrón>  Aprueba de antemano rutas protegidas de la línea (solo desde acá o el archivo)
  zero line archive <línea>      Archiva la línea: deja de tomar trabajo, detiene lo que tenía en cola y cierra sus propuestas
                                 pendientes; su historial queda guardado
  zero line restore <línea>      Vuelve a poner a trabajar una línea archivada, tal como estaba
  zero line remove <línea> [-y]  Elimina la línea y todo su historial (trabajos, propuestas, notas); pide confirmación.
                                 No toca la carpeta del repositorio ni GitHub
  zero repo crear <nombre|cuenta/nombre> [--publico] [--pedido "<texto>"] [--verify "<comando>"]... [--setup "<comando>"]... [-y]
                                 Crea el repositorio en GitHub (privado salvo --publico), lo clona en ZERO_HOME/projects, lo suma
                                 como línea (con pull requests) y abre el primer trabajo con --pedido; muestra el plan y pide tu
                                 confirmación (sin terminal y sin --yes no crea nada)
  zero repo crear <nombre> --coordinacion [-y]
                                 Crea el repositorio privado de coordinación de la fábrica distribuida y une esta máquina
  zero agent list [--line <nombre>]   Agentes a medida de cada línea, en el orden en que corren
  zero agent add <nombre> --line <línea> [--informativo] [--tipo review|build|conflict] [--archivos <patrón>]...
                                 Suma un agente a la línea (crea .zero/agents/<nombre>.md con una plantilla): revisor de
                                 solo lectura, o con --tipo build uno que escribe entre build y verify, si querés solo
                                 cuando el cambio toca --archivos, o con --tipo conflict uno que resuelve los conflictos
                                 al traer la rama base, antes de build
  zero agent catalog             Catálogo de agentes que se pueden sumar, los propuestos primero
  zero agent catalog add <id> --line <línea> [--yes]
                                 Muestra el agente y el archivo de instrucciones que escribiría, y lo suma solo si confirmás
                                 (da crédito a la fuente en THIRD-PARTY-NOTICES.md)
  zero agent catalog reject <id> [--motivo "<texto>"]   Lo rechaza: no se suma ni se vuelve a proponer
  zero agent remove <nombre> --line <línea>   Lo quita de la configuración (el archivo queda)
  zero package list              Paquetes de agentes instalados: fuente, versión, qué traen, si hay novedades y qué problema tienen
  zero package add <carpeta|paquete-npm|git> [--permitir-codigo] [--canal estable] [--yes]
                                 Instala un paquete; sus estaciones solo corren con --permitir-codigo (con los permisos de tu usuario).
                                 git: github:cuenta/repo[#tag-o-rama] o una URL https o ssh; muestra qué trae y pide confirmación;
                                 con --canal estable solo toma versiones liberadas (etiquetas vX.Y.Z)
  zero package update [nombre] [--etiqueta <etiqueta>] [--yes]
                                 Actualiza uno o todos: muestra el cambio, apaga la fábrica, aplica (si falla vuelve atrás) y la vuelve a encender;
                                 con --etiqueta fija uno de git en esa etiqueta de su repositorio
  zero package remove <nombre>   Lo quita de la fábrica (sus archivos quedan)
  zero package run <paquete>/<estación> [--pedido "<texto>"]
                                 Pide correr una vez la estación en la próxima pasada, sin esperar su período ni la cola
                                 (solo si su manifiesto declara onDemand: true), con un pedido en texto si querés;
                                 responde cuando la corrida empezó (o, pasados 2 minutos, que sigue pendiente)
  zero package upload <paquete>/<estación> <archivo> [--pedido "<texto>"]
                                 Le sube un archivo (un zip) a la estación y pide una corrida a demanda que lo recibe
                                 (solo si su manifiesto declara uploads); responde como zero package run
  zero skill list                Skills asignadas a cada agente y las disponibles en tu Claude Code
  zero skill add|remove <skill> --station <agente> [--line <nombre>]
                                 Asigna o quita una skill (agentes: spec, build, review, security, reply, scout, research)
  zero issues on|off             Toma como pedidos los issues de GitHub con una etiqueta   [--line <nombre>] [--label zero]
  zero start [--detach]          Enciende la fábrica (en primer plano, o en segundo plano)
  zero liberar [<commit>] [<versión>] [--line <nombre>] [--yes]
                                 Libera una versión: publica la etiqueta vX.Y.Z de un commit que ya está en la rama base del
                                 remoto (sin commit, su punta; sin versión, el siguiente parche), de zero o del repositorio
                                 de una línea; muestra qué publica y pide confirmación
  zero actualizar                Pasa ahora a la última versión del canal (selfUpdate.channel), aunque la autoactualización
                                 esté apagada: la prepara aparte, cambia cuando no haya trabajos corriendo y vuelve atrás si
                                 falla; responde qué encontró (o, pasados 2 minutos, que sigue pendiente)
  zero autostart on|off          Enciende la fábrica al iniciar sesión (sin permisos de administrador), o deja de hacerlo
  zero remoto on|off|status      Mantiene encendida una sesión remota de tu cliente de chat (Claude Code con Remote Control)
                                 para hablarle a esta máquina desde afuera, la vigila y la reinicia si se cae; status dice
                                 si está activa, desde cuándo, la última verificación y cómo conectarte
  zero unirse <cuenta/repo>      Une esta máquina a una fábrica distribuida (repositorio de coordinación privado) y clona
                                 sus líneas; sin repositorio, explica cómo crearlo
  zero shutdown                  Apaga la fábrica cuando termine lo que está haciendo y espera a que se apague (hasta 60 s)
  zero mcp                       Servidor MCP por stdio (lo lanzan los clientes de chat)
  zero mcp remote on|off         Deja manejar la fábrica desde el chat del celular (ChatGPT, Claude u otro cliente MCP) por
                                 el túnel del panel; cada conexión nueva la aprobás vos en el panel
  zero mcp clients               Chats remotos conectados: nombre, permisos, cuándo los aprobaste y su último uso
  zero mcp revoke <cliente>      Desconecta un chat remoto: sus tokens dejan de servir en el momento
  zero mcp pendientes            Acciones delicadas que pidió un chat (fundir, detener, aprobar, crear un repositorio…) y esperan tu confirmación
  zero mcp confirmar <id>        Hace una de esas acciones (vencen a los 15 minutos)

Directorio de la fábrica: ZERO_HOME (por defecto ~/.zero)`;

/** How long `zero package run`, `zero destrabar`, `zero investigar`, `zero rendimiento` and `zero actualizar` wait for the daemon to take what was asked before saying it is still pending. */
const STATION_WAIT_MS = 120_000;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      line: { type: "string" },
      name: { type: "string" },
      spec: { type: "boolean" },
      prioridad: { type: "string" },
      reject: { type: "boolean" },
      informativo: { type: "boolean" },
      tipo: { type: "string" },
      archivos: { type: "string", multiple: true },
      "despues-de": { type: "string", multiple: true },
      "permitir-codigo": { type: "boolean" },
      canal: { type: "string" },
      etiqueta: { type: "string" },
      note: { type: "string" },
      motivo: { type: "string" },
      days: { type: "string" },
      mes: { type: "string" },
      html: { type: "boolean" },
      usd: { type: "string" },
      conservar: { type: "boolean" },
      label: { type: "string" },
      station: { type: "string" },
      solo: { type: "string", multiple: true },
      alcance: { type: "string", multiple: true },
      parte: { type: "string", multiple: true },
      todo: { type: "boolean" },
      pedido: { type: "string" },
      publico: { type: "boolean" },
      coordinacion: { type: "boolean" },
      verify: { type: "string", multiple: true },
      setup: { type: "string", multiple: true },
      esperar: { type: "boolean" },
      detach: { type: "boolean" },
      yes: { type: "boolean", short: "y" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
  const [command, ...rest] = positionals;
  if (values.version) {
    console.log(versionText());
    return 0;
  }
  const home = factoryHome();

  if (!command || values.help || command === "help") {
    console.log(USAGE);
    return 0;
  }

  switch (command) {
    case "init": {
      const r = await initFactory(home, process.cwd());
      if (!r.created) {
        console.log(`La fábrica ya existe en ${r.path}; no la modifiqué.`);
        return 0;
      }
      console.log(`Fábrica creada en ${r.path}`);
      console.log(`Motor: ${r.engine}${r.clients.length ? ` (detectados: ${r.clients.join(", ")})` : " (no detecté clientes de agentes; instalá Claude Code, Codex o agy)"}`);
      console.log(r.line ? `Línea: ${r.line} (este repositorio)` : "Sin líneas todavía: agregá un repo con `zero line add <ruta>`.");
      console.log("Siguiente paso: `zero install` para usar zero desde tu chat.");
      return 0;
    }
    case "install": {
      for (const r of install(home)) console.log(`\n[${r.client}] ${r.status}\n${r.detail}`);
      return 0;
    }
    case "secret": {
      const secrets = new SecretStore(home);
      const [action, name, extra] = rest;
      if (action === "list") {
        const names = secrets.list();
        console.log(names.length ? names.join("\n") : "No hay credenciales guardadas.");
        return 0;
      }
      if (action === "remove" && name) {
        console.log(secrets.remove(name) ? `Credencial ${name} borrada.` : `No había una credencial ${name}.`);
        return 0;
      }
      if (action === "set" && name) {
        if (extra !== undefined) throw new Error("No pases el valor como argumento (quedaría en el historial). Corré `zero secret set NOMBRE` y escribilo cuando lo pida, o pasalo por la entrada estándar.");
        secrets.set(name, await readSecretValue(name));
        console.log(`Credencial ${name} guardada en ${secrets.place}.`);
        return 0;
      }
      break;
    }
    case "setup": {
      await runSetup(home, {
        interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
        ask: askLine,
        askSecret: readSecretValue,
        confirm: async (q) => YES.test((await askLine(`${q} [s/N] `)).trim()),
        say: (t) => console.log(t),
        runInteractive: (bin, args) => new Promise((resolve) => {
          const child = spawn(bin, args, { stdio: "inherit" });
          child.on("error", () => resolve(127));
          child.on("close", (code) => resolve(code ?? 1));
        }),
        isAvailable: onPath,
        boxResponds: () => installedRuntimes("auto").some((rt) => responds(rt)),
        secrets: new SecretStore(home),
        cwd: process.cwd(),
        syncAutostart: (h, enabled) => syncAutostart(h, enabled),
      });
      return 0;
    }
    case "git-credential": {
      // git also says `store` and `erase`; there is nothing to keep.
      if (rest[0] !== "get") return 0;
      let input = "";
      for await (const chunk of process.stdin) input += chunk;
      process.stdout.write(gitCredential(input, () => githubToken()));
      return 0;
    }
    case "mcp":
      if (rest.length) break;
      await serveStdio(home);
      return -1; // keep running until the client closes stdin
    case "self-update": {
      // Hidden: a prepared version proves it can read the factory file before the factory switches to it.
      if (rest[0] !== "check") break;
      await factoryConfig(home);
      return 0;
    }
    case "line": {
      if (rest[0] !== "add") break;
      const line = await addLine(home, rest[1] ?? process.cwd(), values.name);
      console.log(`Línea "${line.name}" agregada: ${line.repo} (rama ${line.baseBranch}, verificación: ${line.verify.join(", ") || "ninguna"})`);
      return 0;
    }
  }

  const ctx = await openFactory(home);
  try {
    switch (command) {
      case "start": {
        if (values.detach) {
          if (await ensureDaemon(ctx)) {
            console.log("Fábrica encendida en segundo plano.");
            return 0;
          }
          const daemon = daemonInfo(ctx.store);
          if (daemon.alive) {
            console.log("La fábrica ya estaba en marcha.");
            return 0;
          }
          console.log(`La fábrica sigue tomada por ${daemon.pid ? `el proceso ${daemon.pid}` : "otro proceso"}, que no responde, así que no encendí otra. Si no vuelve, terminá ese proceso a mano.`);
          return 1;
        }
        await runDaemon(ctx);
        return 0;
      }
      case "box": {
        if (rest[0] === "setup") {
          const ask = interactiveConfirm();
          const outcome = await setupBox(ctx.config, { confirm: ask.confirm, say: (t) => console.log(t) }, Boolean(values.yes));
          ask.close();
          console.log(outcome === "ready" ? "Caja lista." : outcome === "reboot" ? "" : "La caja todavía no está lista.");
        } else if (rest[0] !== "status") break;
        const status = inspectBox(ctx.config);
        saveBoxStatus(ctx.store, status);
        console.log(formatStatus(factoryStatus(ctx)).split("\n").filter((l) => l.startsWith("Caja") || l.startsWith("Fábrica") || l.startsWith("  ")).join("\n"));
        return 0;
      }
      case "shutdown": {
        const { text, code } = shutdownOutcome(await shutdownFactory(ctx));
        console.log(text);
        return code;
      }
      case "line": {
        if (rest[0] === "protegidas") {
          const [, name, action, glob] = rest;
          if (!name || (action !== "add" && action !== "remove") || !glob) throw new Error("Uso: zero line protegidas <línea> add|remove <patrón>");
          console.log(await setProtectedApproval(ctx, name, glob, action));
          return 0;
        }
        if (!rest[1]) break;
        if (rest[0] === "pause" || rest[0] === "resume") {
          console.log((rest[0] === "pause" ? pauseLine(ctx, rest[1]) : resumeLine(ctx, rest[1])).text);
          return 0;
        }
        if (rest[0] !== "archive" && rest[0] !== "restore" && rest[0] !== "remove") break;
        if (rest[0] === "remove") {
          const ask = interactiveConfirm();
          try {
            console.log(formatRemove(await removeLine(ctx, rest[1], { confirm: values.yes ? async () => true : ask.confirm, say: (text) => console.log(text) })));
          } finally {
            ask.close();
          }
          return 0;
        }
        console.log(rest[0] === "archive" ? formatArchive(await archiveLine(ctx, rest[1])) : formatRestore(await restoreLine(ctx, rest[1])));
        return 0;
      }
      case "request": {
        const text = rest.join(" ");
        const r = await requestWithDependencies(ctx, { text, line: values.line, kind: values.spec ? "spec" : "request", priority: values.prioridad }, values["despues-de"]);
        const started = await ensureDaemon(ctx);
        console.log(formatRequest(r) + (started ? "\nLa fábrica estaba apagada: la encendí." : ""));
        return 0;
      }
      case "priority": {
        if (!rest[0] || !rest[1]) throw new Error("Indicá el trabajo y la prioridad: zero priority <trabajo> <baja|media|alta|urgente>");
        console.log(formatJob(setPriority(ctx, rest[0], rest[1]), { subscription: onSubscription(ctx.store, ctx.config.engine) }));
        return 0;
      }
      case "reintentar": {
        if (!rest[0]) throw new Error("Indicá el trabajo: zero reintentar <trabajo>");
        console.log(formatRetry(retryJob(ctx, rest[0])));
        const started = await ensureDaemon(ctx);
        if (started) console.log("La fábrica estaba apagada: la encendí.");
        return 0;
      }
      case "descartar": {
        if (!rest[0]) throw new Error('Indicá el trabajo: zero descartar <trabajo> [--motivo "<texto>"]');
        console.log(formatDiscard(await discardJob(ctx, rest[0], { reason: values.motivo, via: "cli" })));
        return 0;
      }
      case "status":
        console.log(rest[0] ? jobText(ctx, rest[0]) : formatStatus({ ...factoryStatus(ctx), daemonProcesses: daemonProcesses() }));
        return 0;
      case "approve": {
        if (!rest[0]) throw new Error("Indicá el trabajo: zero approve <trabajo>");
        const r = await answerAnywhere(ctx, rest[0], values.reject ? "reject" : "approve", values.note);
        if ("job" in r) console.log(formatJob(r.job, { subscription: onSubscription(ctx.store, ctx.config.engine) }));
        else {
          const started = await ensureDaemon(ctx);
          console.log(`${r.sent}${started ? "\nLa fábrica estaba apagada: la encendí." : ""}`);
        }
        return 0;
      }
      case "stop": {
        const r = await stop(ctx, rest[0]);
        console.log(r.factory ? "Fábrica detenida (andon). `zero resume` para continuar." : formatJob(r.job!, { subscription: onSubscription(ctx.store, ctx.config.engine) }));
        return 0;
      }
      case "fusionar": {
        if (!rest[0]) throw new Error("Indicá el trabajo o el pull request: zero fusionar <trabajo | url>");
        const r = await mergePullRequest(ctx, rest[0], { via: "cli" });
        console.log(formatMerge(r));
        if (r.pending && (await ensureDaemon(ctx))) console.log("La fábrica estaba apagada: la encendí.");
        return r.merged || r.pending ? 0 : 1;
      }
      case "actualizar-pr": {
        const [line, ...numbers] = rest;
        if (!line || !numbers.length) throw new Error("Indicá la línea y los pull requests: zero actualizar-pr <línea> <número>...");
        const adopted = await adoptPullRequests(ctx, { line, numbers });
        console.log(formatAdoptions(adopted));
        if (adopted.some((a) => a.job) && (await ensureDaemon(ctx))) console.log("La fábrica estaba apagada: la encendí.");
        return adopted.every((a) => a.job) ? 0 : 1;
      }
      case "tren": {
        const [line, ...numbers] = rest;
        if (!line) throw new Error("Indicá la línea: zero tren <línea> [<número>...]");
        const train = await startTrain(ctx, { line, numbers });
        console.log(formatTrain(train));
        if (await ensureDaemon(ctx)) console.log("La fábrica estaba apagada: la encendí.");
        return 0;
      }
      case "destrabar": {
        const r = requestUnjam(ctx, rest[0] ?? values.line);
        if (!r.ok) {
          console.log(r.reason);
          return 1;
        }
        console.log(r.text);
        if (await ensureDaemon(ctx)) console.log("La fábrica estaba apagada: la encendí.");
        console.log((await waitUnjamStart(ctx, r.requestedAt, { timeoutMs: STATION_WAIT_MS })).text);
        return 0;
      }
      case "investigar": {
        const r = requestInvestigation(ctx, rest.join(" "), values.line);
        if (!r.ok) {
          console.log(r.reason);
          return 1;
        }
        console.log(r.text);
        if (await ensureDaemon(ctx)) console.log("La fábrica estaba apagada: la encendí.");
        const start = await waitResearchStart(ctx, r.requestedAt, { timeoutMs: STATION_WAIT_MS });
        console.log(start.text);
        if (!values.esperar || start.notRun) return 0;
        console.log((await waitResearchEnd(ctx, r.requestedAt)).text);
        return 0;
      }
      case "rendimiento": {
        const r = requestPerformanceAudit(ctx, rest[0] ?? values.line ?? "");
        if (!r.ok) {
          console.log(r.reason);
          return 1;
        }
        console.log(r.text);
        if (await ensureDaemon(ctx)) console.log("La fábrica estaba apagada: la encendí.");
        console.log((await waitPerformanceAudit(ctx, r.requestedAt, { timeoutMs: STATION_WAIT_MS })).text);
        return 0;
      }
      case "resume":
        resume(ctx);
        console.log("Fábrica reanudada.");
        return 0;
      case "briefing": {
        const b = await briefing(ctx, values.days ? Number(values.days) : 1);
        console.log(`# ${b.title}\n\n${b.body}`);
        return 0;
      }
      case "informe": {
        const line = rest[0];
        if (values.html && !line) throw new Error("Para exportar en HTML indicá la línea: zero informe <línea> --html");
        const report = monthlyReport(ctx, { line, month: values.mes });
        if (!line) console.error("Aviso: este resultado junta todas las líneas. Para compartirlo, pedí una sola: zero informe <línea>");
        console.log(values.html ? saveReport(ctx, report.lines[0]!, "html") : monthlyMarkdown(report));
        return 0;
      }
      case "simulacro": {
        const [line, capability] = rest;
        if (!line || !capability) throw new Error("Uso: zero simulacro <línea> <capacidad> --archivos <patrón>... [--usd N] [--conservar]");
        const r = await regenerationDrill(ctx, { line, capability, patterns: values.archivos ?? [], usd: values.usd === undefined ? undefined : Number(values.usd), keep: Boolean(values.conservar) });
        console.log(formatDrill(r));
        return 0;
      }
      case "proposals": {
        if (!rest[0]) {
          console.log(formatProposals(listProposals(ctx), false, proposalsElsewhere(ctx)));
          return 0;
        }
        if ((rest[0] !== "approve" && rest[0] !== "reject") || !rest[1]) break;
        const r = await decideProposal(ctx, rest[1], rest[0], values.note);
        // An approval opens a job, and a decision sent goes out with the daemon's pass.
        const started = !("rejected" in r) && (await ensureDaemon(ctx));
        console.log(`${formatProposalDecision(rest[1], r)}${started ? "\nLa fábrica estaba apagada: la encendí." : ""}`);
        return 0;
      }
      case "research": {
        if (!rest[0]) {
          console.log(formatResearchNotes(listResearchNotes(ctx, { line: values.line, days: values.days ? Number(values.days) : undefined })));
          return 0;
        }
        if (rest[0] !== "request" || !rest[1]) break;
        const r = requestFromResearchNote(ctx, rest[1]);
        const started = await ensureDaemon(ctx);
        console.log(`${formatRequest(r)}${started ? "\nLa fábrica estaba apagada: la encendí." : ""}`);
        return 0;
      }
      case "issues": {
        if (rest[0] !== "on" && rest[0] !== "off") break;
        const r = await setIssueIntake(ctx, { line: values.line, on: rest[0] === "on", label: values.label });
        if (!r.label) {
          console.log(`La línea ${r.line} ya no toma issues de GitHub.`);
          return 0;
        }
        const repository = lineRepository(findLine(ctx.config, r.line));
        const token = githubToken();
        if (!repository) console.log(`Ojo: el remoto de la línea ${r.line} no es un repositorio de GitHub, así que no va a encontrar issues.`);
        else if (!token) console.log("Ojo: no hay acceso a GitHub. Iniciá sesión con `gh auth login` (o definí GH_TOKEN).");
        else if (await githubIssues(token, repository).ensureLabel(r.label)) console.log(`Creé la etiqueta "${r.label}" en ${repository}.`);
        console.log(
          `La línea ${r.line} toma los issues${repository ? ` de ${repository}` : ""} con la etiqueta "${r.label}". La fábrica los revisa cada minuto mientras está en marcha.\nSolo toma issues escritos y etiquetados por personas con permiso de escritura, comenta en cada uno cómo va su trabajo, y el pull request lo cierra al aceptarlo.`,
        );
        return 0;
      }
      case "mcp": {
        const [action, arg] = rest;
        if (action === "remote" && (arg === "on" || arg === "off")) {
          setRemoteMcp(ctx, arg === "on");
          if (arg === "off") {
            console.log("Chat remoto apagado: los chats conectados dejan de poder usar la fábrica (sus conexiones quedan; revocalas con `zero mcp revoke`).");
            return 0;
          }
          const view = remoteChatView(ctx);
          console.log(
            view.url
              ? `Chat remoto encendido. En tu chat agregá un conector MCP con esta dirección: ${view.url}\nCada conexión nueva la aprobás en el panel; ${view.stable ? "esta dirección es fija: sigue igual después de reiniciar la fábrica." : "esta dirección cambia si el túnel se reinicia (para una fija, mirá docs/adr/0008-tunel-con-nombre.md)."}`
              : "Chat remoto encendido, pero hace falta el túnel del panel: abrilo con `zero panel remote on` y volvé a mirar la dirección con `zero mcp clients`.",
          );
          return 0;
        }
        if (action === "clients" && !arg) {
          console.log(formatRemoteChat(remoteChatView(ctx)));
          return 0;
        }
        if (action === "revoke" && arg) {
          if (!revokeRemoteChatClient(ctx, arg)) {
            console.log(`No hay ningún chat conectado ${arg}: mirá la lista con \`zero mcp clients\`.`);
            return 1;
          }
          console.log(`Chat ${arg} revocado: sus tokens dejaron de servir.`);
          return 0;
        }
        if (action === "pendientes" && !arg) {
          console.log(formatPendingActions(pendingRemoteActions(ctx)));
          return 0;
        }
        if (action === "confirmar" && arg) {
          const r = await confirmRemoteAction(ctx, arg);
          console.log(r.text);
          if (r.job && (await ensureDaemon(ctx))) console.log("La fábrica estaba apagada: la encendí.");
          return r.ok ? 0 : 1;
        }
        break;
      }
      case "panel": {
        const [action, arg] = rest;
        if (action === "remote" && arg === "off") {
          setRemotePanel(ctx, false);
          console.log("Acceso remoto cerrado: el link de afuera deja de funcionar en unos segundos.");
          return 0;
        }
        if (action === "remote" && arg === "on") {
          if (!(await ensureCloudflared(ctx, Boolean(values.yes)))) return 1;
          setRemotePanel(ctx, true);
          await ensureDaemon(ctx);
          console.log("Abriendo el túnel…");
          const links = await waitFor(() => panelLinks(ctx).remote, 90_000);
          if (!links) console.log("El túnel todavía no respondió; probá `zero panel` en un minuto (mirá daemon.log si no aparece).");
          printPanel(panelLinks(ctx));
          return 0;
        }
        if (action === "invitar") {
          if (rest.length > 2) throw new Error('Sobran palabras: poné el nombre entre comillas si tiene espacios y repetí --solo por cada paquete: zero panel invitar "<nombre>" --solo <paquete> --solo <paquete/nombre>');
          const r = inviteGuest(ctx, { name: arg ?? "", only: values.solo ?? [], values: [...(values.alcance ?? []), ...(values.parte ?? [])], all: values.todo });
          if (!r.ok) {
            console.log(`No creé el acceso: ${r.reason}.`);
            return 1;
          }
          console.log(formatInvitation(r, daemonInfo(ctx.store).alive));
          return 0;
        }
        if (action === "invitados" && !arg) {
          console.log(formatGuests(guestList(ctx)));
          return 0;
        }
        if (action === "revocar") {
          if (rest.length !== 2) throw new Error('Indicá el invitado (entre comillas si tiene espacios): zero panel revocar "<nombre>"');
          const r = revokeGuest(ctx, arg!);
          console.log(r.ok ? r.text : `${r.text} Mirá la lista con \`zero panel invitados\`.`);
          return r.ok ? 0 : 1;
        }
        if (action === "registro" && rest.length <= 2) {
          const events = guestLog(ctx, arg);
          console.log(events ? formatGuestLog(events) : `Nunca hubo un invitado con el nombre o el id "${arg}".`);
          return events ? 0 : 1;
        }
        if (action === "fabrica" && !arg) {
          console.log(formatConnection(await checkConnection(ctx)));
          return 0;
        }
        if (action === "fabrica" && arg === "clave" && rest.length === 2) {
          const { key, created } = createFactoryKey(ctx.secrets);
          console.log(`${created ? `Clave de la fábrica creada y guardada en ${ctx.secrets.place}` : "Esta máquina ya tiene la clave de la fábrica"}:\n\n${key}\n`);
          console.log(`Cargá la misma en cada una de las otras máquinas con \`zero secret set ${FACTORY_KEY}\` (la pide sin mostrarla). No es la clave de tu link del panel. Quien la tenga puede actuar en todas las máquinas: no la compartas.`);
          return 0;
        }
        if (action && action !== "rotate") break;
        const started = await ensureDaemon(ctx);
        printPanel(panelLinks(ctx, { rotate: action === "rotate" }), action === "rotate");
        if (started) console.log("\nLa fábrica estaba apagada: la encendí (el panel tarda unos segundos en responder).");
        return 0;
      }
      case "package": {
        const [action, name] = rest;
        if (action === "list" || !action) {
          console.log(formatPackages(packageList(ctx)));
          return 0;
        }
        if (action === "add" || action === "update") {
          if (action === "add" && !name) throw new Error("Indicá la carpeta, el paquete o el repositorio: zero package add <carpeta|paquete-npm|git>");
          if (values.canal !== undefined && (action !== "add" || values.canal !== "estable")) throw new Error("El canal de un paquete se elige al agregarlo, y solo puede ser estable: zero package add <git> --canal estable");
          if (action === "add" && values.etiqueta !== undefined) throw new Error("Para agregarlo fijado a una etiqueta, ponela en la fuente: zero package add <git>#<etiqueta>");
          const ask = interactiveConfirm();
          const confirm = values.yes ? async () => true : ask.confirm;
          try {
            if (action === "add") {
              console.log(await packageAdd(ctx, { source: name!, allowCode: values["permitir-codigo"], ...(values.canal && { channel: "estable" as const }), confirm, say: (text) => console.log(text) }));
              return 0;
            }
            return (await packageUpdate(ctx, { name, ...(values.etiqueta !== undefined && { tag: values.etiqueta }), confirm, say: (text) => console.log(text) })).failed ? 1 : 0;
          } finally {
            ask.close();
          }
        }
        if (action === "run") {
          if (!name) throw new Error("Indicá la estación: zero package run <paquete>/<estación>");
          const r = requestStationRun(ctx, name, new Date(), values.pedido);
          if (!r.ok) {
            console.log(r.reason);
            return 1;
          }
          console.log(r.text);
          if (await ensureDaemon(ctx)) console.log("La fábrica estaba apagada: la encendí.");
          console.log((await waitStationStart(ctx, name, r.requestedAt, { timeoutMs: STATION_WAIT_MS })).text);
          return 0;
        }
        if (action === "upload") {
          const file = rest[2];
          if (!name || !file) throw new Error("Indicá la estación y el archivo: zero package upload <paquete>/<estación> <archivo>");
          const r = await uploadToStation(ctx, name, { name: basename(file), content: createReadStream(file), ...(values.pedido !== undefined && { request: values.pedido }) });
          if (!r.ok) {
            console.log(r.reason);
            return 1;
          }
          console.log(r.text);
          if (await ensureDaemon(ctx)) console.log("La fábrica estaba apagada: la encendí.");
          console.log((await waitStationStart(ctx, name, r.requestedAt, { timeoutMs: STATION_WAIT_MS })).text);
          return 0;
        }
        if (action !== "remove") break;
        if (!name) throw new Error("Indicá el paquete: zero package remove <nombre>");
        console.log(await packageRemove(ctx, { name }));
        return 0;
      }
      case "agent": {
        const [action, name] = rest;
        if (action === "list" || !action) {
          console.log(formatAgents(agentList(ctx, values.line)));
          return 0;
        }
        if (action === "catalog" && !name) {
          console.log(formatCatalog(agentCatalog(ctx)));
          return 0;
        }
        if (action === "catalog" && name === "add") {
          const id = rest[2];
          if (!id || !values.line) throw new Error("Indicá el agente del catálogo y la línea: zero agent catalog add <id> --line <línea>");
          const ask = interactiveConfirm();
          try {
            const r = await addFromCatalog(ctx, { id, line: values.line, confirm: values.yes ? async () => true : ask.confirm, say: (text) => console.log(text) });
            console.log(r.text);
            return r.added ? 0 : 1;
          } finally {
            ask.close();
          }
        }
        if (action === "catalog" && name === "reject") {
          const id = rest[2];
          if (!id) throw new Error("Indicá el agente del catálogo: zero agent catalog reject <id> [--motivo <texto>]");
          console.log(rejectCatalogEntry(ctx, { id, note: values.motivo }));
          return 0;
        }
        if (action !== "add" && action !== "remove") break;
        if (!name || !values.line) throw new Error(`Indicá el agente y la línea: zero agent ${action} <nombre> --line <línea>`);
        console.log(action === "add" ? await addAgent(ctx, { name, line: values.line, blocking: !values.informativo, type: values.tipo, files: values.archivos }) : await removeAgent(ctx, { name, line: values.line }));
        return 0;
      }
      case "skill": {
        const [action, skill] = rest;
        if (action === "list" || !action) {
          console.log(formatSkills(skillList(ctx)));
          return 0;
        }
        if (action !== "add" && action !== "remove") break;
        if (!skill || !values.station) throw new Error(`Indicá la skill y el agente: zero skill ${action} <skill> --station <agente> [--line <nombre>]`);
        const input = { skill, station: values.station, line: values.line };
        console.log(action === "add" ? await addSkill(ctx, input) : await removeSkill(ctx, input));
        return 0;
      }
      case "egress": {
        const [action, arg] = rest;
        if (action === "allow" || action === "block" || action === "remove") {
          if (!arg) throw new Error(`Indicá el sitio: zero egress ${action} <sitio>`);
          console.log(await setEgressRule(ctx, arg, action));
          return 0;
        }
        if (action === "mode") {
          if (!arg) throw new Error("Indicá el modo: zero egress mode blocklist|allowlist");
          console.log(await setEgressMode(ctx, arg));
          return 0;
        }
        console.log(formatEgress(egressReport(ctx, { job: action, days: values.days ? Number(values.days) : 1 })));
        return 0;
      }
      case "actualizar": {
        const r = requestUpdate(ctx);
        if (!r.ok) {
          console.log(r.reason);
          return 1;
        }
        console.log(r.text);
        if (await ensureDaemon(ctx)) console.log("La fábrica estaba apagada: la encendí.");
        const found = await waitUpdate(ctx, r.requestedAt, { timeoutMs: STATION_WAIT_MS });
        console.log(found.text);
        return found.ok ? 0 : 1;
      }
      case "liberar": {
        const ask = interactiveConfirm();
        try {
          const r = await releaseVersion(ctx, { args: rest, line: values.line, confirm: values.yes ? async () => true : ask.confirm, say: (text) => console.log(text) });
          console.log(r.text);
          return r.released ? 0 : 1;
        } finally {
          ask.close();
        }
      }
      case "remoto": {
        if (rest[0] !== "on" && rest[0] !== "off" && rest[0] !== "status") throw new Error("Indicá on, off o status: zero remoto on|off|status");
        console.log(rest[0] === "status" ? remoteSessionText(ctx) : await setRemoteSession(ctx, rest[0] === "on"));
        return 0;
      }
      case "autostart": {
        if (rest[0] !== "on" && rest[0] !== "off") throw new Error("Indicá on u off: zero autostart on|off");
        console.log((await setAutostart(ctx, rest[0] === "on")).message);
        return 0;
      }
      case "repo": {
        if (rest[0] !== "crear") break;
        if (!rest[1]) throw new Error("Indicá el nombre: zero repo crear <nombre|cuenta/nombre>");
        const ask = interactiveConfirm();
        try {
          const r = await createProject(ctx, {
            name: rest[1],
            publico: values.publico,
            coordination: values.coordinacion,
            pedido: values.pedido,
            verify: values.verify,
            setup: values.setup,
            confirm: values.yes ? async () => true : ask.confirm,
            say: (text) => console.log(text),
          });
          console.log(r.text);
          if (r.job && (await ensureDaemon(ctx))) console.log("La fábrica estaba apagada: la encendí.");
          return r.ok ? 0 : 1;
        } finally {
          ask.close();
        }
      }
      case "unirse": {
        // git runs on its own, so Ctrl+C has to reach it too.
        const stopJoin = new AbortController();
        const clone: LineCloner = async (input) => {
          console.log(`Clonando ${input.url}…`);
          const cut = () => stopJoin.abort();
          process.once("SIGINT", cut);
          await gitCloneLine(input).finally(() => process.off("SIGINT", cut));
        };
        const joined = await joinFactory(ctx, rest[0] ?? "", undefined, { ...githubJoin(ctx), clone, signal: stopJoin.signal });
        console.log(joined.text);
        return joined.joined ? 0 : 1;
      }
      case "trace":
        if (!rest[0]) throw new Error("Indicá el trabajo: zero trace <trabajo>");
        console.log(trace(ctx, rest[0]));
        return 0;
    }
  } finally {
    // A daemon that died without being asked to leaves its jobs behind: whatever command finds it so starts it again.
    if (command !== "start" && command !== "shutdown") {
      try {
        if (await reviveDaemon(ctx)) console.error("La fábrica se había caído con trabajo pendiente: la volví a encender.");
      } catch (err) {
        log.warn("cannot start the factory again", { error: err instanceof Error ? err.message : String(err) });
      }
    }
    ctx.store.close();
  }
  console.log(USAGE);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => {
    if (code >= 0) process.exit(code);
  },
  (err) => {
    if (process.env.ZERO_DEBUG) log.error("fatal", { error: err instanceof Error ? err.stack : String(err) });
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  },
);

/** Reads a secret without echoing it on a terminal, or from stdin when piped. */
async function readSecretValue(name: string): Promise<string> {
  if (!process.stdin.isTTY) {
    let input = "";
    for await (const chunk of process.stdin) input += chunk;
    return input.trim();
  }
  process.stdout.write(`Valor de ${name} (no se muestra): `);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve) => {
    let value = "";
    const onData = (buf: Buffer) => {
      for (const ch of buf.toString("utf8")) {
        if (ch === "\r" || ch === "\n") {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(value);
        }
        if (ch === "\u0003") process.exit(130);
        value = ch === "\u007f" || ch === "\b" ? value.slice(0, -1) : value + ch;
      }
    };
    process.stdin.on("data", onData);
  });
}

const YES = /^(s|si|sí|y|yes)$/i;

/** One question at a time and closed after it: a secret's raw read or a CLI's login may use the terminal next. */
async function askLine(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

/** Yes/no questions on a terminal; without one, nobody can consent, so the answer is no. */
function interactiveConfirm() {
  if (!process.stdin.isTTY) return { confirm: async () => false, close: () => {} };
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return {
    confirm: async (q: string) => YES.test((await rl.question(`${q} [s/N] `)).trim()),
    close: () => rl.close(),
  };
}

function printPanel(links: PanelLinks, rotated = false) {
  if (rotated) console.log("Clave nueva: los links y sesiones anteriores ya no sirven.\n");
  console.log(links.local ? `En esta PC:   ${links.local}` : "El panel está desactivado (panel.port: 0).");
  if (links.remote) console.log(`Desde afuera: ${links.remote}`);
  else if (links.remoteOn) console.log("Desde afuera: el túnel se está abriendo; volvé a correr `zero panel` en unos segundos.");
  if (links.local || links.remote) console.log("\nCada link lleva tu clave: no lo compartas. Si se filtró: `zero panel rotate`.");
  if (links.remote) console.log("Para cerrar el acceso desde afuera: `zero panel remote off`.");
}

/** cloudflared is downloaded only with the owner's consent (or `--yes`). */
async function ensureCloudflared(ctx: FactoryContext, yes: boolean): Promise<boolean> {
  if (findCloudflared(ctx.home)) return true;
  const plan = downloadPlan();
  if ("manual" in plan) {
    console.log(plan.manual);
    return false;
  }
  console.log(`Para abrir el panel desde afuera hace falta cloudflared (de Cloudflare, open source, Apache-2.0).\nLo descargo de sus releases oficiales en GitHub a ${ctx.home.bin}. No necesita administrador ni instala nada en el sistema.`);
  const ask = interactiveConfirm();
  const ok = yes || (await ask.confirm("¿Lo descargo?"));
  ask.close();
  if (!ok) {
    console.log("No descargué nada.");
    return false;
  }
  const d = await downloadCloudflared(ctx.home);
  console.log(`cloudflared descargado${process.platform === "win32" ? " y con la firma de Cloudflare verificada" : ""} (sha256 ${d.sha256.slice(0, 16)}…).`);
  return true;
}

async function waitFor<T>(fn: () => T | undefined, ms: number): Promise<T | undefined> {
  for (const start = Date.now(); Date.now() - start < ms; await new Promise((r) => setTimeout(r, 1000))) {
    const v = fn();
    if (v !== undefined) return v;
  }
  return undefined;
}
