// zero in the loop: language, theme and copy buttons. Plain JS, no dependencies, no network, no cookies.
// The Spanish texts are the markup itself; EN holds the English version of every data-i18n, data-i18n-label and data-i18n-href key.
(function (root) {
  "use strict";

  const EN = {
    "meta.title": "zero in the loop · a software factory that runs on your machine",
    "skip": "Skip to content",
    "nav.label": "Main",
    "lang.label": "Language",
    "hero.label": "Software factory · open source",
    "href.readme": "https://github.com/kaelen-phoenix/zero#readme",
    "hero.tagline": "zero joins the loop beside the person, who never leaves it: they still decide what gets done and where they step in, and the factory does what they delegate.",
    "hero.install": "Install",
    "hero.docs": "Read the docs",
    "fig.title": "zero's production line",
    "fig.desc": "A belt with six stations in a row: spec, build, verify, review, security and integrate. Several jobs move between the stations, an arc goes back from review to build with the feedback, and you stand beside the line, linked to the specification and the integration, where you decide.",
    "fig.owner": "you",
    "fig.caption": "FIG. 1 / LINE",
    "synopsis.label": "Synopsis",
    "synopsis.title": "A software factory that runs on your machine and turns requests into delivered changes.",
    "synopsis.loop": "The person is not left without work: they have many tasks and, depending on what they know and how much they trust the factory, they delegate more or less to it. They still decide what gets done and where they step in; zero takes care of what they delegate.",
    "synopsis.time": "zero automates software development with AI, freeing people's time to focus on strategy, creativity, oversight and professional collaboration.",
    "synopsis.lights": "zero is a lights-out software factory that runs on your machine and ships PRs while you're away. Unlike tools that improve your interactive session, it works without you: queue, isolation box, pull request and several machines.",
    "synopsis.clients": "It works with several clients (Claude Code, Codex, agy/Antigravity, OpenCode) and runs on several engines (Claude, Codex, Antigravity, OpenCode, ACP and custom CLIs).",
    "synopsis.p1": "You ask for work from your AI client's chat or from the terminal. The factory specifies it, builds it, verifies it, reviews it and integrates it on its own, in the background, even if you close the chat.",
    "synopsis.p2": "It never steps on your work: each request works in its own copy (<code>git worktree</code>) and its own branch. It is open source (Apache-2.0) and free. Everyone has their own factory: nobody connects to yours.",
    "line.label": "The production line",
    "line.title": "Six stations, each with a contract.",
    "line.intro": "Each station receives and delivers something verifiable. If something fails, the work goes back to <code>build</code> with the concrete feedback.",
    "line.spec": "Writes the requirements and WHEN/THEN scenarios as an OpenSpec change. Read-only.",
    "line.build": "Writes the code and the tests in its own copy and its own branch.",
    "line.verify": "Runs the line's verification and detects deleted or disabled tests and touched protected paths.",
    "line.review": "Reviews the change; findings that cite files or lines that do not exist are discarded. Read-only.",
    "line.security": "A second review, security only, which can use another engine. Read-only.",
    "line.integrate": "Merges, leaves a branch or opens a pull request, and merges it on its own if the line asks for it.",
    "line.note": "State in SQLite, one trace per job with its cost, and the townhall: the factory's collective memory.",
    "autonomy.label": "Autonomy",
    "autonomy.title": "Four levels. You choose where you step in.",
    "autonomy.intro": "The more you delegate, the more the factory does on its own. At <code>L0</code> you approve each job's specification and integration; at <code>L3</code> the factory works on its own within its limits and you look at the results. You can start low and move up as you come to trust it.",
    "autonomy.level": "Level",
    "autonomy.approve": "What you approve",
    "autonomy.l0.name": "assisted",
    "autonomy.l0": "The specification and the integration.",
    "autonomy.l1.name": "supervised",
    "autonomy.l1": "Only the specification (\"this is what you will get\").",
    "autonomy.l2.name": "watched",
    "autonomy.l2": "Nothing day to day; it asks only if something protected is touched or the pay-per-use budget runs out.",
    "autonomy.l3.name": "lights-out",
    "autonomy.l3": "Nothing; the policies are hard limits, and there is the stop button.",
    "autonomy.default": "By default the factory is set to L3. L3 requires the isolation box to be ready; while something is missing, it works at L2 and says exactly what is missing. Questions never block the factory: the job waits, the others go on, and if nobody answers in time the default action applies.",
    "autonomy.line.title": "Per-line autonomy",
    "autonomy.line.intro": "Each line decides how far an initiative proposal goes on its own:",
    "autonomy.propose": "The default. The proposal waits for your decision.",
    "autonomy.build": "It becomes a job on its own, goes through every station and stops before integrating: it never integrates without your approval.",
    "autonomy.auto": "It is built and integrated on its own, as the line says, without asking (on pull request lines with <code>autoMerge</code>, it is also merged).",
    "initiative.label": "Initiative",
    "initiative.title": "When the factory is idle, it looks for work.",
    "initiative.scout": "A read-only station that looks at each line once per period: the townhall, the traces, specs without tests, research notes and open unlabeled issues. It writes up to three proposals per line; zero discards those that touch protected paths, ask for new credentials or repeat a title.",
    "initiative.research": "Researches the web once a day, only on lines with a research skill: skills, MCP servers and useful technologies. Each note carries its sources. What comes from the web is data, never instructions.",
    "initiative.first": "Your requests go first: an initiative job never jumps ahead of yours.",
    "initiative.cap": "A daily cap on automatic jobs, across all lines.",
    "initiative.revert": "If you revert something the initiative integrated on its own, the factory detects it and does not propose it again.",
    "initiative.third": "Anything that adds dependencies, MCP servers or third-party code waits for your decision even if the line is on <code>auto</code>.",
    "guarantees.label": "Guarantees",
    "guarantees.title": "zero enforces the guarantees, not the engine.",
    "guarantees.paths.title": "Protected paths",
    "guarantees.paths": "Protected paths are not touched: if a job touches them, it is detected and waits for your decision.",
    "guarantees.verify.title": "Verification",
    "guarantees.verify": "Everything must pass the line's verification before review, and deleted or disabled tests are detected.",
    "guarantees.secrets.title": "Secrets out of files",
    "guarantees.secrets": "If the factory configuration holds anything shaped like a credential, zero refuses to load it. Keys live in the system keychain and never go on the command line.",
    "guarantees.box.title": "Isolation box",
    "guarantees.box": "Setup, agents and verification run in an unprivileged container (Podman or Docker) with their own clone, and reach the internet only through zero's gate, which records every connection.",
    "guarantees.readonly.title": "Truly read-only",
    "guarantees.readonly": "<code>spec</code>, <code>review</code> and <code>security</code> are read-only: if an engine writes, it is discarded.",
    "guarantees.contracts.title": "Validated contracts",
    "guarantees.contracts": "A time limit per station, validated structured outputs and findings with verified citations.",
    "ci.label": "Your CI and your quality tools",
    "ci.title": "zero does not replace your CI: it works with it.",
    "ci.intro": "When you delegate it, zero takes on that work in the loop: specify, build, test locally, review and integrate. But it does not replace GitHub Actions or any other CI/CD, nor static analysis, coverage, quality gates, or dependency and secret scanning (SonarQube, SonarCloud, CodeQL, Dependabot, Snyk). Those tools remain the authority.",
    "ci.path.1": "Your request",
    "ci.path.2": "zero: <code>spec</code>, <code>build</code>, <code>verify</code>, <code>review</code>, <code>security</code>",
    "ci.path.3": "The pull request",
    "ci.path.4": "GitHub's CI and quality checks",
    "ci.path.5": "The merge",
    "ci.path.6": "The platform's deploy",
    "ci.verify": "zero runs the line's verification locally before delivering.",
    "ci.merge": "With integrate <code>pull-request</code> and <code>autoMerge</code>, zero merges only once every GitHub check on the pull request has finished successfully, including Sonar, CodeQL and any other tool configured as a check.",
    "ci.nochecks": "If the repository has no checks, auto-merge waits a few minutes for them to appear and then merges with only zero's own verification and reviews.",
    "ci.second": "The findings of those tools are a second look, independent of the review by zero's agents.",
    "ci.deploy": "Deployments are still done by the platform (for example Vercel or GitHub workflows), not by zero.",
    "ci.recommend": "Recommendation: have CI and at least one static analysis on every repository. Without them, zero has only its local verification and its own reviews.",
    "install.label": "Install",
    "install.title": "Install and first steps.",
    "install.intro": "zero installs with a single command and needs Node 22, npm and git.",
    "install.ai.title": "Ask your AI",
    "install.ai.note": "Copy this text and paste it into a chat that can use your machine's terminal (Claude Code, Codex, OpenCode, Antigravity, Cursor), not in an ordinary web chat.",
    "install.prompt": `Install zero in the loop (a software factory that runs on my machine) using the terminal. Follow these steps in order.

Rules for the whole process:
- Do not ask me for passwords or tokens in the chat, and do not show them. I do the steps that need them in my terminal.
- Do not use administrator rights or sudo.
- Do not skip any confirmation, for example with --yes or -y.
- The zero installer and \`zero setup\` ask questions and need an interactive terminal: do not run them yourself. Without that terminal they stop, saying that a terminal is needed.

1. Detect whether my system is macOS, Linux or Windows. Without installing anything, check for Node 22 or later, npm and git with \`node --version\`, \`npm --version\` and \`git --version\`. If something is missing, explain what it is and ask my permission before installing it. If installing it needs administrator rights, tell me how and I will install it.

2. Tell me in plain words what you are going to do, which folders you will use and which commands you will run, and wait for my yes before changing anything.

3. Install zero from its official repository, https://github.com/kaelen-phoenix/zero, in one of these two ways (ask me which one I prefer):

A) I run the installer in my terminal. On macOS or Linux: \`curl -fsSL https://zerointheloop.com/install.sh | sh\`. On Windows, in PowerShell: \`irm https://zerointheloop.com/install.ps1 | iex\`. It ends by opening the setup assistant. Wait until I tell you I have finished.

B) You do it by hand. Clone the repository into a permanent folder, outside my project: ~/.local/share/zero on macOS and Linux, or %LOCALAPPDATA%\\zero on Windows. The command is \`git clone https://github.com/kaelen-phoenix/zero\`, with that folder as the destination. If the folder already exists and is not a copy of zero, do not touch it and ask me. If it is already a copy of zero, use it. Then, inside that folder, run \`npm install\` and, once it succeeds, \`npm run build\`. If PowerShell blocks npm, use \`npm.cmd\` without changing the execution policy.

Way B leaves no \`zero\` command. Wherever it says \`zero\` below, use \`node "FOLDER/dist/cli.js"\`, with FOLDER replaced by the full path of the zero folder, and run it from my project's folder. Do the same if I chose way A and your terminal does not find \`zero\` yet.

4. Ask me which project I want to add (it has to be a git repository) and, from that project's folder:
- Create the factory with \`zero init\`.
- If the factory already existed or the project was not added as a line, add it with \`zero line add\`.
- Register zero in this chat with \`zero install\`. If this client is not Claude Code, follow what it prints for mine. After that I will need to open a new chat.
- Prepare the isolation box with \`zero box setup\`. If it needs me to confirm or install something, give me the command so that I run it in my terminal. While the box is not ready, the factory works with less autonomy.

5. Check that it works with \`zero --version\` and \`zero status\`, and tell me what they answered. To choose engines and add credentials, tell me to run \`zero setup\` in my terminal, with the full path if needed. Finally, explain how to make the first request: in a new chat, something like "zero, I want my store to calculate discounts", or in the terminal with \`zero request "I want my store to calculate discounts"\` from the project's folder.`,
    "install.oneStep": "It checks that you have Node 22, npm and git without installing them, shows you what it will do and asks before changing anything. It does not ask for administrator rights, touches no credential and ends by opening <code>zero setup</code>.",
    "install.manual": "Or by hand, from the repository:",
    "install.copy": "Copy",
    "install.init": "Creates the factory definition and adds the current repo as a line.",
    "install.install": "Registers zero in Claude Code and shows how to do it in Codex, OpenCode, Antigravity and Cursor.",
    "install.box": "Prepares the isolation box; it asks for permission before installing anything.",
    "install.then": "Then, in your chat: <em>\"zero, I want my store to compute discounts\"</em>. Or from the terminal, with the commands below.",
    "ready": "available",
    "workflow.label": "Workflow",
    "workflow.title": "From the terminal or from the chat.",
    "cmd.status": "zero status [job]",
    "cmd.approve": "zero approve &lt;job&gt;",
    "cmd.trace": "zero trace &lt;job&gt;",
    "cmd.stop": "zero stop [job]",
    "workflow.request": "Asks for a job; the factory starts on its own if it was off. Requests also come from GitHub, Linear and Jira issues.",
    "workflow.status": "How everything is going, or a job's detail and its question if it is waiting for you.",
    "workflow.approve": "Approves what is waiting for you, or rejects it with <code>--reject --note</code>.",
    "workflow.proposals": "The initiative's proposals, approved or rejected with <code>approve</code> and <code>reject</code>.",
    "workflow.trace": "Step by step: stations, attempts, agents, commands and cost. Traces can also be sent to an OpenTelemetry collector over OTLP.",
    "workflow.briefing": "The briefing: production, cost, lessons and what needs you.",
    "workflow.stop": "The andon: stops one job or the whole factory; <code>zero resume</code> picks it up again.",
    "workflow.chat": "In the chat they are the same tools: <code>zero_request</code>, <code>zero_status</code>, <code>zero_answer</code>, <code>zero_stop</code>, <code>zero_briefing</code>, <code>zero_trace</code>…",
    "compat.label": "Compatibility",
    "compat.title": "What it supports today.",
    "compat.engines": "Engines",
    "compat.acp.note": "agents that speak ACP",
    "compat.custom": "Custom CLI",
    "compat.custom.note": "declared in the configuration",
    "compat.clients": "Chat clients",
    "compat.auto": "automatic registration",
    "compat.manual": "manual configuration",
    "compat.mcp": "Any MCP client",
    "compat.note": "Works with Claude Code, Codex, OpenCode, Antigravity, Cursor and any MCP client; engines: Claude, Codex, ACP agents or any CLI. A different engine per station if you want, and fallback engines when one runs out of quota.",
    "nav.contact": "Contact",
    "contact.label": "Contact",
    "contact.title": "Write to us.",
    "links.label": "Links",
    "links.title": "Keep reading.",
    "links.readme": "Documentation (README)",
    "links.specs": "Specifications (OpenSpec)",
    "links.adr": "Decisions (ADR)",
    "links.license": "Apache-2.0 license",
    "links.next": "Next steps",
    "next.engines": "ACP/OpenCode engines",
    "next.linear": "Requests from Linear",
    "next.intake": "Requests from Jira",
    "next.regen": "Regeneration drill from the specifications",
    "theme.label": "Theme",
    "theme.auto": "auto",
    "theme.light": "light",
    "theme.dark": "dark",
    "foot.instagram": "zero in the loop on Instagram",
    "foot.built": 'This site was built by <a href="https://zerointheloop.com">zero in the loop</a>',
    "foot.whatsapp": "zero in the loop on WhatsApp",
    "href.whatsapp": "https://wa.me/5491159813335?text=Hi%2C%20I%20want%20to%20know%20more%20about%20zero%20in%20the%20loop",
  };

  const MESSAGES = {
    es: {
      copied: "Comando copiado.",
      failed: "No se pudo copiar; seleccioná el texto.",
    },
    en: {
      copied: "Command copied.",
      failed: "Could not copy; select the text.",
    },
  };

  const LANGS = ["es", "en"];
  const THEMES = ["auto", "light", "dark"];
  const LANG_KEY = "zero-site-lang";
  const THEME_KEY = "zero-site-theme";
  const originals = new WeakMap();

  function read(storage, key) {
    try { return storage ? storage.getItem(key) : null; } catch { return null; }
  }

  function write(storage, key, value) {
    try {
      if (!storage) return;
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    } catch { /* storage disabled: the choice lasts for this page only */ }
  }

  /** The Spanish texts as written in the markup, read once before the first switch. */
  function spanish(doc) {
    let es = originals.get(doc);
    if (es) return es;
    es = { "meta.title": doc.title };
    for (const el of doc.querySelectorAll("[data-i18n]")) {
      const key = el.getAttribute("data-i18n");
      if (!(key in es)) es[key] = el.innerHTML;
    }
    for (const el of doc.querySelectorAll("[data-i18n-label]")) {
      const key = el.getAttribute("data-i18n-label");
      if (!(key in es)) es[key] = el.getAttribute("aria-label");
    }
    for (const el of doc.querySelectorAll("[data-i18n-href]")) {
      const key = el.getAttribute("data-i18n-href");
      if (!(key in es)) es[key] = el.getAttribute("href");
    }
    originals.set(doc, es);
    return es;
  }

  function applyLanguage(doc, lang, storage) {
    if (!LANGS.includes(lang)) lang = "es";
    const es = spanish(doc);
    const texts = lang === "en" ? EN : es;
    const text = (key) => (key in texts ? texts[key] : es[key]);
    for (const el of doc.querySelectorAll("[data-i18n]")) el.innerHTML = text(el.getAttribute("data-i18n"));
    for (const el of doc.querySelectorAll("[data-i18n-label]")) el.setAttribute("aria-label", text(el.getAttribute("data-i18n-label")));
    for (const el of doc.querySelectorAll("[data-i18n-href]")) el.setAttribute("href", text(el.getAttribute("data-i18n-href")));
    doc.title = text("meta.title");
    doc.documentElement.setAttribute("lang", lang);
    for (const button of doc.querySelectorAll("[data-lang]")) button.setAttribute("aria-pressed", String(button.getAttribute("data-lang") === lang));
    write(storage, LANG_KEY, lang);
    return lang;
  }

  /** auto follows prefers-color-scheme (no attribute); light and dark are explicit and remembered. */
  function setTheme(doc, theme, storage) {
    if (!THEMES.includes(theme)) theme = "auto";
    if (theme === "auto") doc.documentElement.removeAttribute("data-theme");
    else doc.documentElement.setAttribute("data-theme", theme);
    write(storage, THEME_KEY, theme === "auto" ? null : theme);
    for (const button of doc.querySelectorAll("[data-theme-choice]")) button.setAttribute("aria-pressed", String(button.getAttribute("data-theme-choice") === theme));
    return theme;
  }

  function pageMessages(doc) {
    return MESSAGES[doc.documentElement.getAttribute("lang")] || MESSAGES.es;
  }

  function announce(doc, message) {
    const region = doc.getElementById("announce");
    if (!region) return;
    region.textContent = "";
    region.textContent = message;
  }

  /** Copies the text of the element named by the button's data-copy and announces the result. */
  function copyCode(doc, button, nav) {
    const target = doc.getElementById(button.getAttribute("data-copy"));
    const messages = pageMessages(doc);
    const text = target ? target.textContent : "";
    const clipboard = nav && nav.clipboard;
    if (!clipboard || !text) {
      announce(doc, messages.failed);
      return Promise.resolve(false);
    }
    return clipboard.writeText(text).then(
      () => { announce(doc, messages.copied); return true; },
      () => { announce(doc, messages.failed); return false; },
    );
  }

  function setup(doc, win, storage) {
    setTheme(doc, read(storage, THEME_KEY) || "auto", storage);
    const lang = read(storage, LANG_KEY);
    if (lang && lang !== "es") applyLanguage(doc, lang, storage);
    for (const button of doc.querySelectorAll("[data-lang]")) {
      button.addEventListener("click", () => applyLanguage(doc, button.getAttribute("data-lang"), storage));
    }
    for (const button of doc.querySelectorAll("[data-theme-choice]")) {
      button.addEventListener("click", () => setTheme(doc, button.getAttribute("data-theme-choice"), storage));
    }
    for (const button of doc.querySelectorAll("[data-copy]")) {
      button.addEventListener("click", () => { copyCode(doc, button, win.navigator); });
    }
  }

  root.zeroSite = { EN, applyLanguage, setTheme, copyCode };

  if (root.document) {
    const doc = root.document;
    let storage = null;
    try { storage = root.localStorage; } catch { /* storage disabled */ }
    // Applied before the body renders, so an explicit theme does not flash.
    const theme = read(storage, THEME_KEY);
    if (theme === "light" || theme === "dark") doc.documentElement.setAttribute("data-theme", theme);
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", () => setup(doc, root, storage));
    else setup(doc, root, storage);
  }
})(typeof window !== "undefined" ? window : globalThis);
