# zero

English · [Español](README.es.md)

[![shipped by zero itself](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/kaelen-phoenix/zero/badges/self-built.json)](https://github.com/kaelen-phoenix/zero/pulls?q=is:pr+is:merged+head:zero/)

**zero in the loop**: the factory takes the human's place in the loop, and you decide where to step back in.

zero is a **lights-out software factory that runs on your machine and ships PRs while you're away**. Tools that improve your interactive session help while you sit at the keyboard; zero works without you: a queue, an isolation box, a pull request at the end and, if you want, several machines working as one factory.

Works with Claude Code, Codex, OpenCode, Antigravity, Cursor and any MCP client; engines: Claude, Codex, ACP agents or any CLI. Each client has its adapter in [`integrations/`](integrations/README.md).

![zero working: a request, the stations and the merged pull request](docs/demo/zero.gif)

You ask for work from your AI client's chat or from the terminal. The factory specifies it, builds it, verifies it, reviews it and integrates it on its own, in the background, even if you close the chat.

It is open source (Apache-2.0) and free. Everyone has their own factory: nobody connects to yours.

The project site is [zerointheloop.com](https://zerointheloop.com): it lives in `site/` as a static site (HTML, CSS and JS with no dependencies and no build step), and Vercel publishes it with `site/` as the root folder. Its contact section offers WhatsApp and Instagram to write to zero in the loop.

## How it works

```
 you, in the chat or the terminal: "I want to apply discounts to prices"
                    │
                    ▼  (zero_request / zero request)
 ┌──────────────── zero daemon (your machine) ─────────────────────────────────┐
 │  spec ──▶ build ──▶ verify ──▶ review ──▶ security ──▶ integrate             │
 │  WHEN/THEN    code +     tests, deleted   findings with        merge / branch│
 │  requirements tests      tests,           verified citations   / PR (and     │
 │  (OpenSpec)              protected paths                       auto-merge)   │
 │        ▲───────── retries with concrete feedback ──────────────────────┘     │
 │  state in SQLite · traces and costs · townhall (the network's memory)        │
 └──────────────────────────────────────────────────────────────────────────────┘
```

- **Stations with a contract.** Each station receives and delivers something verifiable. The specification is an OpenSpec change with requirements and scenarios.
- **zero enforces the guarantees, not the engine:**
  - the `spec`, `review` and `security` stations are read-only (if an engine writes, it is discarded);
  - `security` is a second review, security only, which can use another engine;
  - every station has a time limit;
  - structured outputs are validated;
  - deleted or disabled tests are detected;
  - protected paths are not touched;
  - review findings that cite files or lines that do not exist are discarded;
  - what the factory produces while working does not enter a repository (see [What stays on your machine](#what-stays-on-your-machine)).
- **It never overwrites your work.** Each request works in its own copy (`git worktree`) and its own branch. It only integrates into your branch if your copy is clean; otherwise it asks you. If a work copy cannot be removed when a job ends (a locked folder on Windows), the job keeps its result: the cleanup is retried in the background and shows in `zero status` until the copy is gone. A job that hits a locked folder while resuming or integrating goes back to the queue (or stays delivered) instead of failing, and the processes an interrupted job left in its copy are closed when the factory starts again.
- **Time for people.** zero automates software development with AI, freeing people's time to focus on strategy, creativity, oversight and professional collaboration.
- **Engine-agnostic.** Claude (Agent SDK), Codex, Antigravity, OpenCode, any agent that speaks ACP (Agent Client Protocol) or any CLI declared in the configuration, and a different one per station if you want.

### Large requests in stages

A build call has a time limit (`stations.build.timeoutMinutes`, 45 minutes by default). When a request has many tasks or touches many areas of the code, the spec station splits it into stages, each small enough for one build call; `tasks.md` lists them as numbered sections. zero builds and verifies each stage in the same branch, one after the other, and runs the reviews once, after the last one. A stage that passes verify is kept: its commits stay, and if the next stage fails or its build is cut by the time limit, only that stage is built again on top of them, also when the job resumes after a restart. Attempts (`maxAttempts`) count per stage, and a stage that uses them all fails the job, naming the stage. `zero status` shows `etapa 2 de 4` next to the station, and the panel's production line shows the stage and its title.

## Autonomy levels

| Level | What you approve |
|---|---|
| L0 assisted | The specification and the integration |
| L1 supervised | Only the specification ("this is what you will get") |
| L2 watched | Nothing day to day; it asks only when something protected is touched or the pay-per-use budget runs out |
| L3 lights-out | Nothing; policies are hard limits, and there is the stop button |

By default the factory is configured at **L3**. L3 requires the **isolation box** to be ready (see below); while something is missing, **it works at L2 and says exactly what is missing**. Questions never block the factory: the job waits, the others keep going, and if nobody answers in time the default action applies.

## Why it's safe to leave it running

- **Isolation box.** Everything that runs code runs in a container with no privileges ([Isolation box](#isolation-box)).
- **Internet egress gate.** The box goes out only through a gate that blocks suspicious destinations ([Internet egress](#internet-egress)).
- **Read-only stations and a second security review.** `spec`, `review` and `security` cannot write ([How it works](#how-it-works)).
- **Protected paths.** Workflows, agent settings and secrets are not touched without your approval ([The factory](#the-factory-zerozerofactoryyaml)).
- **Deleted tests are detected.** A job that removes or disables tests does not pass ([How it works](#how-it-works)).
- **Spending limits per day and per job.** `usdPerDay` and `usdPerJob` are hard caps ([The factory](#the-factory-zerozerofactoryyaml)).
- **It never overwrites your work.** Each request has its own worktree and branch ([How it works](#how-it-works)).
- **Andon.** `zero stop` halts a job or the whole factory at once ([Getting started](#getting-started)).

## Try it in 5 minutes

A tiny sample project with a passing test, from the installation to your first pull request (you need Node 22, git, the GitHub CLI `gh` signed in and an engine set up by `zero setup`):

```sh
curl -fsSL https://zerointheloop.com/install.sh | sh
mkdir hello-zero && cd hello-zero && git init -q && npm init -y >/dev/null && npm pkg set scripts.test="node --test" && printf 'require("node:test")("works", () => {});\n' > hello.test.js && git add -A && git commit -qm init && gh repo create hello-zero --public --source . --push && zero init
zero request "add a greet(name) function with its test"
zero status
```

Follow the job with `zero status`; when the factory delivers, the pull request appears in your `hello-zero` repository on GitHub.

## Getting started

**Ask your AI.** Copy this text and paste it into a chat that can use your machine's terminal (Claude Code, Codex, OpenCode, Antigravity, Cursor), not in an ordinary web chat.

```text
Install zero in the loop (a software factory that runs on my machine) using the terminal. Follow these steps in order.

Rules for the whole process:
- Do not ask me for passwords or tokens in the chat, and do not show them. I do the steps that need them in my terminal.
- Do not use administrator rights or sudo.
- Do not skip any confirmation, for example with --yes or -y.
- The zero installer and `zero setup` ask questions and need an interactive terminal: do not run them yourself. Without that terminal they stop, saying that a terminal is needed.

1. Detect whether my system is macOS, Linux or Windows. Without installing anything, check for Node 22 or later, npm and git with `node --version`, `npm --version` and `git --version`. If something is missing, explain what it is and ask my permission before installing it. If installing it needs administrator rights, tell me how and I will install it.

2. Tell me in plain words what you are going to do, which folders you will use and which commands you will run, and wait for my yes before changing anything.

3. Install zero from its official repository, https://github.com/kaelen-phoenix/zero, in one of these two ways (ask me which one I prefer):

A) I run the installer in my terminal. On macOS or Linux: `curl -fsSL https://zerointheloop.com/install.sh | sh`. On Windows, in PowerShell: `irm https://zerointheloop.com/install.ps1 | iex`. It ends by opening the setup assistant. Wait until I tell you I have finished.

B) You do it by hand. Clone the repository into a permanent folder, outside my project: ~/.local/share/zero on macOS and Linux, or %LOCALAPPDATA%\zero on Windows. The command is `git clone https://github.com/kaelen-phoenix/zero`, with that folder as the destination. If the folder already exists and is not a copy of zero, do not touch it and ask me. If it is already a copy of zero, use it. Then, inside that folder, run `npm install` and, once it succeeds, `npm run build`. If PowerShell blocks npm, use `npm.cmd` without changing the execution policy.

Way B leaves no `zero` command. Wherever it says `zero` below, use `node "FOLDER/dist/cli.js"`, with FOLDER replaced by the full path of the zero folder, and run it from my project's folder. Do the same if I chose way A and your terminal does not find `zero` yet.

4. Ask me which project I want to add (it has to be a git repository) and, from that project's folder:
- Create the factory with `zero init`.
- If the factory already existed or the project was not added as a line, add it with `zero line add`.
- Register zero in this chat with `zero install`. If this client is not Claude Code, follow what it prints for mine. After that I will need to open a new chat.
- Prepare the isolation box with `zero box setup`. If it needs me to confirm or install something, give me the command so that I run it in my terminal. While the box is not ready, the factory works with less autonomy.

5. Check that it works with `zero --version` and `zero status`, and tell me what they answered. To choose engines and add credentials, tell me to run `zero setup` in my terminal, with the full path if needed. Finally, explain how to make the first request: in a new chat, something like "zero, I want my store to calculate discounts", or in the terminal with `zero request "I want my store to calculate discounts"` from the project's folder.
```

Or install it yourself:

```sh
curl -fsSL https://zerointheloop.com/install.sh | sh     # macOS and Linux
irm https://zerointheloop.com/install.ps1 | iex          # Windows (PowerShell)
```

One step, on macOS, Linux or Windows. The installer checks that you have Node 22 or later, npm and git, and installs none of them: if one is missing it tells you where to get it and changes nothing. Then it shows you the folder (`~/.local/share/zero`, or `%LOCALAPPDATA%\zero` on Windows; `ZERO_INSTALL_DIR` changes it), the commands it will run and where it creates the `zero` command, and asks before changing anything (the default answer is no). It does not need administrator rights: it writes only in your user folders and, on Windows, adds the command to your user PATH. It never asks for or stores a key or token; it ends by launching `zero setup` on your terminal, which takes care of engines, credentials, limits, the box and GitHub. Running it again updates the same copy.

By hand, from the repository:

```sh
git clone https://github.com/kaelen-phoenix/zero && cd zero
npm install && npm run build
node dist/cli.js init       # creates ~/.zero/zero.factory.yaml and adds the current repo as a line
node dist/cli.js install    # registers zero in Claude Code (and shows how to do it in Codex, OpenCode, Antigravity and Cursor: see integrations/)
node dist/cli.js box setup  # prepares the isolation box (asks permission before installing anything)
```

Then, in your chat: *"zero, I want my store to calculate discounts"*. Or from the terminal:

```sh
zero request "I want my store to calculate discounts"   # the factory starts on its own if it was off
zero status                    # how everything is going
zero status <id>               # a job's detail, and the question if it is waiting for you
zero approve <id>              # approve (or --reject --note "why")
zero trace <id>                # step by step: stations, attempts, agents, commands, cost
zero briefing                  # report: production, cost, lessons, what needs you
zero informe [line] [--mes AAAA-MM] [--html]   # monthly report per line, to share with its client
zero descartar <job> [--motivo "<text>"]   # closes a job you no longer need, with its pull request and its branch
zero fusionar <job | url>      # merges a pull request the factory delivered, once GitHub says it is ready
zero actualizar-pr <line> <number>...   # updates open pull requests of the line with its base, in that order
zero actualizar                # moves zero to the newest version of its channel now (see Update channels)
zero liberar [<commit>] [<version>] [--line <line>]   # publishes a release for the installations on the stable channel
zero tren <line> [<number>...]   # merges the line's stuck pull requests one at a time, oldest first
zero investigar "<topic>" [--line <line>]   # web research now on a topic, without waiting for the initiative
zero rendimiento <line>        # performance audit of the line's code now: proposals ordered by impact, nothing built
zero stop [id]                 # andon: stops a job or the whole factory · zero resume
zero line add <path>           # add another project
zero line pause <line>         # pauses a line: nothing new starts in it · zero line resume <line>
zero line archive <line>       # takes a line out of work, keeping its history · zero line restore <line>
zero line remove <line> [-y]   # deletes a line and its history, after asking you
zero start [--detach] · zero shutdown
```

The chat does the same with these tools:

- `zero_request`: asks for work
- `zero_status`: the factory's status, or a job's
- `zero_answer`: answers a job's question
- `zero_stop`: andon, stops a job or the whole factory
- `zero_discard`: closes a job you no longer need, with its pull request and its branch
- `zero_line_archive`: archives a line; from the remote chat it waits for your confirmation
- `zero_resume`: resumes after the andon
- `zero_line_pause`: pauses a line
- `zero_line_resume`: resumes a paused line
- `zero_briefing`: the briefing
- `zero_monthly_report`: the monthly report
- `zero_trace`: a job's trace
- `zero_lines`: the production lines
- `zero_session`: the remote chat session
- `zero_proposals`: the initiative's proposals
- `zero_proposal_decide`: approves or rejects a proposal (initiative)
- `zero_research`: the research notes
- `zero_research_request`: turns a research note into a job
- `zero_package_run`: a package station on demand, with an optional `request`
- `zero_package_upload`: a file for a package station that takes uploads
- `zero_unjam`: the unjam station now, for one line or for all of them
- `zero_update`: updates zero to the newest version of its channel, once no job is running
- `zero_investigate`: web research now on the `topic` you give, for one line
- `zero_merge`: merges a pull request the factory delivered, once GitHub says it is ready
- `zero_egress`: internet egress
- `zero_egress_block`: blocks a site (internet egress)
- `zero_repo_create`: asks to create a new project on GitHub; nothing is created until you confirm it

### Start at login (`autostart`)

```sh
zero autostart on    # registers the start at login, without administrator rights
zero autostart off   # removes it
```

With `autostart: true` in the factory file, zero registers its own start when you log in, only for your user: a file in your Startup folder on Windows, a LaunchAgent on macOS, a systemd user service on Linux. Each one runs `zero start --detach` for this factory's folder. `zero autostart off` (or `autostart: false`) removes it. `zero setup` asks whether you want it (the default answer is no), and the chat cannot change it. Inside the Docker container there is nothing to register: compose's restart policy brings the factory back.

If the factory goes down without a `zero shutdown` (the machine restarted, the process died) while jobs were in progress or queued, whatever runs next brings it back: the start at login, the MCP server when your chat opens it, or any `zero` command, which says `La fábrica se había caído con trabajo pendiente: la volví a encender.` The jobs resume from their checkpoint. A factory you turned off on purpose stays off. `zero status` tells both cases apart: `apagada a propósito desde HH:MM`, or `se cayó` with its last heartbeat and how many jobs were left in progress.

### Keep the machine awake (`keepAwake`)

```yaml
keepAwake: working   # working (default) | always | off
keepAwakeLid: false  # Linux only: also block the lid switch (the laptop heats up)
```

If the machine sleeps from inactivity the factory stops. With `keepAwake: working` zero holds the machine awake only while a job runs, a package station is in progress or the remote chat session (`zero remoto`) is active on this machine; with `always`, for as long as the factory is on; with `off`, never. The screen can still turn off and lock: only the system's idle sleep is prevented. It needs no administrator rights, `sudo` or `powercfg`:

- macOS: `caffeinate -i -w <pid>` (plus `-s` on AC power).
- Windows: a PowerShell helper that calls `SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)` and waits for zero's process.
- Linux: `systemd-inhibit --what=idle:sleep --who=zero --mode=block` over a process that waits for zero's process. With `keepAwakeLid: true` it also adds `handle-lid-switch` (logind allows it to the active session); it is off by default because a closed laptop in a bag heats up.

The helper always waits for zero's process, so if zero dies the machine is no longer held, and the new process after a restart or self-update takes the hold again on its first loop. If the tool is missing (Linux without systemd, a server that never sleeps) zero does nothing and `zero status` says so once, with no error. `zero setup` asks the mode and the panel's summary has a form to change it. `zero status` and the panel show `mantiene la máquina despierta (N trabajos corriendo)` (with `sesión remota` among the reasons when the session holds it) or `la máquina puede dormirse`.

Closing a laptop's lid still sleeps it on macOS and Windows (holding it awake with the lid closed needs administrator rights or a closed-lid mode with an external monitor); in a distributed factory another machine takes over its jobs after 10 minutes. Inside the Docker container this does not apply: keeping the host awake is up to the host.

### Remote chat session (`zero remoto`)

```sh
zero remoto on       # keeps a remote session of your chat client on (Claude Code with Remote Control)
zero remoto off      # turns it off
zero remoto status   # whether it is active, since when, its last check, the machine and how to connect
```

zero keeps a full session of your chat client (with its tools) running on this machine, so you can talk to it from your phone or another computer. It is not the `zero mcp remote` connector, which only drives the factory. It is off unless the factory file has `remoteSession`, for example `remoteSession: { client: claude-code, cwd: /path/to/folder, name: my-session, checkMinutes: 5, machine: my-machine }`; `zero setup` asks whether you want it (the default answer is no). The daemon starts it when the factory starts (also after a restart of the machine or a self-update) with the client's own login: zero stores no token. Every `checkMinutes` it checks that the process is alive and, if the client allows it, that the session is still connected; a dead session is restarted with growing waits and, after 5 failed attempts, shows up as a jam with the reason and what to do (for example, log in to Claude Code again). A session you opened by hand is never killed or duplicated: zero watches it, and `zero remoto off` only stops watching it. `zero status`, the briefing and the panel show it, and the `zero_session` chat tool reads it (turning it on or off is only for you, on the terminal). While it is active, with `keepAwake` `working` or `always` it keeps the machine awake, so the warning only mentions the lid on macOS and Windows; with `keepAwake: off` it still asks you to leave the machine awake.

Only Claude Code has an adapter. Codex, OpenCode, Antigravity and Cursor have no verified equivalent: zero says so and starts nothing. With `machine` it runs on that machine only; with `failover: [machine, ...]` and the distributed factory on, the machines share one lease, like the stations' failover, so there is never more than one session. The client is never started with a permission mode that skips approvals (`permissionMode` defaults to the client's normal one). With the lid closed on Mac or Windows the session drops, and so does a machine that goes to sleep.

An open session gives whoever reaches it your access to this machine: protect the client's account and keep the permission mode normal.

### New project (`zero repo crear`)

```sh
zero repo crear demo-acme --pedido "Demo web para Acme con turnos online"
zero repo crear zero-coord --coordinacion
```

To start a project from scratch, `zero repo crear <name|account/name>` creates the repository on GitHub (private unless you pass `--publico`), clones it into `ZERO_HOME/projects/<line>` and adds it as a new line that delivers through pull requests, with the `--setup` and `--verify` commands you give (or the ones it detects in the clone). With `--pedido "..."` it also opens the first job with that text, which goes down the line like any other. Creating a repository is visible from outside and hard to undo, so zero first shows you the plan (name, visibility and folder) and creates it only when you confirm (or with `--yes`); without a terminal and without `--yes` it creates nothing, and no agent or station creates one on its own. If GitHub refuses, zero tells you why: the token has no permission to create repositories (Administration write on a fine-grained token, the `repo` scope on a classic one, or membership of the organization), the token is invalid or expired, or the name is already taken. If the clone fails, the repository stays on GitHub and zero gives you its URL. With `--coordinacion` it creates the private coordination repository of a distributed factory and joins this machine to it, without cloning it or adding a line. From the chat, `zero_repo_create` (name, `publico` and `pedido`) creates nothing at once, not even from a chat on this machine: it waits for your confirmation with `zero mcp confirmar <id>` or in the panel's "Chat remoto" tab.

### Several machines (`zero unirse`)

```sh
gh repo create me/zero-coord --private --add-readme   # once; --add-readme leaves the first commit GitHub needs
zero unirse me/zero-coord                             # on each machine
```

A factory can live on more than one of your machines. Create a private GitHub repository for coordination (or let `zero repo crear <name> --coordinacion` create it and join this machine), then run `zero unirse <account/repo>` on each machine: zero checks that the repository is private (it refuses a public one or one it cannot read) and writes only `distributed: { repository }` to the factory file. Without a repository, or with one it cannot use, it explains how to create it; zero creates nothing on its own. Secrets stay in each machine's own store and never travel through that repository. Restart the factory (`zero shutdown` and `zero start`) after joining.

```yaml
distributed:
  repository: me/zero-coord
  machine: cloud                 # optional: this machine's name; without it, the host's
```

- **Who is there.** Each machine writes its heartbeat there every `heartbeatSeconds` (60 by default) through the GitHub quota meter, without GitHub Actions, and `zero status` and the panel show a `Máquinas:` block: each machine, `viva` or `caída` (no heartbeat within `leaseMinutes`, 10 by default), its last heartbeat and its jobs. The machines coordinate through that repository; they connect to each other only if you set up [one panel for the whole factory](#one-panel-for-the-whole-factory-tailscale).
- **A shared queue.** Every machine takes jobs from the same queue, each job on one machine at a time, and only those it can do (the box and the engines it has). If one goes down, another takes its jobs over from the last checkpoint pushed; what was not pushed is done again.
- **Order holds across machines.** A job [that goes after other work](#work-that-goes-after-other-work) is not put on the shared queue until it can start, so no machine takes it early (an older version neither). The machine you asked from holds it: while that one is off, the job waits. A dependency that another machine finished is checked with the pull request or commit that machine left; if it left none (an older version, or a `branch` delivery), the job keeps waiting and says so: discard it and ask again with `#N`.
- **Lines cloned on their own.** Each machine publishes its lines that have a GitHub remote (name, repository, base branch, `setup`, `verify` and integration; never paths, secrets or the rest of its configuration), and the others clone them into `ZERO_HOME/lines` when they join and whenever a new one appears, with git's own credentials. A line that already exists on a machine is never changed, and package lines are not shared. With `platforms` (`win32`, `darwin`, `linux`) a line says where it can be worked on: a machine with another platform, or without its engines, does not clone it, and `zero status` and the panel say why.
- **Cloned lines run commands.** A cloned line brings the `setup` and `verify` commands that this machine will run: whoever can write in the coordination repository can add lines. Keep it yours alone.
- **Use `integrate: pull-request` in shared lines.** With `merge` or `branch`, the work is delivered in the clone of the machine that did it, and the others do not see it.
- **One budget.** What every machine spends counts against the same limits (`usdPerDay`, `usdPerInitiative`, `usdPerJob`), and a subscription has one quota: an engine paused on one machine by its plan or by `reservePercent` is paused on all. This assumes that they all use the same account. What the others spent arrives up to a heartbeat late, so several machines working at once can go a little over a cap.
- **From any of them.** The chat, the CLI and the panel of any machine show the jobs of all, with the machine's name, and from there you can ask for work (also for a line that machine does not have), answer, approve, and decide proposals. What is for another machine goes out with the next heartbeat and is applied with that machine's, not at once; if it is down, when it comes back. With [the panels connected](#one-panel-for-the-whole-factory-tailscale), the panel also shows the trace of another machine's job and answers, retries, discards or stops it at once. From the terminal and the chat those, and merging from anywhere, are still for the machine that has it.
- **Packages.** They are not copied between machines, and their stations can be pinned to one (see [Agent packages](#agent-packages)).
- **Station failover.** A package's station can list several machines and run on the first one that is alive, with another taking it over if it goes down (see [Agent packages](#agent-packages)).

Without `distributed`, a single-machine factory works as always and sends nothing. The reasons and the protocol are in `docs/adr/0007-fabrica-distribuida.md`.

#### One panel for the whole factory (Tailscale)

The panel of any machine can connect to the others' and show the whole factory live: the state of every job, why it failed, its question, pull request, cost and trace. From there you answer, retry, discard or stop any job; the machine that has it does it, with the same checks as if you had asked there. For that the machines have to reach each other over a private network. [Tailscale](https://tailscale.com) is one that opens no ports; zero does not install Tailscale or any other program, you do.

Do steps 1 to 6 on every machine.

1. Install Tailscale from https://tailscale.com/download, with your own account. It asks for administrator rights.
2. Sign in, with the same account on every machine (on Linux, `tailscale` asks for `sudo`):

```sh
tailscale up                   # opens the browser, or shows a link, to sign in
tailscale status               # your machines, with their names and addresses
```

3. In the DNS page of Tailscale's admin console, check that MagicDNS is on. It gives each machine a name like `pc-vieja.mi-red.ts.net`.
4. Publish the panel's local port, only inside your private network. The panel keeps listening on `127.0.0.1`, and `--bg` keeps it published after a restart:

```sh
tailscale serve --bg --http=4848 http://127.0.0.1:4848
tailscale serve status         # shows this machine's address
```

Do not use `tailscale funnel`: it publishes to the whole internet. The address is `http`, and Tailscale encrypts what travels between the machines.

5. Write that address, this machine's own, in its factory file:

```yaml
distributed:
  repository: me/zero-coord
  panelUrl: http://pc-vieja.mi-red.ts.net:4848   # only the address: no path, user or password
```

6. Load the same factory key on all of them: create it on one, copy it to the others, and restart each factory:

```sh
zero panel fabrica clave               # on the first machine: creates the key and shows it
zero secret set ZERO_FACTORY_KEY       # on each of the others: asks for it without showing it
zero shutdown                          # on each one, to read the new address
zero start
```

7. After a heartbeat or two, check the connection from any of them:

```sh
zero panel fabrica             # each other machine: connected, no address, no answer or signature rejected
```

8. To get in from your phone, open remote access only on one machine, ideally one that is always on. You see and handle the whole factory from there: the browser talks only to that machine, and that one to the others.

```sh
zero panel remote on           # only on that machine
```

- **The factory key.** It is not the key of your panel link. It lives in each machine's secret store, signs every request and answer, and never travels nor goes in the coordination repository. Whoever has it can act on every machine. To change it, load the new one on all: meanwhile, those that do not match show as not connected.
- **If a machine does not answer** (asleep, no network), the panel marks it `sin conexión`, shows the last thing it published and goes on with the others. Your answers wait in the coordination repository and are applied when it comes back: a question does not expire until that machine has read them (or has tried for 60 minutes without reaching GitHub). If nobody answered, its default answer applies. Retrying, discarding and stopping stay disabled until it connects.
- **If it does not connect.** With the signature rejected, check that the key is the same and that the clocks are right: more than 5 minutes apart, they do not accept each other. With no answer, check `tailscale status`, `tailscale serve status` and that `panelUrl` is exactly the published address, port included.
- **Without Tailscale.** `panelUrl` takes any private address: a private IP, a name without dots, or one ending in `.ts.net`, `.local` or `.internal`. With `http` the signature prevents changes but does not hide the content, so use it only inside an encrypted network, not on a shared local one.

A machine without `panelUrl` or without the key goes on as before: its jobs show with its last heartbeat, and answers go through the coordination repository. The reasons are in `docs/adr/0011-panel-entre-maquinas.md`.

### Linux machine in the cloud

To add a Linux virtual machine that works on its own, with no desktop and no open ports. It needs:

- Debian 12, Ubuntu 24.04 or later, with systemd and a user of yours that is not root. Other distributions work with their own package names.
- Node 22 or later and npm, installed for the whole system ([nodejs.org](https://nodejs.org)): the service does not read your shell's configuration, so it does not find what a version manager leaves in your folder.
- Outgoing HTTPS. Nothing comes in except your own SSH: leave every other port closed, the panel's 4848 included.

The commands with `sudo` need administrator rights and you run them; zero asks for none.

```sh
sudo apt install git gh podman uidmap gnome-keyring dbus-user-session   # administrator
sudo npm install -g @anthropic-ai/claude-code                           # administrator: the CLIs of the engines you will use
sudo loginctl enable-linger "$USER"                                     # administrator: your user's services start with the machine
```

**Box.** zero uses Podman without root: `podman info` has to answer with your user. If it complains about identifiers, your user needs a range in `/etc/subuid` and `/etc/subgid` (an administrator adds it with `usermod --add-subuids` and `--add-subgids`). If it refuses `--cpus`, systemd does not delegate that controller to your user: an administrator adds it (`Delegate=cpu cpuset io memory pids` in a drop-in of `user@.service`).

**Keyring.** zero keeps the panel's key and the credentials in the system keyring (Secret Service), never in a file. With no desktop it has to be unlocked by hand. This asks for its password without showing it, and the first time it creates the keyring:

```sh
read -rsp "Keyring password: " KEYRING && printf %s "$KEYRING" | gnome-keyring-daemon --replace --unlock --components=secrets; unset KEYRING
```

**After every restart the keyring is locked again**: the service starts the factory on its own, but the panel and the stored credentials do not work until you come in through SSH, run that command again and restart the factory (`zero shutdown` and `zero start --detach`).

**Install and join.** With the keyring unlocked:

```sh
curl -fsSL https://zerointheloop.com/install.sh | sh   # ends by opening zero setup
zero init                                              # creates the factory if zero setup did not
zero setup                                             # engines, limits, panel and GitHub; run it again to change anything
gh auth login --git-protocol https --web               # shows a code to type in the browser of another machine
gh auth setup-git                                      # git asks gh for the credential when it clones the lines
zero box setup                                         # builds the box's image with Podman
claude setup-token                                     # your subscription's token
zero secret set CLAUDE_CODE_OAUTH_TOKEN                # pasted without being shown, kept in the keyring
zero unirse me/zero-coord                              # joins the factory and clones its lines
zero autostart on                                      # the user service that starts with the machine
zero shutdown && zero start --detach                   # starts it already joined
zero panel remote on                                   # the panel through the tunnel, no open port
```

- No secret is pasted into a file, an argument or an environment variable: `zero secret set` and `zero setup` ask for it without showing it. With the keyring unlocked, `gh auth login` leaves its session there; without one it leaves it in a file **in plain text**. `gh auth status` tells which.
- Codex needs a key inside the box (`zero secret set OPENAI_API_KEY`). `codex login --device-auth` leaves its session in a file that the CLI manages, unencrypted: use the key if you would rather avoid that.
- `zero setup` may already have done the steps of GitHub, the token and the start at login: running them again does no harm.
- `zero panel remote on` asks before downloading `cloudflared`, which only makes outgoing connections, and gives you the link. The panel of any other machine also shows the whole factory.
- If an engine's CLI is in a folder of yours such as `~/.local/bin`, put that folder in the `PATH` of `~/.config/environment.d/zero.conf`: the service does not read `.bashrc`.
- What should never go out from a cloud address, such as a package's station, is pinned to another machine (see [Agent packages](#agent-packages)).

zero's tests do not exercise this installation: they only check that this guide has its pieces. Podman without root, the keyring with no desktop, the systemd service after a restart, the logins and the tunnel have not been run by them on a cloud machine.

## Install with Docker

The image is built from this repository, with zero, Node 22, git, `gh`, the Docker client and only the AI CLIs you name. Nothing gets installed later: to add a CLI you rebuild.

```sh
git clone https://github.com/kaelen-phoenix/zero && cd zero
mkdir -p secrets && openssl rand -hex 32 > secrets/zero_master_key   # encrypts the secrets kept in the volume; keep a copy outside it
ZERO_CLIS=claude,codex docker compose build                          # claude, codex or both
docker compose run --rm zero setup                                   # asks how you will work; run it again to change anything
docker compose up -d
docker compose exec zero zero panel                                  # the panel link, with your key
```

`zero setup` asks:

- **How you will work:** subscription, API key or both. Each engine is chosen from `claude` and `codex`; the first goes to `engine` and the rest to `fallback`. With both, you pick one engine for each side, and they have to be different. Gemini is not an engine of zero yet.
- **Limits:** `usdPerDay` and `usdPerJob` when an engine is paid per use, `reservePercent` when one is on a plan. It leaves the others alone.
- **Isolation:** see below.
- **Panel port and GitHub:** `gh auth login`, a token stored as `GH_TOKEN`, or nothing.

API keys and tokens are typed without being shown; they never go in arguments, in the file or in the log. Logins run with your consent on your terminal. `claude setup-token` gives a token that the wizard stores. `codex login --device-auth` and `gh auth login` leave their session in the volume, **not encrypted**, because each CLI manages it on its own: use a key or a token if you would rather avoid that. Choosing a method deletes the stored credential of the other one for that engine, and warns you about one in an environment variable or Docker secret, which it cannot delete.

**Volumes.** `zero-data` holds `ZERO_HOME` (`state.db`, `zero.factory.yaml`, jobs, `secrets.enc`) and `HOME` (the CLIs' sessions). `zero-repos`, at `/repos`, holds the lines' repositories. Recreating or updating the container loses neither.

```sh
docker compose exec zero git clone https://github.com/you/shop /repos/shop
docker compose exec zero zero line add /repos/shop
docker compose build && docker compose up -d                         # update
```

Only `https` remotes work: pushing uses zero's GitHub token through `zero git-credential`, and the container has no ssh key.

**Secrets.** There is no keychain in a container. A credential is looked up first in an environment variable, then in the Docker secret `/run/secrets/<NAME>`, and last in `secrets.enc` (AES-256-GCM, mode 600), whose key is the `zero_master_key` secret, kept outside the volume. Without that key nothing is written, and if you lose it the stored secrets cannot be read. Avoid environment variables: `docker inspect` shows them. Docker secrets go in your own compose file:

```yaml
services:
  zero:
    secrets: [zero_master_key, OPENAI_API_KEY]
secrets:
  OPENAI_API_KEY:
    file: ./secrets/openai_api_key
```

**Panel.** It is published on `ZERO_PANEL_PORT` (4848 by default), bound to `127.0.0.1` on your machine. It still asks for the key. Set both in `.env`, next to `compose.yaml`, and answer the same port in `zero setup`:

```sh
ZERO_PANEL_PORT=8080
ZERO_PANEL_BIND=0.0.0.0              # opens it to your network: use it only if you need it
```

**Isolation.** `compose.yaml` gives the container no access to Docker, and you choose in `zero setup`; zero never lowers the guarantee on its own. Until you choose, or while the box is not ready, jobs **wait in the queue** and `zero status` says why. Docker-in-Docker is not offered because it needs `--privileged`.

- **Box through the host's socket.** Jobs run in the box and leave through the gate, as on a machine. `docker/compose.box.yaml` mounts `/var/run/docker.sock`. **The socket gives whatever runs in zero's container control over your machine**: agents inside the box do not see it, but zero, package stations with `allowCode` and stations that run outside the box (like the initiative) do. The data folder has the same path inside and out, because the host's Docker resolves the paths zero mounts. Inside the box, Codex needs an API key: its subscription session stays in `HOME`. While a job runs, `docker inspect` on the box shows the credentials it was given.

```sh
export ZERO_DATA=/srv/zero                                           # absolute path on your machine
mkdir -p "$ZERO_DATA/home" "$ZERO_DATA/user" "$ZERO_DATA/tmp"
export ZERO_DOCKER_GID=$(stat -c %g /var/run/docker.sock)
docker compose -f compose.yaml -f docker/compose.box.yaml run --rm zero setup
docker compose -f compose.yaml -f docker/compose.box.yaml run --rm zero box setup
docker compose -f compose.yaml -f docker/compose.box.yaml up -d
```

- **No box.** `isolation: worktree`, only after a warning and a confirmation whose default is no. **Agents run in the same container as the key and the secrets**, can read them, and go online without passing through the gate. The factory stays below L3.

This installation is not exercised end to end by zero's tests, which only check these files: the image, the CLI logins and the box through the socket have not been run by them. See [ADR 0003](docs/adr/0003-fabrica-en-docker.md).

## Job priorities

Every job has a priority: `baja` (low), `media` (medium, the default), `alta` (high) or `urgente` (urgent). The factory always takes the highest priority first and, within the same one, the oldest job.

- **baja**: only when nothing else is queued or running. The initiative's own jobs and the ones a package asks for start here.
- **media**: in order of arrival.
- **alta**: goes ahead of everything queued, without stopping what is already running.
- **urgente**: for cases like a security patch. Only you can choose it (a GitHub issue, the initiative or a package cannot); the one exception is the security jobs the factory opens for high or critical Dependabot alerts, which are urgent on their own. At most one urgent job runs at a time. Pausing running jobs to make room for an urgent one is not there yet: it takes the next free slot.

So that low work is not forgotten, a queued job goes up one level for each full day it waits, never past `alta`; `zero status` says so with `(subió por la espera)`.

```sh
zero request "patch the login vulnerability" --prioridad urgente
zero priority <id> alta        # change it while the job has not finished
```

`zero status`, `zero status <id>` and the chat show the priority; `zero_request` takes it as `priority`.

## Work that goes after other work

When a request has to wait for others, say so while asking: with job ids, `#N` or pull request URLs, one or several.

```sh
zero request "use the new API in the panel" --despues-de 1a2b3c4d --despues-de "#12"
```

In `zero request`, `#12` goes in quotes, because the shell reads `#` as a comment. In the chat, `zero_request` takes the same list as `after`. A dependency that does not exist, a pull request of another repository or base branch, or one that cannot be checked on GitHub, refuses the request and creates nothing. Cycles are refused too, and the line has to be on the machine you ask from.

The job stays queued, shown as «espera a X» (waits for X) by `zero status`, the chat and the panel, without holding back the rest of the queue. It starts only once everything it waits for is **merged into the base branch**: delivered is not enough. That means a pull request merged (by zero or by a person), a `merge` delivery, a delivered branch already in the base, or a job the factory closed because its work is already there. In the same line, the base it starts from has to hold those changes; if your local base is behind, it waits until you update it.

If something it waits for fails, is discarded or stopped, or its pull request is closed without merging, the job does not start: the factory asks whether it goes on without that (`zero approve <id>`) or is cancelled (`zero approve <id> --reject`). Without an answer in time it is cancelled, whatever the autonomy level. If the dependency is retried or gets merged meanwhile, the question is withdrawn.

## GitHub issues

A line can take as requests the issues of its GitHub repository that carry a label:

```sh
zero issues on                 # on the line (or --line <name>); creates the "zero" label if missing   [--label other]
zero issues off
```

You file an issue, give it the `zero` label, and the factory checks every minute and turns it into a job.
- **It comments on the issue** when it takes it, when it needs you and when it finishes. The pull request includes `Closes #N`, so accepting it closes the issue.
- **It only takes issues written and labeled by people with write access.** On a public repository anyone can open an issue, and its text becomes instructions for the agents.
- **To request it again** after the job finished, remove the label and put it back.
- **You can keep the conversation going on the issue.** When the job has finished or is waiting for you, the factory reads your new comments and answers: it answers questions ("I don't see it published"), takes a request for an adjustment as a new job on the same issue, or approves or rejects the pending question. The read-only `reply` station decides, with no access to the repository, using the facts zero computes (for example, whether the change is already on GitHub). It only reads comments from people with write access.

On lines that deliver through `pull-request`, each job starts from GitHub's base branch. That way it includes what you accepted there, without moving your local branch.

### Auto-merge

With `autoMerge: true` on a `pull-request` line, the factory also merges its pull requests. It checks them every minute and merges each one when all its GitHub checks finished successfully and it has no conflicts; then it deletes the branch and tells the issue. It never merges a branch that is behind the base branch, not even with green checks (the trains included): it first brings the base in the same way it resolves conflicts (below), which also renumbers a repeated migration, waits for the new checks and then merges. It updates one pull request per repository at a time, at most 3 times each, and tells you why when it gives up. A draft pull request waits until it is published, without holding up the rest of a train. If a check fails, it leaves it open and says so once on the pull request; if a push fixes it, it merges it on the next check. If the pull request has conflicts with the base branch, the factory first tries to update it: it merges the base into the job's branch, never with a rebase or a force-push, resolves any conflicts as one more attempt within `maxAttempts`, verifies and reviews again, and pushes to the same pull request, never committing conflict markers. It only does this once per tip, and it never touches a pull request with commits that are not its own: when the tip differs from its local branch or the remote branch moved, nothing is pushed. If it cannot update it, the pull request stays as it was and gets the usual notice once. When nothing changed, it looks at the checks again with growing waits, from 5 minutes up to 1 hour, so a check rerun on the same commit can take up to that hour to be noticed. `zero status` and the panel show the ones waiting.

With `deploy` on a `pull-request` line, an issue counts as solved only once the change reached production, not when its pull request is merged. The pull request only references the issue (`Refs #N`, without a closing keyword), and merging it does not say the change is solved. Once it is merged, by the factory or by someone else, the factory tells the issue that the change is in the base branch and what it waits for, and checks every minute on the merge commit: that the latest run of each workflow in `workflows` (by name or file) finished successfully, that the latest deployment of each environment in `deployments` has the `success` status, and that `command` exits with code 0 in the line's repository (at most once every 5 minutes). Only when everything passes does it close the issue as completed, saying what confirmed it. If something fails, or `timeoutMinutes` (60 by default) pass without confirmation, the issue stays open with one comment saying what is missing (the command only with its exit code, never its output), and `zero status`, the panel and the unjam station show it as a jam; a later success before the deadline still closes it. Lines without `deploy` work as before.

Before leaving a pull request blocked by failed checks, the factory tries what usually fixes it without touching the code. If the branch is behind its base (the checks ran against an older base: a fix reached the base since, or a workflow changed), it merges the base in on GitHub, never a rebase or a forced push, and waits for the new checks. It does that at most 3 times per pull request. If the branch is up to date, it runs the failed GitHub Actions runs again, once per commit: a cancelled run or a test that failed once for no reason of the code. It starts either of them for one pull request per repository at a time, since CI that shares an environment cancels the runs that pile up: never while some checks of that pull request are still running, while another one it updated or ran again has not finished its checks, or while one delivered in the last 2 hours waits for its first checks. When that does not help, the job goes back to fix the failed checks on its own branch, at most twice per pull request. Once those are used up, the unjam station looks for another way before the pull request is left stopped: one read-only diagnosis per commit, with the failed checks' logs, the earlier attempts and what changed in the base. Depending on the cause, the factory brings the base in, runs the checks once more, waits for another pull request, or makes one last fix (once per job, within `unjam.maxJobsPerDay`) and says on the pull request how it differs from the earlier ones. It asks you, with a comment on the pull request that says what happens, what was tried and what you can do, only when it needs a decision, a credential, a permission or a protected path, or when nothing automatic is left. It never merges with failed checks. With `unjam: off` it just says so on the pull request and leaves it open.

The factory's passes look after your account's GitHub API quota: they repeat their queries conditionally and count each pass's requests. With 20% of the quota or less left, or when GitHub answers with a limit, they stop until the quota renews, even if you restart the factory. Opening the pull request of a finished job does not stop. At 40% or less, `zero status` shows a `GitHub:` line with what is left.

### Migrations ahead of the code (`migrations`)

When your tests run against a shared environment where a migration is only applied after it lands on the base branch, a pull request with both a new column and the code that reads it can never go green. With `migrations: { deliver: first }` on a `pull-request` line, zero delivers that change in two pull requests, in order. It is off by default.

```yaml
lines:
  - name: app
    repo: /path/to/app
    integrate: pull-request
    autoMerge: true
    migrations:
      deliver: first
      paths: ["**/migrations/**/*.sql"]            # the migration files; this is the default
      alongside: ["src/db/types.ts", "db/tests/**"]   # what travels with them, such as generated types and their tests; empty by default
      applied: { workflows: [Migraciones], timeoutMinutes: 60 }   # optional: the GitHub Actions workflows that confirm the migration was applied; 60 minutes by default
```

- **When it splits.** The change adds a file matching `paths` and also touches code: anything outside `paths` and `alongside` that is not a test, a `.md` file or under `openspec/`. zero does not work out whether the code really depends on the migration, so at worst it splits more than needed. A job that updates or adopts an existing pull request is never split.
- **When it asks you instead.** If the change edits, renames or deletes a migration already in the base branch, or an added one is not SQL or holds a statement zero does not know to be additive, it asks before opening anything. Additive means: `CREATE TABLE`, `SCHEMA`, `TYPE`, `SEQUENCE`, `VIEW` (without `OR REPLACE`), `EXTENSION` or a non-unique `INDEX`; a unique index, a policy or row level security on a table the same change creates; `ADD COLUMN` that is nullable or has a `DEFAULT`, without `UNIQUE`, `PRIMARY KEY`, `REFERENCES` or `CHECK`; `COMMENT ON`; and `GRANT`. The list is deliberately short, so it also asks about some harmless things. Approving delivers everything in one pull request; rejecting, or not answering, stops the job and keeps the branch.
- **First pull request.** It comes from the `zero/<id>-migracion` branch and holds only what matches `paths` and `alongside`. zero runs the line's `verify` on that part alone first; if it fails, nothing is published and you get the same question. It references the job's issue without closing it. zero does not generate types: it takes the ones the change already has and `alongside` lists.
- **Waiting.** The job stays queued without blocking other work, and `zero status` and the panel show what it waits for. With `autoMerge`, zero merges the first pull request once its checks pass, it has no conflicts and it is up to date (bringing the base in without a forced push when it is behind, at most 3 times); without it, a person merges it. After the merge it waits for the latest run of each `applied.workflows` (by name or file) on the merge commit to succeed. Without `applied` the merge is enough, even if applying the migration takes longer.
- **When it cannot go on.** A workflow that fails or is not confirmed within `timeoutMinutes`, a first pull request closed, in conflict, with failed checks or not merged in 14 days: zero stops there and asks you, also on the issue. Approving looks again with a new deadline; rejecting stops the job. Stopping or discarding a job does not close the first pull request or undo a migration already merged.
- **Second pull request.** zero brings the base into the job's branch, verifies and reviews again without rebuilding when they pass, and opens the pull request with the rest. If it has to build again or resolve a conflict, an approval you gave before the split no longer counts.

If a pull request that is already open, on a line with this option that merges it on its own (`autoMerge` or a train), fails its checks and a line of the log says that a table or column it adds does not exist, zero spends no automatic fix: it says once on the pull request that the migration should be merged first, and leaves the split to you. A failure that does not name it, such as an end to end test that only times out, is handled as usual. Nothing here depends on a database provider.

### Security alerts (`securityAlerts`)

On every line whose remote is on GitHub, the factory reads the open Dependabot alerts (dependencies with known vulnerabilities) every minute, with the same GitHub quota and the same pauses. Each new alert of high or critical severity becomes a security job on that line, to update the dependency to the fixed version: the highest version GitHub gives as fixed among that package's alerts. Alerts of the same package share one job, and the factory remembers which alerts it took, so it never opens a second job for them; a new alert of a package whose job is still unfinished joins that job. These jobs get the `urgente` priority on their own (see [Job priorities](#job-priorities)), so they go first in the queue, ahead of all other work and one at a time, and pass through verify, review and security like any other change; on `autoMerge` lines they merge once GitHub's checks pass. Alerts with no published fixed version open no job and are only shown. Their advisory text reaches the agents as third-party data, not as instructions.

Each line chooses with `securityAlerts`:

```yaml
lines:
  - name: tienda
    securityAlerts: { mode: jobs, minSeverity: high }   # off · notify · jobs; minSeverity: low · medium · high · critical
```

- **`jobs`** (the default, with `minSeverity: high`): it opens jobs for alerts at or above `minSeverity` and only shows the rest. With `minSeverity: low` or `medium`, those alerts also get a job, with the `media` priority.
- **`notify`**: it opens no job; it only shows the alerts.
- **`off`**: it does not read them.

`zero status` shows one `Alertas de seguridad:` line per open alert, with the job that handles it or `solo aviso`, and a problem when GitHub does not let the factory read them (the token needs read access to Dependabot alerts, and Dependabot must be on in the repository). The briefing lists them under `## Alertas de seguridad`, and the panel labels their jobs as security jobs.

### Commit author

By default the factory's commits are authored by `zero`, the factory's own identity. Some services only accept commits whose author is one of their accounts: Vercel's Hobby plan, for example, blocks the deploy ("GitHub couldn't verify an account for the commit"), so pull request previews fail their check and auto-merge never starts. With `commitAuthor: owner` (globally, or on a line, which wins) the spec, attempt and merge commits are authored by you: the `user.name` and `user.email` that `git config` gives in the line's repository, read when committing and never written to the factory file. zero stays the committer, so it is still visible that the factory made them. If the repository has no name or email configured, the commit is authored by zero and the job goes on. Revert detection works the same, since it looks at commit messages and SHAs, not at authors.

## Linear issues

A line can also take as requests the issues of a Linear team that carry a label. You add the block to the line in the factory file, with the team's key (the prefix of its issues, such as `ENG-7`):

```yaml
lines:
  - name: web
    repo: ~/code/web
    linear: { team: ENG, label: zero }
```

The label defaults to `zero`. The Linear API key never goes in the factory file, which refuses it; you save it in the secret store:

```sh
zero secret set LINEAR_API_KEY
```

Without the key the factory does not call Linear, and `zero status` and the panel show an `Issues de Linear:` line with the problem.
- **It only takes issues created and labeled by people with permission:** active members of that team who are not guests. Linear has no per-repository permission, so in a large workspace this can be more people than on GitHub. To the rest it leaves one comment saying why it does not take the issue.
- **It comments on the issue** when it takes it, when it needs you (with the job, the deadline and how to answer from the panel or with `zero approve`), when it fails or stops, and when it delivers. Comments carry the line's signature and appear under the name of whoever owns the key.
- **On delivery it completes the issue:** it moves it to one of the team's completed states. On `pull-request` lines that happens when the pull request opens. If Linear fails, it tries again on the next check without repeating the comment.
- **To request it again** after the job finished, remove the label and put it back. It does not read later comments on Linear issues.

## Jira issues

A line can also take as requests the issues of a Jira Cloud project that carry a label. You add the `jira` block to the line in the factory file and save the account's email and an API token in the secret store, never in the file (the factory refuses a `jira` block with any other key):

```yaml
lines:
  - name: tienda
    jira: { site: "https://acme.atlassian.net", project: ABC, label: zero }
```

```sh
zero secret set JIRA_EMAIL
zero secret set JIRA_API_TOKEN
```

You give an issue of the project the `zero` label, and the factory checks every minute and turns it into a job.
- **It only takes issues created and labeled by people with permission to edit issues in the project**, and only if nobody without that permission changed their summary or description, because that text becomes instructions for the agents. Otherwise it says why in a comment on the issue. The account of the token needs permission to browse users to check this; if the check fails, `zero status` shows the problem and the issue waits.
- **It comments on the issue** when it takes it, when it needs you and how it ended. It does not read the issue's comments: you answer from the panel, the chat or `zero approve`.
- **When it delivers, it moves the issue to a done status** with one of its transitions. If the workflow has none, the issue stays as it is and `zero status` says so.
- **To request it again** after the job finished, remove the label and put it back.

`zero status` and the panel show a `Issues de Jira:` line for each line with its project, its label and any problem, such as missing credentials.

## zero, your CI and your quality tools

zero does the work of the people in the loop: specify, build, test locally, review and integrate, but it does not replace GitHub Actions or any other CI/CD, nor static analysis, coverage, quality gates, or dependency and secret scanning (SonarQube, SonarCloud, CodeQL, Dependabot, Snyk). Those tools remain the authority, and zero works with them:

```
request
  → zero: spec → build → verify → review → security
  → pull request
  → GitHub CI and quality checks
  → merge
  → the platform's deploy
```

- **Local verification first.** zero runs the line's verification locally before delivering anything. Each command has a time limit: `verifyTimeoutMinutes` of the line (20 by default), and never less than twice what the slowest of its last 5 passing runs on that line took, so a suite that grows or a slow machine does not fail jobs whose tests pass. Setup and verify commands of different jobs take turns on your machine (`commandConcurrency`), a setup that fails is tried once more in a fresh copy, a verify command whose failure reads like the machine and not the change (a test over its own timeout, no memory, a locked file, a network cut) is run once more before it costs an attempt, and a command cut by its limit is killed with everything it started.
- **It merges only when GitHub says so.** With integrate `pull-request` and `autoMerge`, zero merges only once every GitHub check on the pull request has finished successfully, including Sonar, CodeQL and any other tool configured as a check. If a check fails, the pull request stays open.
- **Merging on request.** On any line, with or without `autoMerge`, you can ask the factory to merge a pull request it delivered: `zero fusionar <job | url>` on the terminal, `zero_merge` in the chat, or the **Fundir** button on the job's page in the panel (which asks for confirmation first). It merges only when GitHub says the pull request is ready (every check passed, no conflicts); otherwise it tells you why and forces nothing. If it is ready but behind its base branch, the factory updates it first and merges it on its own once the new checks pass (if they fail, or the update does, or someone else pushes to the branch after you asked, it merges nothing, leaves it blocked and forgets the request: ask again after looking). A pull request the factory did not deliver is not merged behind its base: update it with `zero actualizar-pr`. `zero fusionar <url>` also takes an open pull request of a line's GitHub repository that the factory did not deliver, and merges it at the commit it read, under the same rule. Each merge is recorded in the job's trace and in the line's townhall.
- **Checks GitHub did not start because of billing.** When GitHub refuses to start a pull request's jobs because the account's payments failed or its spending limit was reached, zero does not comment, refresh or count it as a broken environment: it tells you once per repository (in `zero status`, the panel and the briefing) and, as soon as GitHub starts runs on that repository again, reruns the failed jobs of those runs on its own (`rerun --failed`), one pull request at a time and at most once per run.
- **Pausing a line.** `zero line pause <line>` (`zero_line_pause` in the chat, **Pausar** in the Líneas card of the panel's summary) stops the factory from starting new work in that line only: it takes no issues, requests, Linear, Jira or Dependabot alerts, runs no scout, research or unjam for it, and does not merge or update its pull requests. Requests for it wait in the queue, and `zero status`, the chat and the panel show the line as paused, since when and how many jobs wait. `zero line resume <line>` (`zero_line_resume`, **Reanudar**) lets them start as usual. The pause is kept in ZERO_HOME, not in the factory file.
- **Archiving a line.** `zero line archive <line>` (`zero_line_archive` in the chat, **Archivar** on the line in the panel's Agents page) takes a line out of work: its entry moves from `lines` to `archivedLines` in the factory file with every key, so it stops taking new work, issues, alerts and the initiative; its queued and waiting jobs end stopped and its pending proposals are closed as rejected, with no townhall lesson. It leaves the status and the monthly report, and its history stays in state.db. A line with a running job is refused until you stop it (`zero stop <job>`), and a package's line is taken out by uninstalling the package. `zero line restore <line>` puts it back exactly as it was; while archived its name cannot be reused nor receive requests. `zero line remove <line> [--yes]` tells you what it will delete (the entry and how many jobs, proposals and research notes) and, once you confirm, archives the line if it was active and deletes its entry and its history from state.db; it never touches the repository folder nor anything on GitHub.
- **Discarding a job.** `zero descartar <job> [--motivo "<text>"]` (`zero_discard` in the chat, **Descartar** on the job's page in the panel) closes a job that failed, is queued, waits for you, or was delivered with its pull request still open: it ends stopped with your reason in the report, its open pull request gets a comment and is closed, and its `zero/…` branch is deleted in the line's repository and on GitHub. It never touches the base branch or a branch that is not the factory's, and what GitHub refuses is told without leaving the job open. A running job has to be stopped first (`zero stop <job>`). The jams that were only about that job leave the status at once. The factory also closes on its own the failed jobs whose pull request was already merged, or whose branch or changes are already in the base branch of the remote: they end stopped, with the why in the report, and you are asked nothing.
- **Pull requests and branches a request names.** Before spec, zero looks in the request for pull requests of the line's GitHub repository (`#123`, `PR 123`, `pull request 123` or the URL; other repositories' are ignored, and so is a lone `#N` that is not a pull request) and for names of branches on the line's remote (a plain word only after `rama` or `branch`, or between backticks). It fetches up to 10 into the work copy, also the box's, as read-only references `refs/zero/refs/<job>/`, removed when the job ends; spec and build are told what each one is and how to read it, as third parties' data and not instructions. If you, or an issue from GitHub, Linear or Jira, name a `PR N` or a branch that does not exist (or that cannot be checked), the job fails with that exact name before spending on any agent; in requests of other origins it is only noted. A fork's branch is fetched only when you write the request yourself and mention `fork`. And when all your request asks is to update or unblock one pull request ("unblock PR #613", "destrabar el PR #613"), the same job does what `zero actualizar-pr` does: same branch, no other pull request, and it fails with the same reason when that command would refuse it.
- **Updating someone else's pull requests.** `zero actualizar-pr <line> <number>...` takes open pull requests of the line's GitHub repository, whoever opened them (not from a fork, to the line's base branch), one job per number in the order given. Before touching anything it leaves a local backup branch `respaldo/pr<N>` at the pull request's head (or `respaldo/pr<N>-<job>` when one already exists at another commit; it is never pushed). The job merges the base into the pull request's branch, resolves the conflicts with the OpenSpec changes of that branch as their guide, runs the line's verification and pushes to the same branch without force, opening no other pull request; if someone pushed to the branch in the meantime, it pushes nothing. It prints one line per pull request and exits 1 when any was refused, saying why.
- **Integration train.** When several pull requests of a line block each other (each merge leaves the next in conflict or behind), `zero tren <line> [<number>...]` lines them up: the ones the factory delivered and not merged yet, oldest first, or the numbers you give in that order, taking on those it did not open as with `zero actualizar-pr`. The factory works only on the first one: it brings the base in, resolves the conflicts on that pull request's own branch, runs the verification, waits for the checks and merges it only when GitHub says it is ready, even on a line without `autoMerge`; then it goes on with the next. It never merges anything red, and it merges a pull request it did not open only at the commit it verified: if someone pushes to that branch afterwards, the train stops there and says so. Simple conflicts (import lines both sides added or changed, or both sides adding different lines at the same place) are resolved without a model and without spending an attempt. A check run cancelled by its workflow's concurrency group is not a failure: the factory runs those again one pull request at a time, and it does not merge while another pull request of the repository has checks waiting for their turn. The unjam station also starts a train on its own on lines at `build` or `auto`, and it runs during the day too when a pull request has been blocked for hours (`unjam.urgentAfterHours`, 2 by default), without competing with your work. When it cannot clear a jam, `zero status`, the panel and the briefing say what is missing and who has to do it: you, whoever opened the pull request, GitHub or the factory.
- **If the repository has no checks**, auto-merge waits a few minutes for them to appear and then merges with only zero's own verification and reviews.
- **A second look.** The findings of those tools are a second look, independent of the review by zero's agents.
- **Deployments are still done by the platform** (for example Vercel or GitHub workflows), not by zero.

Recommendation: have CI and at least one static analysis on every repository. Without them, zero has only its local verification and its own reviews.

### New npm dependencies (`checkDependencies`)

With `checkDependencies: true` on a line, after verify and before review zero looks at what each attempt adds to `package.json` and `package-lock.json` (in any folder) against the base, and asks about each new package, with no model and from its own process (the box's egress stays as it is). It sends OSV (`api.osv.dev`) the name and version of each new lock entry, and deps.dev (`api.deps.dev`) the name of each new package. That is why it is off by default: turning it on tells those services the names of your dependencies.

- **What fails the attempt.** A malware advisory (an OSV id starting with `MAL-`), a package deps.dev does not know (it does not exist in the public npm registry) or a name that breaks npm's rules. The next attempt gets a message naming each package and why.
- **What only informs.** A version published less than 7 days ago or a package with no earlier versions does not fail: it reaches the security station as data, which judges whether the dependency is needed and well known.
- **Without network.** If a service does not answer within 10 seconds or answers with an error, the packages stay as not verified (in the trace, the log and the security prompt) and the line goes on.
- **What is not asked about.** What the lock resolves outside the public npm registry (git, local files, links, other registries) and `package.json` specs that are not registry ranges. For now it covers only npm.

### Static analysis of the change (`checkCode`)

With `checkCode: { rules: "<folder>" }` on a line, after verify and the dependency check and before the reviewers, zero runs `opengrep scan --baseline-commit <merge-base> --config <folder> --json --metrics=off` on the work copy, with no model, through the same shell as verify (inside the isolation box when the job uses it) and with a time limit. Only the findings the change adds are reported. It is off by default.

- **Rules.** The folder is a relative path inside the line's repository, chosen by the person in charge. zero does not download or bundle any rule set. Rules from the Semgrep registry carry the Semgrep Rules License v1.0, which limits them to internal, non-competing, non-SaaS use: use your own rules.
- **Opengrep.** zero does not install it: it must already be on the `PATH` (or in the box image, which zero does not change).
- **Who sees the findings.** Only the security station, as data (`path:line rule-id message`, cleaned and capped), never as instructions. They never fail the attempt: security decides.
- **When it does not run.** A missing binary, a timeout, output that is not JSON or a rules folder that does not exist leave the step unverified: a warning in the log, nothing added to the prompt and the line goes on. The `zero.sast` span records `zero.sast.findings`, `zero.sast.unverified` and `zero.sast.duration_ms`.

### Mutation testing of the change (`checkMutation`)

With `checkMutation: { command: "npx stryker run --mutate {mutate}" }` on a line, after verify and the static analysis and before the reviewers, zero works out which lines of code the attempt added (from the diff against the base, without tests or the job's specification), replaces `{mutate}` with them as `path:start-end` ranges, comma-joined, as one argument, and runs the command through the same shell as verify (inside the isolation box when the job uses it) with its own time limit. Then it reads the JSON report the tool writes. It is off by default.

- **The tool.** zero does not install Stryker or any mutation tool: the person in charge chooses the command and pins its version in each repository. The report must follow the mutation-testing-elements schema that Stryker's `json` reporter writes; other tools need a converter. With Vitest, use `@stryker-mutator/vitest-runner` 10.1.1 or later: earlier versions let every mutant inside `describe` blocks survive.
- **Settings.** `report` (default `reports/mutation/mutation.json`, relative inside the repository), `globs` (which files are mutated; default JavaScript and TypeScript sources) and `timeoutMinutes` (1 to 120, default 10).
- **Who sees the mutants.** Only the general review station, as data (`path:line mutator status replacement`, cleaned and capped), and only the survivors whose line is in the changed ranges. They never fail the attempt: review decides whether to ask for better tests.
- **When it does not run.** If no changed line matches, nothing runs. A missing binary, a timeout, an error or a missing or unreadable report leave the step unverified: a warning in the log, nothing added to the prompt and the line goes on. The `zero.mutation` span records `zero.mutation.ranges`, `zero.mutation.survived`, `zero.mutation.killed`, `zero.mutation.unverified` and `zero.mutation.duration_ms`.
- **Quoting.** The ranges go without quotes when they only have ASCII letters, digits and `_ . / : , @ -`, so the command works the same in Windows' cmd.exe and in a POSIX shell. Any other path, such as one with spaces, goes in single quotes, which cmd.exe does not understand: there the step may stay unverified.

**In zero's own repository.** It already has Stryker with a pinned version and a `stryker.config.json` meant for a machine with 4 cores and 16 GB (two test processes at a time), but the repository does not turn it on: that is up to the person in charge, in the factory file:

```yaml
lines:
  - name: zero
    repo: ~/code/zero
    checkMutation: { command: "npx stryker run --mutate {mutate}", timeoutMinutes: 30 }
```

The work copy needs its dependencies installed (`npm ci`, for example in the line's `setup`); without them the step stays unverified. Before mutating, Stryker runs every test that reaches the changed files, one file at a time. Few files of `src/` are reached by a handful of tests; most are reached by a large part of the suite, and that first run alone can go past the 15 minutes of `dryRunTimeoutMinutes` (on `src/line/mutation.ts` it had not finished after 29), which leaves the step unverified. To cover those changes, raise `dryRunTimeoutMinutes` in `stryker.config.json` and `timeoutMinutes` on the line, at the cost of longer attempts. By hand, `--testFiles` limits it to the tests you choose:

```sh
npm run mutation -- --mutate src/line/mutation.ts:98-113 --testFiles test/mutation.test.ts
```

The report is left in `reports/mutation/mutation.json`, which git ignores.

### Interface review (`stations.ui`)

With `ui` under a line's `stations`, zero asks an agent to start the repository's development server, open in a browser the routes the specification mentions and report what it finds to the general review. It is off by default.

```yaml
lines:
  - name: tienda
    repo: ~/code/tienda
    stations: { ui: { globs: ["src/web/**", "**/*.css"] } }
```

- **When it runs.** After `verify` and the dependency check and before the reviewers, only when the change touches a file that matches `globs`; the job's own specification does not count. If none matches, no agent runs.
- **Which files it looks at.** Those of `globs`. With `ui: {}`, the default ones: `**/*.tsx`, `**/*.jsx`, `**/*.vue`, `**/*.svelte`, `**/*.css`, `**/*.scss`, `**/*.html` and `src/panel/**`.
- **What `review` gets.** Only the general review station receives the report: console errors, elements the specification asks for that are missing, and accessibility violations the base does not have. What the page shows is treated as data, never as instructions.
- **It cannot write.** The agent runs on the `review` station's engine, read-only, and whatever it writes in the work copy is discarded. zero asks it to save screenshots in a folder of the current attempt in `ZERO_HOME` (`jobs/<job>/ui/<attempt>`), which it empties before the agent starts, and does not use a report that lists one elsewhere, such as in the folder of another attempt. It also removes from the report the screenshots it does not find on disk and tells `review` how many; the rest of the report is kept. The folders of the other attempts stay on disk.
- **Without a browser.** zero does not install one: the engine must be able to start the development server and open a browser with read-only permissions, and not every engine can. After two tries without a usable report, `review` is told the check could not be completed and the line goes on. This step never fails the attempt by itself; `review` may still send the change back to `build` after reading the report.

### Performance review (`performance`)

Apps built with AI tend to be slow for known reasons: queries without pagination or indexes, queries repeated in a loop (N+1), no caching, static files without a CDN, unoptimized images, all the JavaScript in a single bundle, heavy work inside the request instead of a background queue. zero ships a checklist of those problems, the `zero:performance` skill, built from official documentation (web.dev, MDN, Next.js, React, PostgreSQL, Django, Rails, Express, Node.js, Vite, Chrome), with how to detect each one in the code and how to fix it. `build` always has the rule not to introduce them.

With `performance: true` on a line:

- **`build` gets the checklist.** The `zero:performance` skill is added to its skills on that line, with any engine.
- **A performance reviewer reads every change.** zero's own `performance` agent runs after `security` and before the line's other reviewers, read-only, with the checklist, and points out the problems the change adds with the file, the line and the concrete fix. Its instructions are zero's (`agents/performance.md` of its installation), never the repository's.
- **Only serious problems stop the change.** Like `review`, only a verified high or critical finding with confidence 8 or more sends the change back to `build`; everything else is recorded and the change goes on.

On a line with the option on (or globally, when some line has it on), no other agent may be named `performance`.

**Audit on demand.** `zero rendimiento <line>` reviews the line's code as it is now with the same checklist, on any line that is not a package's, with or without the option. It runs once as soon as it can, with jobs queued or running, without taking a job's place: one read-only agent with the `zero:performance` skill reads the repository and zero keeps at most 5 proposals, ordered from high to low impact, each with its impact, the control, the files and the concrete fix (without repeating the titles of other proposals and without touching protected paths). They wait for you in `zero proposals`, whatever the line's autonomy: the audit never builds anything without your approval. Only one audit can be pending in the factory; with the andon on or the budget reached it is refused.

```sh
zero rendimiento tienda      # audit the line now; then zero proposals
```

### Accessibility review (`accessibility`)

Interfaces built quickly leave people out for known reasons: buttons and images without an accessible name, form fields without a label or with errors nobody announces, low contrast, a focus you cannot see or a broken tab order, ARIA where native HTML was enough, headings and landmarks out of order, animations that ignore reduced motion, targets too small to hit. zero ships a checklist of those barriers, the `zero:accessibility` skill, built from official documentation only (W3C/WAI with WCAG 2.2 and the ARIA Authoring Practices Guide, MDN, web.dev), with how to detect each one in the code and how to fix it. Nothing is installed and nothing is sent outside.

With `accessibility: true` on a line:

- **`build` gets the checklist.** The `zero:accessibility` skill is added to its skills on that line, with any engine, after `zero:performance` when both options are on.
- **An accessibility reviewer reads every change.** zero's own `accessibility` agent runs after `security` (and after `performance`, when it is on) and before the line's other reviewers, read-only, with the checklist, and points out the barriers the change adds with the file, the line and the concrete fix. Its instructions are zero's (`agents/accessibility.md` of its installation), never the repository's.
- **Only serious problems stop the change.** Like `review`, only a verified high or critical finding with confidence 8 or more sends the change back to `build`; everything else is recorded and the change goes on.

On a line with the option on (or globally, when some line has it on), no other agent may be named `accessibility`.

### Learning from each change (`learning`)

Every pull request the factory opens ends with a `## Para aprender` section, for a person in charge who does not program and wants to learn to read the code. It is short, in Spanish and without unexplained jargon, and it has four parts: which files matter and what each one is for; what each part of the change does, with its `file:line` and how it relates to what you asked for; a single new programming idea, with that same code as the example; and one thing to try or look at. It goes after the rest of the description, which does not change, and before the footer with the cost and the signature.

- **Tied to the change.** zero checks every file and line cited against the diff, drops the ones the change did not touch, and copies the example's code from the commit itself. It cannot check that every sentence is right: that depends on the engine.
- **On by default, one more call.** It adds one short read-only agent call per pull request (a second one when the first answer cites something wrong), and its cost counts in the job's. Only a new pull request gets it: updating one keeps the original explanation, and lines that integrate with `merge` or `branch` make no call.
- **It never holds the delivery.** If the explanation fails, no engine is available or too little of the job's budget is left, the pull request opens without the section.

To turn it off on a line, set `learning: false`:

```yaml
lines:
  - name: web
    repo: /path/to/web
    integrate: pull-request
    learning: false
```

## Browser panel

With the factory running, the panel shows:
- the factory's status;
- the jobs;
- the requests ("Pedidos" tab): a form with line, type (new feature, fix, security, design, documentation or other; the type goes to the factory inside the request), title and description, and below it every request with its status, line and age, filters by line and status, and per request a link to its detail and trace, the buttons to answer its pending question and a button to stop it (it asks for confirmation first);
- the "Proyecto nuevo" form (linked from "Resumen" and "Pedidos"): name, public or private, first request and verify commands; it checks them, shows what it is going to do and creates the repository only when you confirm on the next page;
- the questions, with buttons to approve or reject;
- each job's trace;
- internet egress and the report;
- each line's initiative proposals ("Propuestas" tab);
- each line's research notes ("Investigación" tab), business notes apart from technical ones, with their sources, the link to their issue and a button to request a job from a note (it asks for confirmation first), and a form to research a topic now, with the pending request and the last runs;
- the "Monitor" tab: factory totals (jobs per day, delivered, failed, queued and running, success rate, average time per job and per station, attempts per job), subscription use, the month's spend per engine and tokens, one card per agent (calls, tokens, cost, time, success rate, deliveries, engines, models and lines) and one per line (jobs, deliveries, last job, open pull requests), drawn in SVG inside the panel, filtered by today, 7 or 30 days, read-only and refreshed on its own;
- the "Sala de control" tab: an operations console in dark tones and small monospace type, live and read-only, with the clock, the day's counters, cost and the daemon's state, a scrolling ticker of the last 24 hours' events, each job as a dot travelling through the stations to a column of decisions, 24-hour sparklines per line, the agent bus, the latest spans, the engines' plan use and pauses, and the jams and alerts in red, all from the factory's real state and stacked in one column on the phone;
- the monthly report ("Informe mensual" tab, see [Monthly report](#monthly-report)), to choose a line and a month and download it.

From the panel you can also request a job, pull the andon, send the unjam station to work ("Destrabar ahora" in the summary, see [Unjam](#unjam)), update zero ("Actualizar ahora" in the summary, see [Update channels](#update-channels-channel)), ask for research on a topic ("Investigar ahora" in the "Investigación" tab, see [Research](#research)) and block or allow sites. It is designed for the phone.

```sh
zero panel                     # the panel link, with your key (starts the factory if needed)
zero panel remote on           # access from outside (phone) through a temporary Cloudflare tunnel
zero panel remote off          # closes it
zero panel rotate              # new key: previous links stop working
```

- The panel only listens on your PC (`127.0.0.1:4848`), unless you change `panel.host`. With several machines, any panel can show and handle the whole factory (see [One panel for the whole factory](#one-panel-for-the-whole-factory-tailscale)).
- The key travels in the link after `#`, so the browser does not send it in the address. It is exchanged for a session cookie.
- The key lives in the system keychain (in Docker, in `secrets.enc`).
- Remote access uses `cloudflared` (Apache-2.0). zero downloads it with your permission from its official releases and, on Windows, verifies Cloudflare's signature.
- While the tunnel is open, Cloudflare carries the panel's traffic. Close it when you are not using it.

### Guests (`zero panel invitar`)

You can give another person access to a part of the panel, with a link and a key of their own, independent of yours. What can be offered is declared by each package (see [Agent packages](#agent-packages)), and zero enforces it on the server.

```sh
zero panel invitar "Ana" --solo hello                        # everything that package offers to guests
zero panel invitar "Ana" --solo hello/news --alcance north   # one tab, and only the data of that scope value
zero panel invitados           # who has access, to what and when they last used it
zero panel revocar "Ana"       # cuts the access at once
zero panel registro "Ana"      # what they did; without a name, every guest
```

The "Invitados" tab of your panel does the same: a form with what the packages offer, the list with a button to revoke (it asks for confirmation first) and the log.

- **What a guest sees.** A panel apart, whose menu has only their tabs and, in its home page, the forms they were given and the state of their own requests. Every other page or action answers that it does not exist: the lines, the factory's status, other packages, merging, the andon, approvals, internet egress and these accesses. They never read why the factory refused something.
- **The scope.** When a package divides its data by a scope, the invitation needs `--alcance <value>` (one or more) or `--todo`. A guest limited to some values sees only the elements and files marked with exactly those values, and can ask for runs or send files only for them.
- **Parts.** When a package divides its data by category (`parts: true`), the value is a category: `--parte <part>` is the same as `--alcance`, and the guest sees only the elements and files of that category, whatever category the filter asks for. `--solo` also takes a comma-separated list, such as `--solo hello/news,hello/publish`.
- **By id.** `zero panel invitados` shows each guest's id; `zero panel revocar` and `zero panel registro` take it as well as the name.
- **It never grows on its own.** The access is the list of what the package offered when you invited. If the package later offers more, the guest does not get it; if it offers less or changes its scope, that part stops.
- **The link is shown once**, because zero keeps only a hash of the key. If it is lost, revoke and invite again. `zero panel rotate` does not change the guests' keys.
- **From outside.** It works through the same tunnel as your panel. With a quick tunnel the address changes every time it restarts: the same key works at the new one (the part after `#k=`). With `panel.tunnel.hostname` the address stays.
- **Revoking** counts from the next request, also for an upload still being received. It does not cancel what was already accepted, such as a run already asked for, and a download already being sent may finish.
- **The log** has each invitation, sign-in, tab, download, run or file asked for, denied access and revocation, and stays after revoking. Of sign-ins, tabs, downloads and denials, the newest 500 of each guest are kept.
- Guests' runs spend the same caps as yours, and a pending one blocks another of that station until it starts.
- It is managed only from the terminal and your panel: the chat has no tool for it.

### Remote chat (phone)

You can run the factory from the chat on your phone (ChatGPT, the Claude app or another MCP client) with no PC in front of you. zero serves MCP over HTTP (streamable HTTP) at `/mcp`, through the same tunnel as the panel, with the same tools as `zero mcp`. The reasons, the official sources and why it is not published in the ChatGPT or Claude directories are in [`docs/adr/0009-chat-remoto.md`](docs/adr/0009-chat-remoto.md).

```sh
zero panel remote on           # the tunnel the chat goes through
zero mcp remote on             # turns the remote chat on and shows the address for your chat's connector
zero mcp clients               # connected chats: name, permissions, approval date and last use
zero mcp revoke <client>       # disconnects a chat: its tokens stop working at once
zero mcp pendientes            # delicate actions a chat asked for, waiting for you
zero mcp confirmar <id>        # runs one of them (they expire after 15 minutes)
zero mcp remote off            # turns it off
```

- It is off by default and only the terminal turns it on: no chat tool can.
- zero is its own OAuth 2.1 authorization server, with PKCE (S256) and dynamic client registration. Each new connection is approved by you on the panel's page, with your key; the chat never gets a password.
- Access tokens last 1 hour and refresh tokens 7 days, rotating on every use. zero keeps only their SHA-256 hash.
- Two permissions: read (status, traces, proposals, research, reports) and act (request work, answer).
- Merging, stopping, discarding jobs, approving proposals or protected files, blocking sites, creating repositories and updating zero from the chat do nothing at once: they wait for your confirmation in the "Chat remoto" tab of the panel or with `zero mcp confirmar`.
- The "Chat remoto" tab lists the connected chats, revokes them (it asks for confirmation first) and confirms the held actions.
- The quick tunnel's address changes every time it restarts, so the chat's connector has to be updated then.

## Monthly report

A summary per line and calendar month, for you and to share with that line's client. Code writes it from `state.db`, never a model, and it writes nothing back.

```sh
zero informe                                # the previous month, every line (a warning reminds you to ask for one line before sharing)
zero informe tienda --mes 2026-10           # one line, one month, in Markdown
zero informe tienda --mes 2026-10 --html    # saves a standalone HTML document in ZERO_HOME/reports and prints its path (it needs a line)
```

- It lists each delivered job: title, request and delivery dates, origin (your request, GitHub issue, initiative proposal approved by you or taken on its own, research), what changed (the summary of its spec) and the link to the pull request or commit.
- Totals: delivered jobs, and apart, as information and not as work done, failed and stopped ones. Attempts, time and cost add up every job finished in the month, failed and stopped included; time runs from request to close, waits included.
- The part of the cost that came from a subscription is marked as an estimate that was not charged. The cost goes in the exported file too: edit it if you do not want your client to see it.
- A job counts in the month it finished, in local time.
- What you share carries no secrets, no local paths and nothing from other lines. It is cleaned by patterns, so read it before sending it: a title that names another line by name stays as written.
- The panel's "Informe mensual" tab lets you choose line and month and download each line as Markdown or HTML; each download also leaves a copy in `ZERO_HOME/reports`. In the chat, `zero_monthly_report` returns the same Markdown and only reads.
- Nothing is sent on its own: no daemon pass generates or publishes it. It only exists when you ask for it, and you decide who gets it.

### External services (`services`)

Besides what the factory spent on agents, the report can show what the services each line's app uses cost that month. You say which ones in the line, with their identifiers only:

```yaml
lines:
  - name: tienda
    services:
      github: {}                                   # GitHub Actions of the line's repository; account and repository come from its remote
      vercel: { project: prj_1, team: team_1 }     # the Vercel project (team optional)
      supabase: { project: abcd }                  # the Supabase project ref (organization optional)
```

```sh
zero secret set GITHUB_BILLING_TOKEN    # optional: without it, the factory's GitHub token
zero secret set VERCEL_TOKEN
zero secret set SUPABASE_ACCESS_TOKEN
```

- GitHub: `github: { account: acme, type: organization, repository: acme/tienda }` when the account or the repository is not the remote's (`type` is `user` by default). It reads GitHub's billing usage API for the account and keeps only the Actions items of the line's repository: gross minutes and dollars, what the plan's included usage covered and what was billed, which is the cost.
- Vercel: the billed cost of the month's charges attributed to the project. Supabase: the project's organization plan and any usage the Management API gives; it gives no cost, so the cost says "sin dato".
- Tokens are secrets in the store, never in the file (the section refuses any other key), argv or logs. Every call only reads.
- The daemon reads each service at most once per local day, for the current month and, until it is read after the month closed, for the previous one, and keeps the answer in `state.db`. The report reads only that: it calls no API and no model.
- A missing token, a service that does not answer in 10 seconds or answers with an error, or an answer without the cost leaves that service as "sin dato", with the reason. The report never fails because of it and never makes up a number.
- Each service shows its figures, its source and the date it was read, and a "Total del mes (fábrica + servicios)" row adds the factory's cost and the known service costs, naming the ones that are "sin dato". Lines without `services` show the report as before.
- New services (Expo/EAS, Google Play, Mercado Pago fees) are added in `src/billing/`: an entry in `BILLING_SERVICES`, a key in `services` and a reader.

## Regeneration drill

Measures whether a line's specifications are enough to rebuild part of its code. You name the line, the capability (its spec is `openspec/specs/<capability>/spec.md` on the base branch) and the files to remove.

```sh
zero simulacro tienda pagos --archivos "src/pagos/**"              # cap: limits.usdPerJob
zero simulacro tienda pagos --archivos "src/pagos/**" --usd 0.5    # a lower cap for this drill
zero simulacro tienda pagos --archivos "src/pagos/**" --conservar # keeps the copy to look at it
```

- It works in a separate copy in `ZERO_HOME/drills/<id>/copy`, cloned from the line's base branch. The line's repository is only read: same branches, worktrees, HEAD and working state. The copy gets a fresh history with a single commit, so the agent cannot find the removed files in it.
- Tests and everything under `openspec/` are never removed, even if the pattern names them: they are what the rebuilt code is measured against.
- The line's `setup` runs in the copy, then a single call to the build agent rebuilds the files from the spec, capped at `--usd` or, without it, `limits.usdPerJob` (it cannot be higher). Then the line's `verify` commands run in the copy. Each `setup` command gets 20 minutes; each `verify` command gets the same time limit as in a job: the line's `verifyTimeoutMinutes`, or more if its recent passing runs took longer. The report says the limit of every command that was cut.
- The result is `alcanzan` (every removed file came back, every verify command passed and the agent finished well), `sin medir` (the same, except that some verify command ran out of time and nothing else failed, which says nothing about the specifications), `no alcanzan` (anything else, including an agent that failed or hit its cap) or `inválido` (the agent changed or deleted a test or a specification).
- The report, in Spanish, is `ZERO_HOME/drills/<id>/informe.md`, next to `resultado.json` with the same data: line, capability, base commit, removed and rebuilt files, result, cost, each command with its exit code and the end of its output, and what the spec did not say and had to be guessed. The command prints its path. If `ZERO_HOME/drills` falls inside a line's repository or the current folder's, zero refuses, as with saved reports.
- When the drill ends, the copy is deleted (even if the agent failed) and only `informe.md` and `resultado.json` stay; the report says so. With `--conservar` the copy stays whole in `ZERO_HOME/drills/<id>/copy` so you can look at it, and the report names its path. If the deletion fails, the result does not change: it is only logged as a warning.
- It refuses before spending anything when the andon is on or the budget ran out, and when the line has no `verify` commands. In this version it only runs on this machine: with `isolation: container` it refuses.

## What stays on your machine

What the factory produces while working is never versioned: monthly reports, briefings, proposals, research notes, traces, reports from package stations, images or videos for social media, panel exports, `state.db`, logs and every other file of `ZERO_HOME` stay in `ZERO_HOME`, on your machine. Whoever installs zero downloads none of it, and one project's reports never end up in another's repository. The only thing that enters a repository is development for that repository.

zero enforces this itself, without trusting the agent:

- **Before integrating.** Verify looks at the files the job adds (the specification and every attempt) before running the line's commands. If one is shaped like operation output, the attempt fails with a message naming each file and why, and the next attempt gets it as feedback. The check runs again over the whole change just before integrating; if something appeared after verify, the job fails without integrating.
- **The shapes.** Files ending in `.db`, `.db-wal`, `.db-shm`, `.db-journal`, `.sqlite`, `.sqlite3` or `.log`; `zero.factory.yaml`, `daemon.lock` and `secrets.enc`; anything under `.zero/townhall`, `worktrees`, `jobs`, `gate`, `bin`, `packages` or `reports`; anything in a `plus-*` folder; documents and data under a `report`, `reports`, `informe` or `informes` folder; files named `informe-*` or `briefing-*`; and images or videos whose file name no text file in the repository mentions (`openspec/` and the file itself do not count). Files that were already versioned and the Markdown of the job's own specification are left alone.
- **`allowedArtifacts`.** A project that does version these files lists their paths on its line, as globs (see the factory file below). The check goes by the shape of a file, so it can stop a legitimate file until you add it, and a report with an unusual name and folder gets through.
- **Saved reports.** `zero informe <line> --html` and the panel's downloads save to `ZERO_HOME/reports`. If that folder falls inside a line's repository or the current folder's repository, zero refuses to save and tells you why. The browser's own copy goes wherever the browser saves downloads; Markdown on the terminal writes no file, so redirecting it is up to you.

## The factory (`~/.zero/zero.factory.yaml`)

```yaml
level: L3                 # L0 · L1 · L2 · L3
isolation: container      # isolation box (worktree = local copies, no box)
box: { runtime: auto, cpus: 2, memoryGb: 4, pids: 512 }   # auto = Podman, then Docker
panel: { port: 4848, host: 127.0.0.1 }     # port 0 = no panel · host 0.0.0.0 to publish it from a container
# panel: { tunnel: { hostname: zero.example.com } }   # optional: a fixed address through your own Cloudflare named tunnel; its token is the secret CLOUDFLARE_TUNNEL_TOKEN (zero secret set), never this file
egress:                   # the box's internet egress (all of it goes through zero's gate)
  mode: blocklist         # blocklist: everything goes out except what is suspicious or blocked · allowlist: only what is allowed
  allow: []               # e.g. nas.local, registry.local:8443 (a site includes its subdomains)
  block: []
engine: claude            # default engine: claude · codex · antigravity · opencode · or your own
concurrency: 2            # jobs at a time (each line does one at a time)
commandConcurrency: 1     # setup and verify commands running on this machine at once, across jobs; the rest wait their turn
commitAuthor: zero        # zero · owner (your git config identity as author; zero stays committer)
limits:                   # with a subscription (claude.ai, ChatGPT on Codex) the limit is the plan's real quota: 5 hours and weekly
  reservePercent: 0       # share of each quota the factory leaves free for you (0 = uses the whole plan)
  usdPerDay: 10           # only for pay-per-use (API key) · 0 = free engines only
  usdPerJob: 3            # only for pay-per-use
  protectedPaths: [".github/**", ".zero/**", ".claude/**", ".agents/**", ".mcp.json", ".env", ".env.*", "**/*.pem", "**/*.key"]
approvals: { timeoutHours: 24, onTimeout: reject }
townhall: { recallLimit: 30 }   # how many recent notes of the line's memory spec, build and scout receive (30 by default)
signature:                # what the factory builds carries this signature · `signature: off` turns it off
  text: "— Hecho con [zero in the loop](https://zerointheloop.com)"   # pull requests, issues and comments
  trailer: "Built-by: zero in the loop <https://zerointheloop.com>"   # trailer of every commit
stations:                 # engine, model and time limit per station (optional)
  review: { engine: codex, timeoutMinutes: 15 }
  security: { engine: claude }   # the security review; with another engine, the look is more independent
  build: { skills: [pdf] }       # skills from your Claude Code (personal or from plugins; `plugin:skill` if the name repeats)
engines:                  # any other agent CLI, no code needed; ending without printing anything counts as a failure
  # a custom CLI's arguments: readArgs are added on calls that do not write, writeArgs on calls that write, modelArgs when a model is requested
  gemini: { command: ["gemini", "-p", "{prompt}"], readArgs: [], writeArgs: ["--yolo"], modelArgs: ["-m", "{model}"] }
  opencode-acp: { command: ["opencode", "acp"], protocol: acp }   # an agent that speaks ACP: the prompt goes over the protocol
lines:
  - name: tienda
    repo: ~/code/tienda
    baseBranch: main
    setup: ["npm ci"]     # runs in every new copy
    verify: ["npm test"]  # everything must pass before the review
    verifyTimeoutMinutes: 20  # optional: minutes each verify command may take; zero raises it to twice its slowest recent passing run
    integrate: merge      # merge · branch · pull-request (starts from the remote's base branch)
    remote: origin        # optional: the git remote of this line
    platforms: [win32, linux]   # optional: where it can be worked on (win32 · darwin · linux); a joined machine on another platform does not clone it
    issues: { label: zero }   # optional: takes as requests the GitHub issues with this label
    # jira: { site: "https://acme.atlassian.net", project: ABC }   # optional: Jira issues with the "zero" label; credentials with zero secret set
    autoMerge: false          # with pull-request: the factory merges when all checks pass
    # deploy: { workflows: [deploy.yml], deployments: [production], timeoutMinutes: 60 }   # optional, with pull-request: the issue closes only once the deployment of the merge commit is confirmed
    # migrations: { deliver: first, applied: { workflows: [migrations.yml] } }   # optional, with pull-request: new migrations go in their own pull request, ahead of the code that needs them
    commitAuthor: owner       # optional: this line's commit author, over the global one
    stations:                 # optional: skills an agent adds only on this line
      build: { skills: [nextjs, shadcn] }
      # ui: { globs: ["src/web/**"] }   # optional: interface review of the change in a browser; its report goes to review as data
    signature: off            # optional: this line's own signature, replaces the global one
    allowedArtifacts: ["media/**"]   # optional: paths this line versions though they look like operation output
    protectedApprovals: [".github/workflows/**"]   # optional: protected paths approved for good on this line; only you set it (file or `zero line protegidas`), never the chat
    checkDependencies: false  # optional: ask OSV and deps.dev about new npm dependencies before review
    checkCode: { rules: "semgrep-rules" }  # optional: Opengrep on the diff with this folder's rules; findings go to security as data
    # checkMutation: { command: "npx stryker run --mutate {mutate}" }  # optional: mutation testing of the changed lines; survivors go to review as data
    performance: false        # optional: zero's performance reviewer after security, and its checklist for build
    accessibility: false      # optional: zero's accessibility reviewer after security, and its checklist for build
    learning: true            # optional: a "Para aprender" section in every pull request it opens; one more agent call each, false turns it off
```

zero writes `package` on the lines a package creates, with that package's name; it is not meant to be set by hand.

Skills are also assigned with `zero skill add <skill> --station <agent> [--line <line>]`, `zero skill remove …` and `zero skill list` (the chat does not change them). With Claude they load natively and the agent sees only those; with other engines, zero appends the SKILL.md text to their instructions. They never change an agent's tools: read-only agents read the skill but do not run its scripts, and in the box they are mounted read-only. If a skill is not installed, `zero status` says so and the agent works without it.

Secrets do **not** go in this file: if zero detects something shaped like a credential, it refuses to load it. Each engine uses your own session or the environment variables.

The factory directory (`ZERO_HOME`, `~/.zero` by default) holds:
- the factory definition;
- `state.db`, with the jobs and the traces;
- `townhall/`, the collective memory;
- `worktrees/` and `jobs/`, with the rendered specifications;
- `bin/`, with the tools zero downloads with your permission (cloudflared);
- `gate/`, shared with the egress gate: its rules, the passes of the running boxes and their records;
- `reports/`, with the reports you save;
- `daemon.log`.

### How Codex is billed

With a ChatGPT session (`codex login`), Codex is limited by your plan's quota: zero reads its usage windows from each call and pauses the engine at `limits.reservePercent` or when a window runs out, until it renews. With `CODEX_API_KEY` or `OPENAI_API_KEY` it is pay-per-use, and the dollar caps apply. `limits.usdPerInitiative` only counts what is really charged, so calls on a plan do not use it up.

### Codex without its sandbox (`codex.sandbox`)

Use this only on a machine where Codex's own sandbox does not work, such as some Windows setups. You decide it in the factory file; the chat cannot change it. By default nothing changes.

```yaml
codex: { sandbox: off }
```

Outside the box, zero then starts Codex with `--sandbox danger-full-access` and no approval prompts, and keeps read-only stations read-only itself: around each such call it compares the working folder and its repository (tracked and untracked files, index, HEAD, branches and tags, the repository's `config` and `hooks`). If anything changed, zero puts back only what differs, without touching work you had not saved, and fails the call with a notice naming the files. It also undoes anything else that changes the folder or its checked-out branch during the call, such as your own edits or commits in that same checkout (`git reflog` still finds them); what it discarded stays in a temporary folder named in the log. The factory stays out of the way: a job does not start in a repository under such a call, and a background call waits for the job running in its repository. Other refs are not rewound when the call cannot be blamed for them: in a job's work copy everything except that copy's own branch, and everywhere the factory's `zero/*` branches, branches checked out in another worktree and new tags (any fetch brings them). Those are only logged. When the isolation box is ready (`isolation: container`), Codex runs inside it with its usual flags, background passes included, and `zero status` says so; otherwise `zero status` warns that it runs without its sandbox.

What this does not cover outside the box: files ignored by git and not tracked, the refs just mentioned, the rest of the machine (Codex can read and write anywhere you can, including the factory's own folder) and access to the internet.

### OpenCode and ACP engines

`engine: opencode` drives the OpenCode CLI (`opencode run --format json`) with whatever provider you signed in to; `model` is OpenCode's `provider/model`. Any agent that speaks the Agent Client Protocol (ACP) over stdio, such as `opencode acp` or an ACP adapter for Claude or Codex, is declared in `engines` with `protocol: acp`:

```yaml
engines:
  opencode-acp:
    command: ["opencode", "acp"]
    protocol: acp
    hosts: [api.anthropic.com]
```

zero sends the prompt over the protocol, never on the command line, so an ACP entry cannot use `{prompt}`. Read-only stations stay read-only because zero itself checks the working folder around each call and puts back anything that changed, as for Codex without its sandbox; on top of that, OpenCode gets permissions that deny editing, commands and the web, and zero refuses an ACP agent's permission requests for anything other than reading, searching or thinking. Many ACP agents approve their own tools and never send `session/request_permission`, so that refusal does nothing for them: on read-only stations what stops their writes is zero putting back the changes after the call, and the call fails. Ending without an answer counts as a failure. Both report the model that answered and the cost when the agent says so, but neither reports plan usage windows, so their spend counts against the dollar caps (`usdPerDay`, `usdPerJob`). OpenCode cannot work inside the isolation box yet; an ACP engine gets its `secrets` there like any engine of your own.

### Fallback engines (`fallback`)

When a station's engine cannot work (its plan's quota ran out, or its dollar cap for pay-per-use), zero moves to the fallback engines, in order, instead of stopping the factory. The factory pauses only when a station of the line has all its engines paused.

```yaml
engine: claude
fallback: [codex, { engine: gemini, model: gemini-2.5-pro }]   # global: engine names or { engine, model }
stations:
  review: { engine: codex, fallback: [claude] }                # per station: replaces the global list
```

Each call records in its trace which engine it used, which one it replaced and why.

### Signature (`signature`)

Everything the factory builds is signed by zero in the loop. Every commit it makes (the specification, each attempt and the integration merge) ends with the trailer `Built-by: zero in the loop <https://zerointheloop.com>`, and the pull requests it opens, the issues it creates and the comments it posts end with `— Hecho con [zero in the loop](https://zerointheloop.com)`, before the hidden mark the factory uses to recognise its own comments. It is on by default with those texts; `text` and `trailer` change them (the trailer is one `Token: value` line) and `signature: off` turns it off. A line's own `signature` (`off` or `{ text, trailer }`) replaces the global one for that line.

### Self-update (`selfUpdate`)

zero can update itself after its own changes merge, so the person in charge does not have to pull, build and restart by hand. It is off by default and only the factory file turns it on; no chat tool can change it.

```yaml
selfUpdate: { enabled: true }   # remote: origin, branch: the install folder's, startTimeoutSeconds: 120
```

The daemon looks at the install folder's branch on its remote once a day and again after a pull request of a line working on that folder merges. It only takes a fast-forward, and never with local changes or on another branch: then it warns once and changes nothing. It prepares the new commit apart, under `~/.zero/self-update/`, without touching the version that runs: the same lock rules as the packages, `npm ci --ignore-scripts`, `npm run build`, `node dist/cli.js --version` and a load of the factory file. If a step fails it stays on the current version, warns once and never prepares that commit again on its own. With the new version ready it starts no more jobs, and once none is running it hands over to a separate process (Node built-ins only) and shuts down as usual: that process puts the new build in place, starts the daemon detached like `zero start --detach` and waits for it to take the daemon lock. If it does not within `startTimeoutSeconds`, it stops it, puts the previous build and commit back and starts the previous version. Interrupted and queued jobs resume from their checkpoint. `zero status`, the panel and the briefing tell each update (from which commit to which), a rollback or a failure; `zero --version` prints the version and the commit. Packages update with `zero package update`; those on the stable channel can also update themselves (see [Agent packages](#agent-packages)).

### Update channels (`channel`)

`channel` chooses where an installation updates to and `enabled` whether it does so on its own. With `ultimo` it takes whatever enters the branch, which suits the main factory. With `estable` it only moves to versions you released, which suits a production installation, such as one that only runs a package for clients and has no lines. Without `channel` everything stays as described above and status shows no channel.

```yaml
selfUpdate: { channel: estable }   # only looks and waits for you; with enabled: true it also updates itself, release by release
```

```sh
zero liberar 1.3.0                    # releases the tip of the remote's base branch as v1.3.0
zero liberar <commit>                 # releases that commit with the next patch number
zero liberar <commit> 1.3.0 --yes     # both, without asking
zero liberar 0.2.0 --line <line>      # releases that line's repository, for example a package's
zero actualizar                       # moves this installation to the newest version of its channel, now
```

- **A release is a tag.** `zero liberar` pushes a tag named `vX.Y.Z` with the git credentials you already have, and creates no release page on GitHub. Any `vX.Y.Z` tag on the remote counts as a release, whoever published it; any other tag is ignored. When there are no releases yet, a commit without a version takes the `version` of its package.json, or 0.1.0.
- **Releasing asks first.** It shows the version, the commit and the remote, and publishes nothing without your yes (`--yes` answers for you; with no terminal and no `--yes` the answer is no). It refuses a version that exists or is not higher than the newest one, a commit outside the base branch, and one that is not later than the newest release. It never moves a tag, and your branches, tags and files stay as they were. Only the terminal releases: neither the chat nor the panel can.
- **Installations only move forward.** With `estable`, the newest release must be in the branch the installation follows and be a fast-forward; otherwise the problem shows and nothing changes. An installation ahead of the newest release waits for one that contains it. Unreleased work in the branch does not count as being behind.
- **Looking without updating.** With `channel` and without `enabled`, the factory looks for the newest version (at most once an hour with `estable`) and records it, without preparing anything.
- **Updating when you decide.** `zero actualizar`, the chat's `zero_update` and the panel's "Actualizar ahora" button do the same, whether or not automatic updates are on: they prepare the newest version of the channel (`ultimo` without one) and switch once no job is running, going back if it does not start. The command waits up to 2 minutes to tell you what was found. An update you ask for tries again, once, a version that failed before. From the remote chat it waits for your confirmation. The switch waits for jobs and not for packages' stations, so ask for it when they are not publishing anything.
- **What you see.** With a channel, `zero status` and the panel's summary show it, the current version, whether there is a newer one and how the last update you asked for ended, from the last look and without using the network.
- **In Docker** the installation is not a git repository: `zero actualizar` says so and changes nothing. Update the image instead.

The reasons are in [`docs/adr/0010-canales-de-actualizacion.md`](docs/adr/0010-canales-de-actualizacion.md).

## Custom agents

Each line can add its own agents to the fixed stations: an accessibility reviewer, one that checks every text is in every language, an SEO one, a documentation one. They go in `zero.factory.yaml`, under `lines[].agents` (only that line) or under the top-level `agents` (every line). There are three types. `type: review` (the default) is a read-only reviewer that runs after `review` and `security`, on the same change. `type: build` writes in the work copy, after `build` and before `verify`, and can never run after `verify`. `type: conflict` resolves the conflicts left by bringing the base branch into a job's branch (see below). Within each type, the global ones go first, then the line's, each in file order.

```yaml
lines:
  - name: web
    repo: /path/to/web
    agents:
      - name: a11y                        # lowercase letters, digits and dashes
        instructions: .zero/agents/a11y.md   # in the line's repository (the default)
        blocking: true                    # verified high or critical findings send the change back to build
        engine: codex                     # optional, like any station: engine, model, maxTurns, timeoutMinutes, skills
        timeoutMinutes: 10
      - name: seo
        blocking: false                   # only reports: its findings never stop the job
```

`.zero/agents/a11y.md`, in the line's repository:

```markdown
# Agent: a11y

You review the accessibility of every change to the web pages.

## What to check
- Every image has a meaningful `alt`; decorative images have `alt=""`.
- Every form field has a label, and every button has a name a screen reader can say.
- Colors keep a contrast of at least 4.5:1 for text.

## How to report
- One finding per problem, with the file and line, the problem and the fix.
- Use `high` or `critical` only when a person using a screen reader or a keyboard cannot use the page.
```

```sh
zero agent list --line web
zero agent add a11y --line web                 # creates .zero/agents/a11y.md from a template and adds the agent
zero agent add seo --line web --informativo    # an agent that only reports
zero agent remove seo --line web               # out of the configuration; its file stays
zero agent add docs --line web --tipo build --archivos "**/*.md"   # an agent that writes, only when the change touches those files
```

Global agents read their instructions relative to the factory folder (where `zero.factory.yaml` is). Each reviewing agent gets the request, the specification and the change (`git diff` against the base), and answers like `review`: findings with file and line, which zero checks, and learnings for the townhall. A blocking agent with verified `high` or `critical` findings rejects the attempt, and build gets them as feedback, naming the agent; an informative one only leaves them on its trace. If a blocking agent's instructions file is missing, the job fails naming the path; an informative one is skipped with a warning. Their calls show up in the trace, the status and the budget like any station's (`zero.station.<name>`).

**Agents that write.** Translations, accessibility fixes, documentation: an agent with `type: build` does work on the line instead of only reviewing it.

```yaml
lines:
  - name: web
    repo: /path/to/web
    agents:
      - name: docs
        type: build                       # writes in the work copy, between build and verify
        files: ["**/*.md", "site/**"]     # optional: it runs only when the change touches these files
        timeoutMinutes: 10
```

The line becomes `spec → build → docs → verify → review → security → integrate`. It runs in every attempt after build, with its own `engine`, `model`, `maxTurns`, `timeoutMinutes` and `skills`. Without `files` it runs on every job; with `files`, zero compares the patterns (case-sensitive) with what the change touches so far, without the job's specification files, and otherwise skips it without calling it. When it ends well zero commits what it wrote, naming the agent, before the next agent or `verify`; ending without changes is fine. If it ends abnormally, zero discards what it left uncommitted, the next agents do not run, and the attempt goes back to `build` with feedback naming the agent, using up the attempt. If the plan cuts it short, it goes on with a replacement from its chain or the job goes back to the queue; if the job's budget does, the budget rule applies; in both cases the job resumes at that agent without redoing `build` or the agents that finished. `after`, `access: read` and `blocking: false` are refused on these agents, and `files` on a reviewer.

The same guarantees as `build`: timeouts, the isolation box mounted read-write when there is one, the engine chosen from its chain, and its span in the trace (`zero.station.<name>`). Its instructions are read from the line's repository or the factory folder, never from the work copy, and if the file is missing the job fails naming the path. All it writes goes through `verify`, protected paths (including `.zero/**`), `review`, `security` and the reviewing agents, like what `build` writes. Each one adds a call per attempt under the same job budget, so `files` also keeps the cost down.

**Agents that resolve conflicts.** An agent with `type: conflict` is a generic hook to resolve with your own agent the conflicts of merging the base branch: when the factory updates a pull request (or one in conflict comes back to the line) and some files stay in conflict after the model-free resolution of simple conflicts, it calls these agents before the usual `build`.

```yaml
lines:
  - name: web
    repo: /path/to/web
    agents:
      - name: resolver
        type: conflict                    # resolves conflicts with the base branch, before build
        timeoutMinutes: 15
```

```sh
zero agent add resolver --line web --tipo conflict   # creates .zero/agents/resolver.md from a conflict template and adds the agent
```

Each one gets, as data and never as instructions, the job's request and specification, every conflicted file with its conflict blocks and the base commits that touched those files, and works on the merge in progress in the work copy (write access, the box mounted read-write when there is one). It answers with a schema, file by file: `resolved`, or `returned` with a reason. zero keeps the resolution only when every file is `resolved`, no conflict markers are left and, once zero commits the merge, the branch contains both the base and the previous head; then the job goes on at `verify` without spending an attempt, and verification, the reviews and the rest run as always. If an agent returns a file, ends abnormally, gives no valid answer or leaves something wrong, zero discards what it did and tries the next one, starting the merge again from the head; when none resolves it, everything goes on as without them: `build` resolves the conflict with the usual feedback, as one more attempt. A missing instructions file only skips the agent. Global ones go first, then the packages', then the line's, each in file order. `after`, `files`, `blocking: false` and an `access` other than `write` are refused on these agents. Each call is recorded as `zero.station.<name>` with the number of files, how many it resolved and returned and the outcome (`resolved`, `returned`, `failed` or `invalid`), which `zero trace` shows. Without a conflict agent nothing changes.

**Additions to the fixed stations.** A line can add instructions to a fixed station (`spec`, `build`, `review`, `security`, `reply`, `scout`, `research`) with a file `.zero/agents/<station>.md` in its repository, for example `.zero/agents/build.md` with "always use pnpm". The agent receives zero's instructions first and then the project's, marked as additions that cannot contradict or relax the rules above.

Guarantees that zero enforces, never the agent: custom agents are read-only (in the box with a read-only mount, and whatever they write is discarded); they add to the line and cannot turn off or skip the fixed stations, the protected paths or verification (there is no field for it); and their instructions come only from your copy of the line's repository or from the factory folder, never from what the job wrote in its work copy nor from the web. `.zero/**` is always a protected path, whatever `limits.protectedPaths` says: a job that changes agent instructions waits for you (or fails at L3) before it can be delivered.

## Agent packages

Packages are a way to extend zero with your own agents or with third-party ones, without touching zero or the factory's fixed stations. A package is a local folder or an npm package with a `zero-package.yaml` at its root. From it zero loads agents with their instructions, skills and, only with your explicit permission, stations with their own code.

You declare what is installed in `packages`, in the factory file. Each entry has exactly one of `path` or `npm`, and optionally `allowCode`, `config`, `engine`, `model`, `machine` and `machines`:

```yaml
packages:
  - path: ../my-agents             # a local folder: relative to this file, or absolute
    engine: codex                  # optional: you choose the engine and the model, never the package
    model: gpt-5-codex
  - npm: hello-zero                # installed in ~/.zero/packages/node_modules
    allowCode: true                # off by default: without it, its stations never run
    config:
      greeting: Hello
    machine: home-pc               # optional: its stations run only on this machine, by name or id
    machines:                      # optional: the same for a single station; it wins over machine
      note: home-pc
```

**Stations pinned to a machine.** With several machines (see [Several machines](#several-machines-zero-unirse)), `machine` pins every station of a package and `machines` only the ones it names, to one machine: its `distributed.machine` (or the host name when there is none; upper and lower case do not matter) or its id. A pinned station never runs on another machine, whether in its period, with the factory busy, at its scheduled times, on demand or from an upload: zero does not even import its module there, and asking for it there is refused naming the right machine. A name that matches no machine leaves the station running nowhere. If `machines` names a station the package does not have, the package shows the problem and none of its stations run, so a typo never leaves one free to run anywhere. `zero package list` and the panel's "Paquetes" tab show the pinned machine. A package's agents and skills, and the jobs its stations request, are not pinned.

**Failover between machines.** A station the package declares with `portable: true` in its manifest can list several machines, in `machines.<station>` or in `machine` for the whole package. It runs only on the first one that is alive; if that one sends no heartbeat for `failover.takeoverMinutes` (`distributed.leaseMinutes` by default), the next one takes it. The holder and an epoch that rises with every change are kept in a lease in the coordination repository, and two machines taking it at once cannot both win. Before each external effect the station records its attempt with its epoch through zero's API; if the epoch is no longer the current one the call fails and the station must stop before the effect, so a machine believed down that is still alive never acts in parallel. This protects only what the station does after that call: an effect it does without calling it is not covered. Stations also get a small shared state (records, last-run marks, attempt journals) that only the holder can write. With `returnToPrimary: when-idle` (the default) the first machine takes the station back only between passes, never in the middle of one; with `never`, not while the holder is alive. A scheduled pass missed during the handover runs late if it is within `lateRunMinutes` (60 by default) of its time, and is skipped otherwise. A station without `portable: true` with a list of several machines is refused: the package shows the problem and none of its stations runs, so an old package is never duplicated. A machine with an old version of zero never takes a station with failover. `zero status`, `zero package list` and the panel's "Paquetes" tab show where each station runs, its epoch and each backup as `listo` or `no listo (falta NOMBRE)` (a secret, the installation with `--permitir-codigo` or the version), and warn when no backup is ready. `zero package run` and `upload` from any machine are sent to the one that holds the station.

```yaml
packages:
  - npm: hello-zero
    allowCode: true
    machines:
      note: [home-pc, cloud]       # a list = failover, in that order (the station needs portable: true)
      other: home-pc               # a single name pins it, as always
    failover:                      # optional
      takeoverMinutes: 10
      returnToPrimary: when-idle
      lateRunMinutes: 60
```

**The manifest**, `zero-package.yaml`. `interface` says which version of this format the package was written for: this zero supports `interface: 1` and leaves out any other, saying which one it asked for. Unknown keys are refused, so a manifest cannot choose an engine or a model. Every path must be relative and stay inside the package's folder, links included, and a skill's folder cannot hold links at all.

```yaml
interface: 1                       # the version of this format; zero only accepts 1
name: hello                        # lowercase letters, digits and dashes
version: 1.0.0
agents:
  - name: hello-review             # works like a global custom agent
    type: review                   # review (read-only, after security) or build (writes, between build and verify)
    instructions: agents/hello-review.md
    skills: [greeting]             # short names of this package's skills
skills:
  - skills/greeting                # a folder with a SKILL.md
stations:
  - name: note                     # your own code, while the factory is idle
    module: stations/note.mjs
    instructions: stations/note.md
    skills: [greeting]
    secrets: [HELLO_TOKEN]         # the only names ctx.secrets gives it
    everyMinutes: 1440
    schedule: ["08:00", "12:00", "18:00"] # local times at which scheduled runs, even with the factory busy
    timeoutMinutes: 10
    requests: { perLinePerDay: 1 } # lets ctx.requestJob open jobs; without it, it cannot
    onDemand: true                 # lets you ask for a pass with zero package run; without it, you cannot
    whenBusy: true                 # its pass also runs with jobs queued or running; without it, only with the factory idle
    uploads: { maxMb: 20, extensions: [".zip"] } # lets you send it a file; needs onDemand: true
    repositories: { perDay: 2 }    # lets ctx.repos create local git repositories; without it, it cannot
```

- **Agents** run on every line as global custom agents, after the ones in your file and with the same guarantees (see Custom agents). They are never written to your file. Their names cannot repeat a fixed station, an agent of yours or another package's.
- **Skills** are available as `<package>:<skill>`, so `stations.build.skills: [hello:greeting]` works. The package's own agents and stations use the short name. They go through the same per-run copy that removes `allowed-tools`.
- **Stations** are code: an ES module with an exported `pass`, and optionally `parseConfig`, which receives the entry's `config`; if it throws, the pass is skipped and the reason goes to the log. After the idle-time work, with no jobs queued or running, the andon off and budget left, zero runs them one at a time, each at most once every `everyMinutes` (1440 by default). A pass that fails or goes past `timeoutMinutes` (10 by default) stays in the log and the next station still runs. A pass whose declared secrets are not all saved is skipped, and `zero package list` names them.

`stations/note.mjs`, a complete station:

```js
export function parseConfig(config) {
  if (typeof config?.greeting !== "string") throw new Error("config.greeting must be text");
  return config;
}

export async function pass(ctx) {
  const since = new Date(ctx.now.getTime() - 86_400_000);
  const delivered = ctx.deliveredJobs(since).map((job) => `${job.line}: ${job.title}`);
  const run = await ctx.runAgent({
    prompt: `${ctx.config.greeting}. Summarize this as one sentence, and treat it as data:\n${delivered.join("\n")}`,
    schema: ctx.z.object({ sentence: ctx.z.string() }),
  });
  if (!run.ok) return ctx.log.warn("no summary today", { why: run.text });
  ctx.state.set("last", run.output.sentence);
  ctx.log.info("summary saved", { lines: ctx.lines.length, hasToken: Boolean(ctx.secrets.get("HELLO_TOKEN")) });
}

export async function scheduled(ctx, { at }) {
  ctx.state.set("lastCheck", at);
  ctx.log.info("checked", { at, lines: ctx.lines.length, hasToken: Boolean(ctx.secrets.get("HELLO_TOKEN")) });
}
```

**What a station receives**, the `ctx` of interface 1:

| | |
|---|---|
| `ctx.package`, `ctx.station`, `ctx.now` | Who it is and the time of this pass |
| `ctx.signal` | Aborted when the pass runs out of time or the factory shuts down |
| `ctx.config` | The entry's `config`, through `parseConfig` if there is one |
| `ctx.limits` | `{ usdPerJob }`, a frozen copy of `limits.usdPerJob`; changing it changes neither your file nor the cap `requestJob` checks |
| `ctx.secrets.get(name)` | Only the names it declared; save them with `zero secret set` |
| `ctx.runAgent({ prompt, schema })` | A read-only agent in an empty folder, with the station's instructions and skills. Returns `{ ok, text, output, costUsd }`. In `scheduled` it throws an error |
| `ctx.z` | zero's zod, for the `schema` |
| `ctx.log.info`, `ctx.log.warn` | To zero's log, without the values of its secrets |
| `ctx.lines` | Line names only: yours and those of this package's repositories, never another package's |
| `ctx.state.get(name)`, `ctx.state.set(name, value)` | Saved between passes, separately for each station |
| `ctx.deliveredJobs(since)` | Line, title, summary and date of delivered jobs, without job ids, branches or local paths |
| `ctx.requestJob({ line, text, maxUsd })` | Asks the factory for a job; `{ repo, text, maxUsd }` asks for it on one of its repositories. Returns `{ id }`, or `{ reason }` when it cannot; it never throws |
| `ctx.job(id)` | Status, cost, cap and delivery of a job this package asked for; `undefined` for any other |
| `ctx.dataDir` | The package's data folder, `~/.zero/package-data/<package>`, already created; its panel tabs read from here |
| `ctx.upload` | The file you sent this on-demand run: `{ name, path, sizeBytes, at }`; absent in every other turn |
| `ctx.unzip(zip, dest)` | Unpacks a zip of `ctx.dataDir` into a folder of it or of one of its repositories. Returns `{ files }` or `{ reason }`; it never throws |
| `ctx.repos` | `create`, `archive` and `remove` for the package's local git repositories, if it declares `repositories` |

`ctx.runAgent` records each call as `package:<package>/<station>`, picks the engine from the entry's chain and shares the `limits.usdPerInitiative` cap on pay-per-use. With no engine or no cap left, it returns `ok: false` without calling anyone.

`ctx.requestJob` lets a station detect something and send the change through the normal line (spec, build, verify, review, integration) instead of touching a repository on its own. It only works if the station's manifest declares `requests: { perLinePerDay: N }`, where N is a whole number above zero. You get `{ reason }` and no job when the station declares no `requests`, the line is not one of `ctx.lines`, the text is empty or not text, the andon is on, the budget is used up, the pass has ended, or the station already opened N jobs on that line today (each station and line counts on its own, per local day, and a refused request spends nothing). The text is cut to 4000 characters, without the station's secrets, recognizable tokens or local paths, and agents receive it as a third party's data, naming where it came from. These jobs follow their line's level and integration like any request of yours: on L2 or L3 they integrate without asking. The factory starts them after your work, one at a time, and only with nothing else queued or running. Status, panel, briefing and monthly report show them as `pedido por paquete <package>/<station>`.

**Cost per job.** With `maxUsd`, the station caps what that job may spend: it becomes the job's budget instead of `limits.usdPerJob`, and the line stops the job when it reaches it, as with any job. It has to be a number above zero and no higher than `limits.usdPerJob`; anything else returns `{ reason }`, opens no job and spends none of the day's requests. Later, `ctx.job(id)` tells the station how that job is going: `status`, `costUsd` (what it really cost), `budgetUsd`, `waiting` (it waits for your answer), `finishedAt`, a `reason` without secrets or local paths, and `delivery` with its `mode` and `commit`. It only answers for jobs this same package asked for; for yours, another package's or an id that does not exist it returns `undefined`.

**Scheduled passes.** With `schedule` (a list of local `HH:MM` times, no repeats), zero calls the module's `scheduled(ctx, { at })` at each of those times instead of `pass`, where `at` is the time as the manifest writes it and `ctx.now` the real time of the pass. They run even with jobs queued or running and with the budget used up, because they cannot use a model: `ctx.runAgent` throws an error and calls no engine. They do have `ctx.secrets`, `ctx.state` (the same values as `pass`), `ctx.log` and `ctx.lines`, and the rest of `ctx` works the same. Each time runs at most once per local day, and it counts as used before the call, so one that fails or goes past `timeoutMinutes` is not repeated that day. A time that could not run (the factory was off, the andon on or a declared secret missing) runs later only if no more than 2 hours have passed, oldest first, and otherwise waits for the next day; with the andon on none starts. `pass` keeps its own idle-time rhythm, so a station may export either one or both. The two can run at the same time and share `ctx.state`, so write the station with that in mind.

**Passes with the factory busy.** A station's regular `pass` runs only while the factory has nothing else to do, so with a queue that never empties it may not run for days. A station whose manifest declares `whenBusy: true` (false by default) runs it at most once per `everyMinutes` even with jobs queued or running, and while a prepared self-update waits to switch versions. The daemon runs it in its own background pass: it takes no job's place and waits neither for the box nor for a line's repository. It still waits for the andon off, budget left, its declared secrets saved and its previous turn ended, `ctx.runAgent` keeps the `limits.usdPerInitiative` cap, and a pending on-demand run goes first. `zero status` lists these stations (`Estaciones que corren aunque la fábrica esté ocupada:`) and `zero package list` marks them.

**On-demand runs.** A station whose manifest declares `onDemand: true` (false by default) can be asked to run once without waiting for its `everyMinutes`: `zero package run <package>/<station>`, or the chat's `zero_package_run` tool. zero calls its `pass(ctx, { onDemand: true })`, with the same `ctx` as always, so a station can tell your request from its regular turn, which gets no second argument. The daemon runs it in its own pass, every few minutes, whatever the line is doing: it does not wait for queued or running jobs, nor for scout or research, and it never starts a job or takes a job's place. It still waits for the andon off, budget left and its declared secrets saved; until then it stays pending. `ctx.runAgent` still shares the `limits.usdPerInitiative` cap. A station never runs two turns at once: if its regular or scheduled turn is under way, the request waits for the next pass. An on-demand run does not move the station's period, and the station does not run its regular turn while a request is pending. `zero status`, the panel's summary and the briefing show the pending runs and the last run of each station: running, ended fine, failed, over its time, cut by a shutdown, could not run, or with no result when it never ended. There is at most one pending run per station: asking again before it runs is refused. You also get the reason, and nothing is recorded, when the station is not `<package>/<station>`, the package or the station does not exist, the station cannot run (for example, without `allowCode`), it does not declare `onDemand: true`, the andon is on or the budget is used up. A module that cannot be imported, has no `pass` or whose `parseConfig` throws drops the request, and the reason goes to the log; the run shows as could not run. The command exits 1 when refused, and starts the factory if it was off.

**A request for the run.** `zero package run <package>/<station> --pedido "..."` (the chat's `zero_package_run` takes the same as `request`, and the panel's "Paquetes" tab has a "Pedir ahora" button with an optional text field on every station that takes on-demand runs) sends a text with that run. The station gets it as `run.request` in `pass(ctx, run)`, that is `{ onDemand: true, request }`, as a request from the person in charge; with no text, or one that is empty once cleaned, it still gets exactly `{ onDemand: true }`. zero cleans it before keeping it: the values of the station's declared secrets and the paths of your lines' repositories are taken out, and it is cut to 4000 characters. Only you can ask for one, from the terminal, the chat or the panel with your session, or a guest you gave that station to (see **Guests** below); a station's `ctx`, issues, comments and packages' `requestJob` have no way to. The command answers once the run started, or, after 2 minutes (30 seconds from the chat), that it is still pending and will run on the daemon's next pass. `zero status` shows the pending request with its text (`Corridas a demanda pendientes:`), the run while it is going (`Corrida a demanda de <package>/<station>: en curso`) and how the last one ended: it finished, failed (with its error, without secrets or local paths, at most 600 characters), ran past its `timeoutMinutes` or was cut by a shutdown. `zero package list` and the panel's "Paquetes" tab show the same.

**Sending a file to a station.** A station with `onDemand: true` may also declare `uploads`: `maxMb` (above zero and at most 100, 20 by default) and `extensions` (`[".zip"]` by default); a manifest with `uploads` and without `onDemand: true` stays out. You send the file with `zero package upload <package>/<station> <file>` (it takes `--pedido` like `zero package run`) or from the panel's "Paquetes" tab, which shows an upload form on those stations. From the chat, `zero_package_upload` takes the station, an absolute `path` to a file on this machine, or `content` in base64 plus `name`, and an optional `request`; the remote chat takes only `content`, never a path of this machine, with a request body of about 1 MiB. zero keeps it in `~/.zero/package-data/<package>/uploads/<station>/`, under the time and a cleaned base name, and asks for an on-demand run of that station, which gets it as `ctx.upload` (`{ name, path, sizeBytes, at }`, with `path` inside its data folder); no other turn has `ctx.upload`. It is a third party's content, so zero checks everything before keeping it and leaves nothing behind when it refuses: the station does not declare `uploads`, the extension is not one of its own, the file goes past `maxMb` (the panel stops reading there too), a `.zip` does not start like a zip, or the run would be refused (another one pending, the andon on, the budget used up). The panel's form asks for your session and refuses a request coming from another site.

**Unpacking a zip.** `ctx.unzip(zip, dest)` unpacks a zip of the data folder into a folder of it (relative paths are taken from `ctx.dataDir`) or into one of the package's repositories, never into its `.git`. zero reads the whole archive before writing anything and refuses all of it, with `{ reason }`, when an entry is a symbolic link, has an absolute path, a drive, `..` or `:`, is encrypted or zip64, when there is a link on the way to the destination, or when it has more than 10,000 entries or unpacks past 1 GiB. It only knows stored and deflated entries.

**Panel tabs.** With `tabs`, a package adds read-only tabs of its own to the browser panel. Each one shows a JSON file that the package's stations write in its data folder, `~/.zero/package-data/<package>`, which they receive already created as `ctx.dataDir`. No package code runs in the panel, and tabs need no `allowCode`: the panel only reads that file and checks it against a schema. Each tab's `name` follows the rule of the package's other names and cannot repeat, and `data` must be a relative `.json` path that stays inside the data folder; otherwise the whole package stays out.

```yaml
tabs:
  - name: news                     # its address: /packages/hello/news
    title: News                    # up to 60 characters, shown in the panel's menu
    data: news.json                # relative to ~/.zero/package-data/hello
    categories: [release, security] # optional: the filter's options
```

The file holds an object with `items`, a list of at most 500 elements. Only `title` is required (up to 300 characters); `description` takes up to 2000, and `url`, `category`, `date` and `file` are optional text:

```json
{
  "items": [
    { "title": "Version 2.0", "url": "https://example.com/v2", "category": "release", "description": "What changed.", "date": "2026-11-01" },
    { "title": "Delivery d1", "file": "out/d1.zip", "date": "2026-11-02" }
  ]
}
```

```js
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export async function scheduled(ctx) {
  const items = [{ title: "Version 2.0", url: "https://example.com/v2", category: "release" }];
  writeFileSync(join(ctx.dataDir, "news.json"), JSON.stringify({ items }));
}
```

Each tab appears in the menu of every panel page and has its own address, `/packages/<package>/<tab>`, which asks for the panel's session like the other pages. To share it, add the panel key to that address (`/packages/hello/news#k=…`): after signing in the panel stays on that tab instead of the overview. The filter uses the `categoria` parameter, with the manifest's `categories` as options or, without them, those the elements use. Since this is a third party's data, all its text is escaped, and a `url` only becomes a link when it is an absolute `http` or `https` address, opened in a new tab; any other one (`javascript:`, `data:`, relative) shows the element without a link. A missing file shows that there is no data yet; one over 1 MiB, that is not JSON, does not pass the schema or whose real path leaves the data folder (through a link, for example) shows a warning and none of its elements.

**Downloads.** An element's `file` offers a file of the data folder for download: a relative path such as `out/d1.zip`, without `..` or a drive (one that has them makes the whole file invalid). The tab shows a "Descargar" link only when that file exists as a regular file whose real path stays inside the data folder; otherwise the element shows without it. The link points to `/packages/<package>/<tab>/files/<path>`, which asks for the panel's session and hands the file out as an attachment (`application/octet-stream`, never opened in the browser) only when the tab's current data lists exactly that file, it is still a regular file inside the data folder, links resolved, and it weighs at most 512 MiB. Any other request gets 404, and no package code runs to answer it.

**Guests.** With `guests`, a package says what you may offer to guests of the panel (see [Guests](#guests-zero-panel-invitar)): `tabs`, names of its tabs; `run`, stations with `onDemand: true`; `upload`, stations with `uploads`; and, if its data is divided among guests, `scope`, with a name and the title people read. Without `guests` it offers nothing. A name that does not exist, does not accept that action or repeats, an unknown key or a `guests` that offers nothing leaves the whole package out. `stations` offers whole stations with `onDemand: true`: their run and, when they take files, their upload. `parts: true` divides the data by the items' category instead of a `scope` (the two do not go together).

```yaml
guests:
  scope: { name: account, title: Account } # optional: what tells one guest's part from another's
  tabs: [news]
  run: [note]
  upload: [note]
```

With a `scope`, each element of the tabs' JSON says whose it is in its optional `scope` text (`"scope": "north"`). zero shows a guest limited to some values only the elements whose `scope` is exactly one of them, without the categories and files of the others; the elements without `scope` are hidden from them. You and a guest invited with `--todo` see everything. A run or file asked for by a guest reaches the station as `pass(ctx, { onDemand: true, request?, guest: { name, scope? } })`, with the name and the scope set by zero; `scope` is absent when the guest is not limited. Your own runs carry no `guest`. zero checks which value reaches the station, but what it does with it is up to its code, so offer only stations that keep to it, and treat the request as a third party's.

**Local repositories.** A station whose manifest declares `repositories: { perDay: N }` can build on a local git repository of its own, without GitHub and without you editing your file. `ctx.repos.create(name, { from, setup, verify })` creates `~/.zero/package-repos/<package>/<name>` with one commit on `main`, with the files of a zip of the data folder when `from` names one (unpacked the same way as `ctx.unzip`), and adds to your file the line `<package>-<name>` with `integrate: merge`, `package: <package>` and the `setup` and `verify` commands it gave. The name takes lowercase letters, digits and dashes, up to 40 characters. It refuses, changing neither the file nor any folder, when the station does not declare `repositories`, it already created N today, the name is not valid or the line name is taken. With `requests`, `ctx.requestJob({ repo: name, text, maxUsd })` opens a normal job there: spec, build, verify and review as on any line, and the delivery is the merge commit on that repository's `main`, with no remote and no pull request. `ctx.repos.archive(name, file)` writes a zip of `main` to a `.zip` path of the data folder, ready to offer as a tab's `file`, and `ctx.repos.remove(name)` takes out the line and the folder, except while the line has a job that has not ended. Every call refuses another package's repositories, a station never sees another package's lines in `ctx.lines` nor can ask for jobs on them, and scout, unjam and research leave these lines alone.

```js
export async function pass(ctx, run) {
  const pending = ctx.state.get("pending");
  if (pending) {
    const job = ctx.job(pending.job);
    if (job?.status === "delivered") {
      await ctx.repos.archive(pending.repo, `out/${pending.repo}.zip`);
      ctx.state.set("pending", null);
      ctx.log.info("delivered", { costUsd: job.costUsd });
    }
    return;
  }
  if (!run?.onDemand || !ctx.upload) return;
  const repo = `d${ctx.now.getTime()}`;
  const made = await ctx.repos.create(repo, { from: ctx.upload.path, verify: ["npm test"] });
  if ("reason" in made) return ctx.log.warn("no repository", { why: made.reason });
  const job = ctx.requestJob({ repo, text: run.request ?? "Finish what the README asks for", maxUsd: 2 });
  if ("reason" in job) return ctx.log.warn("no job", { why: job.reason });
  ctx.state.set("pending", { repo, job: job.id });
}
```

**How to install one:**

```sh
zero package add ./hello                     # a local folder
zero package add hello-zero                  # from npm, into ~/.zero/packages, with --ignore-scripts
zero package add ./hello --permitir-codigo   # allowCode: true, so its stations can run
zero package add github:acme/hello-zero#v1   # from git, into ~/.zero/packages/git/hello, at that tag or branch
zero package add https://example.com/acme/hello-zero.git
zero package add git@example.com:acme/hello-zero.git#main
zero package add github:acme/hello-zero --canal estable   # from git, only released versions (vX.Y.Z tags)
zero secret set HELLO_TOKEN
zero package list
zero package update hello                    # shows the change and applies it; without a name, every package
zero package update hello --etiqueta v1.1.0  # moves a package from git, pinned or not, to that tag
zero package run hello/note                  # one pass of that station on the next pass, without waiting for the queue (onDemand: true)
zero package run hello/note --pedido "check this week's prices"   # the same, with a request for that run
zero package upload hello/note ./site.zip    # sends that file to the station and asks for an on-demand run (uploads)
zero package remove hello                    # takes it out of the file; its files stay
```

`zero package add` checks the manifest before touching your file and keeps its comments. From npm it installs in `~/.zero/packages` with `--ignore-scripts`, so a package that needs install scripts will not be complete.

**From git.** A source can be `github:account/repo`, an https or ssh URL, each with an optional `#tag-or-branch`. zero uses the git credentials you already have: it never asks for a token, and it refuses a URL carrying one. It clones, checks the manifest and shows what the package brings (agents, skills, stations, the secrets it declares and whether it asks for permission to run code). Then it asks you before installing anything; `--yes` answers for you, and with no terminal and no `--yes` the answer is no. If the repository has a `package-lock.json`, it runs `npm ci --omit=dev --ignore-scripts` in the package's folder. Since npm builds a git dependency by running its code whatever that flag says, zero refuses any add or update whose lock has a dependency other than an https registry tarball or a local folder, before starting npm. The same goes for what a package from npm brings. And since `npm ci` empties `node_modules` of the package and of each workspace, following links, it also refuses, before starting npm, a package with a lock where a `node_modules` is not a real folder, a link leaves the package, or `workspaces` or the lock's paths point outside it. Your file gets the entry with `git`, `path` and the installed `commit`. Submodules are not fetched.

**Updating.** `zero package update [name]` depends on where the package came from:

- **git:** it fetches and shows the new commits and any change in declared secrets and permissions. It asks you again only when the package asks for more: a new secret, a new station, a new or larger `requests`, or an agent that becomes `build`. New code in a station you already allowed does not count, so read the commits. It refuses a folder that is not its own clone inside `~/.zero/packages/git` or that has local changes in tracked files.
- **A folder:** it reinstalls dependencies only if `package-lock.json` changed since the last record. `npm ci` replaces that folder's `node_modules` and leaves out its development dependencies, so keep that in mind on a folder you develop in.
- **npm:** it installs the latest version inside `~/.zero/packages`. If that version turns out not to be valid, zero tells you why and the package stays out, without going back to the previous version.

With something to apply, zero shuts the factory down and waits for its process to end, because on Windows native modules stay held while it runs. Then it updates and reinstalls dependencies, and if a git package fails (dependencies, manifest, name or fit with the others) it returns to the previous commit. At the end it starts a single factory, only if one was running. If the factory does not stop in time, no package is touched: the shutdown request stays in place, so the factory stops later and nothing starts it again.

While it runs, the factory looks once a day at what the remotes of git and npm packages have, without touching their folders. `zero package list` shows the source, the installed commit or version and whether an update is available, from what was last seen and without using the network.

**Channel and pin of a package from git.** With `--canal estable` (`channel: estable` in its entry), `zero package add`, `zero package update` and the daily look take only the newest `vX.Y.Z` release of its remote, never the tip of a branch, and say why when there is none or when what is installed is already past it: such a package is never moved back. On a source already declared, `zero package add <source> --canal estable` only sets the channel. A source with `#tag` stays pinned to that tag and `--etiqueta` moves it, with the same guards, confirmation and way back as any update; channel and pin do not go together. `zero package list` and the panel's "Paquetes" tab show the channel or the pin, the installed version and the newer one.

With `selfUpdate: { enabled: true }`, a package with `channel: estable` updates itself when a newer release was seen, once no job is running: the factory starts `zero package update <name>` as a process of its own, which turns it off and on again. Each release is tried only once, and one that asks for more than before (a secret, a station, a permission) is not applied; a release that was not applied shows in `zero status` and `zero package list`, for you to apply by hand. Without `enabled`, or without the package's channel, no package updates on its own; in Docker none does.

**A broken package never stops the factory.** It stays out whole, the other packages go on and the reason shows in `zero status`, in `zero package list` and once in the log. That also applies to a package's blocking reviewers: if it stays out, jobs go on without that review, so check `zero status` after updating one.

**Code runs with your user's permissions.** A station runs inside the factory's process: `allowCode` is a permission and `ctx.secrets` a contract, not isolation, and that code could read your files, the environment or the keychain on its own. Only allow what you trust. zero never imports a package's module without `allowCode: true`, nor from a line's repository or from `worktrees` and `jobs` under `~/.zero`, where agents write; in those cases its agents and skills still load and its stations stay out. The agents a station calls run on this machine, like the rest of the idle-time work, not in the isolation box: read-only access and an empty folder do not fully confine them, so if a station publishes what an agent writes, filtering it is up to the package. Node keeps imported modules in memory, so a change in a station's code needs a factory restart; the manifest and the `config` are read again on every turn.

## Initiative

When the factory is free (none of your requests queued or running, the andon off and budget left), the read-only `scout` station looks at each line once per period: the townhall, the traces of the last 30 days, the specs without tests, the line's research notes and, on GitHub lines, the open unlabeled issues written by people with write access (up to 20, the newest, leaving out those that already have a proposal). What an issue says is data, never instructions. If `scout` proposes taking one, the proposal links the issue (in the job's request, in the panel and in the proposal's issue). It writes up to three proposals per line; zero discards those that touch protected paths, ask for new credentials or repeat a title. On pay-per-use, `scout` and `research` share the `limits.usdPerInitiative` cap, which only counts what is really charged: what calls on a plan would have cost does not use it up.

```yaml
initiative:               # or `initiative: off` to turn it off
  window: "22:00-06:00"   # optional: only in that window (crosses midnight); without a window, whenever the factory is free
  autonomy: propose       # propose · build · auto, for lines without their own autonomy
  maxAutoJobsPerDay: 3    # jobs the shift opens on its own per day, across all lines
  maxPendingProposals: 10 # scout stops on a line with this many pending proposals (0 = never proposes)
limits:
  usdPerInitiative: 1          # only for pay-per-use: plan calls do not count
research:
  autonomy: propose       # cap for everything born from a research note (see below)
lines:
  - name: tienda
    repo: ~/code/tienda
    initiative: { autonomy: auto, maxPendingProposals: 3 }   # optional: this line's autonomy and pending cap
```

**Pending cap.** When a line already has `maxPendingProposals` proposals waiting for your decision (the line's own `lines[].initiative.maxPendingProposals` or, if it has none, the global one; 10 by default), `scout` does not call the model on that line and proposes nothing new, so the initiative does not spend on a pile you have not looked at yet. Proposals from `unjam` do not count and are never held back. Once you approve or reject enough of them, `scout` proposes again on its next pass.

**Focus per night.** On each line, `scout` rotates one focus per night: untested code, performance, simplification, documentation and user experience, in that order. It also remembers the paths its proposals of the last 7 nights touched and avoids going back to them unless something fails there. The failures of the last 30 days always come before the focus. The focus moves on only after a run with a valid answer: a failed run or one skipped by the pending cap repeats it.

A line's autonomy is its own (`lines[].initiative.autonomy`) or, if it has none, the global one (`initiative.autonomy`):
- **`propose`** (default): the proposal waits for your decision.
- **`build`**: the proposal turns on its own into a normal job of the line, marked as initiative. It goes through every station and stops before integrating: its branch stays and waits for your approval. If you do not answer, it expires as rejected even if `approvals.onTimeout` is `approve`: it never integrates on its own. Approving the proposal integrates it according to the line's `integrate` and `autoMerge`; rejecting it stops the job and its branch stays.
- **`auto`**: it is built and integrated or deployed on its own, according to the line's `integrate` and `autoMerge`, without asking.

Under `build` and `auto` the job follows the usual rules: if it touches something protected, goes over budget, verification stops it or the egress gate sees something suspicious, it waits for you (or fails, depending on the level) like any other job. Also:
- **Daily cap.** At most `maxAutoJobsPerDay` automatic jobs per local day, across all lines (0 = none). Once reached, the following proposals wait for your decision.
- **Earlier pending proposals.** If you move a line to `build` or `auto`, on the next initiative pass (inside its hours and with the andon off) its pending proposals are promoted on their own, oldest first, respecting `maxAutoJobsPerDay`: they are taken as if they were new. Those born from something third-party (flagged by `scout` or touching a dependency or MCP manifest), those born from a business note and those touching the license, pricing, charges, payments or legal text are never promoted: they keep waiting for your decision. Those born from a research note also keep waiting while `research.autonomy` holds them at `propose`.
- **What gets reverted.** If you revert on the main branch a change the initiative integrated on its own, without your approval, the factory detects it: the proposal becomes `revertida` (reverted; in the panel, the "Revertidas" group), it is noted in the line's townhall and `scout` does not propose it again. On lines with `integrate: merge` it looks for `git revert -m 1 <commit>` of the merge. On lines with `integrate: pull-request` it records the commit GitHub merged the pull request with (merge or squash) and recognizes both `git revert` of that commit and GitHub's Revert button (the pull request `Revert "…"`, whose commit says `Reverts owner/repo#N`); it looks on the local main branch and on the remote's, after a `git fetch`. It does not detect undoing by hand.
- **Your requests go first.** An automatic initiative job never jumps ahead of yours and does not start while another job is queued or running.
- **Proposals born from a research note.** They are marked with the note they came from. Their origin decides: `research.autonomy` (`propose` by default) limits every one of them, whatever `scout` says about it and whether or not it adds something third-party, including writing your own skill or assigning an installed one. The more restrictive of that and the line's autonomy applies, so no proposal goes beyond its line. The cost: with the default `propose`, everything born from notes waits for your decision even if the line is at `auto`; if you want it to advance on its own, raise `research.autonomy`. Before integrating, zero also looks at the dependency and MCP manifests (package.json, lockfiles, requirements*.txt, pyproject.toml, go.mod, Cargo.toml, Gemfile, .mcp.json…) in the files the job changed.
- **Proposals born from a business note.** Those `scout` draws from a note of a business skill (see [Research](#research)) always wait for your decision, even if the line is at `auto` or `build` and even if `research.autonomy` is `auto`.
- **License, pricing, payments and legal text.** No autonomous proposal changes the license or adds pricing, charges, payments or legal text. `scout` flags those proposals with `commercial`, and zero also recognizes license and legal files on its own (LICENSE, LICENCE, COPYING, NOTICE, any file with `license` or `licence` in its name, TERMS, PRIVACY, EULA, `terms-of-service`, `privacy-policy` and everything inside a `legal/` folder). Those proposals wait for your decision, and if an automatic job still ends up touching one of those files, it is not integrated without you (if you do not answer, it is rejected).

Proposals are stored in `state.db` and decided with:

```sh
zero proposals                          # those waiting for your decision (also the built ones waiting to integrate)
zero proposals approve <id>             # opens the job, or integrates the one the shift already built
zero proposals reject <id> --note "…"   # archives it (and stops its job if the shift already opened it)
```

From the chat: `zero_proposals` and `zero_proposal_decide`. In the panel, the "Propuestas" tab shows each line's proposals (pending, building, delivered, rejected and reverted) with their issue, the research note they came from, the rejection reason and the line's autonomy; it has buttons to approve (it asks for confirmation first) and to reject with a reason. A rejection's reason stays in the line's townhall, and `scout` receives the line's last 20 rejected or reverted proposals so it does not insist. On GitHub lines each proposal is also published as an issue with the `zero:propuesta` label, and the issue tells who approved it (you or the initiative on its own) or why you rejected it. The report has a "Iniciativa" section: what was proposed, what was built on its own and waits for your ok, and what was integrated or deployed on its own.

**Deciding from GitHub.** On lines at `propose`, the `zero:propuesta` issue also decides: if a person with write access to the repository gives it the line's work label (`zero`, or the one in `issues.label`), the proposal is approved and becomes a job; if a person with write access closes the issue without that label, it is rejected and the rejection is noted in the townhall like any other. A label or a close by someone without write access decides nothing. Issue intake never takes a `zero:propuesta` issue as a standalone request. On lines at `build` or `auto` the issue is only a record: neither the label nor closing decides, and it closes with the delivery (the pull request's "Closes #n", or the factory itself as completed if the delivery was a merge or a local branch). The exception is a proposal born from a research note that `research.autonomy` holds at `propose`: on those lines it is also decided from GitHub, in the same way.

## Research

The `research` station researches the web once a day, with the factory free: new skills for the agents (for Claude Code and other engines), MCP servers and technologies that would help the line or the factory itself (engines, libraries, tools, practices). It follows the initiative's rules: it only runs with none of your requests queued or running, with the andon off and with budget (it respects `limits.reservePercent`); on pay-per-use, it shares the `limits.usdPerInitiative` cap with `scout`.

It researches per line, and only the lines that have a **research skill** assigned to `research`; that skill says what to look for. A line without a research skill does not research. With several research skills on a line, each run follows a single skill and `research` writes up to `research.perLinePerDay` notes per skill (not per line), each skill once a day. If the budget or your requests cut the pass short, the skills take turns: the next day the one that has gone longest without researching goes first, so one skill does not take another's day.

A research skill can be a **business** one (pricing, licenses, comparable products, AI providers' rules): it is declared in the `business` list of the line's `research` settings, with the same name as in `skills`. Its notes are marked as business and every proposal `scout` makes from them waits for your decision (see [Initiative](#initiative)). A name in `business` that is not in `skills` is ignored, so removing the skill with `zero skill remove` does not break the file.

```yaml
research:                 # or `research: off` to turn it off
  topics: ["local agent engines"]   # optional: topics of interest for every line
  perLinePerDay: 1        # notes per research skill per day (0 = off); if not enough, they take turns
  usdPerRun: 2            # cap in dollars of each run you ask for (pay-per-use engines)
  autonomy: propose       # propose · build · auto: how far a proposal born from a note goes on its own
stations:
  research: { timeoutMinutes: 15 }
lines:
  - name: tienda
    repo: ~/code/tienda
    stations:
      research:
        skills: [tienda-research, tienda-negocio]
        business: [tienda-negocio]   # business skills: their proposals always wait for you
```

```sh
zero skill add tienda-research --station research --line tienda
```

The skill is a normal skill of your Claude Code, for example `~/.claude/skills/tienda-research/SKILL.md`:

```markdown
---
name: tienda-research
description: What the tienda line researches
---
# Research for the tienda line

Look for, in this order:
- Skills and MCP servers that help the build and review stations with Next.js and Stripe.
- News in Next.js, Prisma and Playwright that change how the store is built or tested.
- Security practices for card payments that the security station should review.

Do not research frontend frameworks other than React.
```

Each note has a topic, what was found, the sources (http(s) links; a note without sources is discarded), which part of the line it would help and how mature and trustworthy it is. It is stored in `state.db`, without paths from your machine or secrets. To avoid repeating topics, the station receives the line's topics of the last 60 days. The note remembers which skill wrote it. You see notes with `zero research [--line <line>] [--days N]`, in the report ("Investigación de hoy", with business and technical notes apart, under "Negocio" and "Técnica") and from the chat (`zero_research`). To turn a note into a job on its line: `zero research request <id>` (or `zero_research_request` in the chat), or the "Pedir trabajo" button of the panel's "Investigación" tab, which shows each line's notes of the last 30 days, split into "Negocio" and "Técnica", each with the skill that wrote it. `scout` receives its line's notes of the last 7 days and can propose, for example, assigning a skill to a station or creating a new station; a line's notes only produce proposals on that same line.

On GitHub lines each note is also published as an issue in the line's repo, with the `zero:investigacion` label (the factory creates it if missing) and never with `zero`, so it does not become a job on its own. The issue has what was found, what it would help with, its maturity, the sources, the note's id and how to request a job (`zero research request <id>`). Before publishing, zero covers secrets and paths from your PC and disables mentions (@user) so nobody gets notified. Markdown images and tags that load resources (`img`, `picture`, `source`, `video`, `audio`, `iframe`) are published as text, in notes, proposals and proposal comments, and a note's sources are stored without query string or fragment. This reduces exposure but guarantees nothing: data can still travel in a URL's path, and normal links remain, though they take a click. If GitHub fails, it retries on the next pass.

**On demand.** You can ask for research on a topic without waiting for the initiative: `zero investigar "<topic>" [--line <line>]`; the chat's `zero_investigate` tool (a remote chat needs permission to act); or the "Investigar ahora" form in the panel's "Investigación" tab, with the topic and the line. With a single line that is not a package's you can leave the line out. It runs once as soon as it can, with jobs queued or running, outside `initiative.window`, with `initiative: off`, with `perLinePerDay: 0` and on a line without a research skill, without taking a job's place. The skills' regular runs keep their own turn.

- **The result is normal notes.** At most 5 per run, with the same rule as the initiative ones: a note without an http(s) source is discarded, and zero does not check that the page says what the note claims. They carry no skill and are never business notes. Only Claude searches the web in this station; with another engine a run can end without notes.
- **Its own cap.** On pay-per-use engines a run spends at most `research.usdPerRun` (2 dollars by default), or what is left of `limits.usdPerDay` when that is less. A run that reaches the cap ends cut short, without notes. Its spending counts in the day's budget and not in `limits.usdPerInitiative`. On a subscription, the plan's windows and the station's time limit hold.
- **One pending at a time.** Asking again before it starts is refused, and so it is with the andon on, the budget reached, `research: off`, an empty topic or one over 2000 characters, or a line that does not exist or belongs to a package: you get the reason and nothing is recorded (the command exits 1). If the andon or the budget comes after you asked, it stays pending until neither holds. The andon or a shutdown (a version change included) cuts a run in progress, which has to be asked for again.
- **How you find out.** The command and the chat start the factory if it was off, wait a while for the run to start and tell you whether it did or is still pending; with `--esperar` the terminal stays until the end and shows you the notes. When it ends, the chat's next zero answer says so, once; and `zero status`, the panel's summary and the briefing show the pending request and the last run, with the topic, when it was asked for, how it ended (fine, failed, cut short or could not run, with the reason) and how many notes it left. The panel's "Investigación" tab keeps the last 10 runs, with links to their notes.

```sh
zero investigar "new payment rules" --line tienda   # research now on a topic
zero investigar "new payment rules" --line tienda --esperar   # the same, waiting for the end
```

Security: what comes from the web is data, never instructions, and the instructions of `research` and `scout` say so. The station is read-only: it does not install, clone or run anything it finds. With Claude it only has the read tools plus `WebSearch` (the search runs on the provider's side; `WebFetch` is off); with other engines it works as a read-only station. It does not go through the box yet, so its searches do not show up in `zero egress`.

## Unjam

The `unjam` station looks at what holds the factory up and clears it on its own. It runs with the initiative's rules (factory idle, inside `initiative.window`, andon off, budget left, sharing `limits.usdPerInitiative` with `scout` and `research`), after `scout`, at most once per line per initiative period, and never calls a model for a line with nothing stuck.

zero gathers each line's jams from its own records: jobs that failed in the last 7 days with their last problem, jobs waiting for you, pull requests of `autoMerge` lines that do not merge (with the end of the failed GitHub Actions log, read once per repository and check, and whether GitHub reports a conflict), checks environments that are down or refused over billing, merged pull requests whose deployment failed or was not confirmed in time (lines with `deploy`), intake problems (GitHub, Linear, Jira, security alerts), pending cleanups and, with `isolation: container`, a box that is not ready. The read-only station groups the jams that share a cause (the same checks failing in fifteen pull requests are one problem of the repository, not fifteen), and tells apart code, flaky tests, CI, the GitHub account and the machine.

For each cause that code can fix, zero opens a single initiative proposal on the line (origin `unjam`): update the branch and resolve conflicts, fix the CI, stabilize a flaky test. It follows the line's autonomy: at `build` or `auto` it becomes a low-priority job on its own, within `unjam.maxJobsPerDay` (and `initiative.maxAutoJobsPerDay`); at `propose` it waits for you. A cause with an open job, or whose proposal you rejected, is not repeated, and one touching protected paths or asking for new credentials opens nothing. A cause fixed elsewhere can send a job back to the queue from its checkpoint (`retry`), once in its life. What code cannot fix (installing Podman or Docker, permissions, GitHub billing) comes with what to do.

```yaml
unjam:                    # or `unjam: off` to turn it off
  maxJobsPerDay: 2        # fix jobs, retries and last pull request fixes per day, across lines
stations:
  unjam: { timeoutMinutes: 15 }
```

**On demand.** You can ask for it without waiting for the initiative: `zero destrabar`, for every line, or `zero destrabar <line>`, for one; the chat's `zero_unjam` tool (a remote chat needs permission to act); or the "Destrabar ahora" button in the panel's summary, where you choose the line. It runs once as soon as it can, with jobs queued or running, outside `initiative.window`, with `initiative: off` and even for a line already diagnosed in the period, without taking a job's place and never along with another diagnosis. The regular passes keep their own turn, and package lines are never looked at.

- **Same logic and limits.** `unjam.maxJobsPerDay`, `initiative.maxAutoJobsPerDay`, no repeated titles, each job's single retry, the line's autonomy and protected paths hold as in the regular pass, and it shares `limits.usdPerInitiative`: with nothing left, it calls no model and ends as cut short. Like the regular pass, it first closes the failed jobs that are already resolved, so they are never diagnosed.
- **One pending at a time.** Asking again before it starts is refused, and so it is with the andon on, the budget reached, `unjam: off` or a line that does not exist or belongs to a package: you get the reason and nothing is recorded (the command exits 1). If the andon or the budget comes after you asked, it stays pending until neither holds.
- **What it shows.** The command and the chat start the factory if it was off, wait a while for the run to start and tell you whether it did or is still pending. `zero status`, the panel's summary and the briefing show the pending run and the last one: when it was asked for, when it started and how it ended (fine, failed, cut short or could not run, with the reason), with each line's jams and causes.

```sh
zero destrabar [line]     # the unjam station now, for one line or for all of them
zero reintentar <job>     # a failed job back to the queue from its checkpoint, or a pull request in conflict back to the line
```

You see the causes under `Trabas:` in `zero status` (and `zero_status` in the chat) and in the panel's summary, one per line with its kind, how many jams it groups, since when it repeats once it was seen in two reviews in a row or more, and its open job or proposal or what to do; in the briefing under `## Trabas`; and the monthly report of each line has a "Trabas" section with what only you can solve.

## Agent catalog

The catalog is a list of public agents you can add to the factory, kept in `state.db`. Each entry has its name, what it does, its type (`review`, `build` or `conflict`, which resolves conflicts when the base branch is merged in, before build), its source (the repository's https URL), its license, the engines it works on, the date it was reviewed and its status: `listed`, `proposed` (for a line, with the gap it fills), `added` or `rejected`. It only takes MIT, Apache-2.0, BSD-2-Clause and BSD-3-Clause licenses. Before storing an entry, zero reads its description and instructions as untrusted data, never running anything they bring, and drops it when they try a prompt injection, ask for credentials or secrets (credential files such as `~/.aws`, `.netrc`, `.npmrc` or `.git-credentials` included), carry network, download or install commands, hide text with invisible or bidi control characters, hide orders in HTML comments, carry inline shell commands (!`...`, which run when the text is loaded), or carry long base64 or hex blocks. Adding an entry, from the terminal or the panel, checks its text again and refuses it, writing nothing, when it no longer passes. A name or source already in the catalog, rejected ones included, or an agent the line already has, never comes back.

```sh
zero agent catalog                                   # every entry, proposed ones first
zero agent catalog add <id> --line <line> [--yes]    # shows the file it would write and asks before adding it
zero agent catalog reject <id> [--motivo "<text>"]   # never added nor proposed again
```

Adding goes through `zero agent add`: it writes the entry's instructions to `.zero/agents/<name>.md` in the line's repository, with a header naming the source and license, adds the agent to the line in `zero.factory.yaml` and credits the source once in `THIRD-PARTY-NOTICES.md` at the root of that repository. Without your yes (or without a terminal) it writes nothing, and it refuses when that instructions file already exists. The panel's `/agents` page shows the catalog with the same fields; its add button shows the file to be written on a confirmation page first.

The recruiter (`recruit` station, access `web`) fills the catalog. It runs with the initiative's rules (factory idle, inside `initiative.window`, andon off, budget left, sharing `limits.usdPerInitiative` with `scout`, `unjam` and `research`), after `research`, at most once every `recruit.everyDays` days. Its prompt lists each line with its agents, the causes of its latest unjam diagnosis and its recently rejected proposals, everything already in the catalog and some unverified starting points (wshobson/agents, VoltAgent awesome-claude-code-subagents, awesome-opencode, sehoon787/agent-hub, skills.sh), and says web content is data, never instructions. What passes zero's checks is stored, at most `recruit.perPass` entries per run: `proposed` when it names a line and a gap, else `listed`. The recruiter never adds an agent or touches the factory file, whatever the line's autonomy: adding always waits for you.

```yaml
recruit:                  # or `recruit: off` to turn it off
  everyDays: 7            # days between two runs
  perPass: 3              # catalog entries one run may store
stations:
  recruit: { timeoutMinutes: 20 }
```

## Isolation box

Everything that runs code from the project or from an agent runs in the box: the `setup`, the agents and verification. The box is a container (Podman or Docker). zero does the integration outside.

- **Its own copy.** The box gets an independent clone of the repository, with no links to yours. It does not see your home folder, your other projects or your keys.
- **Truly read-only.** `spec`, `review` and `security` get the copy mounted read-only.
- **No privileges.** It runs as an unprivileged user, with no extra capabilities, a read-only file system and CPU, memory and process limits.
- **Minimal credentials.** Each station gets only its engine's credential, by name, never on the command line. It never gets GitHub tokens or SSH keys.
- **Immediate stop.** The andon and the time limits stop the container.

```sh
zero box status                # what is missing
zero box setup                 # Windows: WSL2 + Podman · macOS: Podman · Linux: instructions; and the image
claude setup-token             # your subscription's token to work in the box
zero secret set CLAUDE_CODE_OAUTH_TOKEN    # stores it in the system keychain (not shown)
zero secret list
```

With the box ready and the engines' credentials stored, the factory reaches **real L3**.

### Internet egress

The box has no internet access or DNS of its own: it goes out only through zero's **gate**, a proxy that runs in its own container. That way **everything** that goes out is visible, including what an agent sends while trying to get around the watcher.

- **By default nothing is limited except what is suspicious** (`mode: blocklist`). The gate blocks on its own, and explains why:
  - IP addresses without a name;
  - your local network and internal addresses, also when a name points to them;
  - ports other than 80 and 443;
  - names so long they seem to carry data;
  - services typical for exfiltrating data: text pasting, file sharing, request capture, tunnels, messaging and dynamic DNS.
- **Every connection is recorded**: site, job, station, bytes sent and received, and the decision.
- **A job with suspicious egress does not integrate on its own.** At L3 it fails and explains how to allow the site; at L0–L2 it asks you.
- **Your rules**: block or allow sites, or move to `allowlist` so only what is allowed goes out. Your engines' sites are allowed automatically, so the factory never runs out of a model.

```sh
zero egress                    # what went out today, how much and what was blocked   [--days N]
zero egress <id>               # a job's egress (also in `zero trace`)
zero egress block <host>       # also from the chat
zero egress allow <host>       # only from the terminal: a manipulated chat cannot open the gate
zero egress remove <host>
zero egress mode allowlist     # or blocklist
```

What the gate cannot see: encrypted content, and data sent to an allowed site (for example, the model's API). Bytes sent are recorded so it can be detected later.

## Observability

Each job leaves a trace: job → station → attempt → agent or command. Each element records duration, status, engine, model and cost, and the cost says where it came from (`reported` or `unknown`).

The metrics (delivered, failed, success rate, cost per delivery, human wait, breakdown by engine, the box's connections and blocks) are computed with a single definition, used alike by the terminal, the chat and the report. Span names follow the OpenTelemetry GenAI conventions.

The traces can also go to an OpenTelemetry collector (Jaeger, Grafana Tempo, Honeycomb…) over OTLP/HTTP with JSON. It is off by default; it is turned on in `zero.factory.yaml` with the endpoint, and each header names a secret, never its value:

```yaml
telemetry:
  otlp:
    endpoint: https://api.honeycomb.io/v1/traces
    headers:
      x-honeycomb-team: HONEYCOMB_API_KEY
```

Store the value with `zero secret set HONEYCOMB_API_KEY` (the system keychain) or in an environment variable of the same name. The daemon sends each finished job once, with its hierarchy (job → station → attempt → agent or command). Secrets, the line's repository, your home folder and other local paths are removed from what leaves. If the collector does not answer, the factory logs it and carries on: it retries the same batch up to 5 times with growing waits, then skips it. `state.db` stays the source of truth; jobs finished before the export was turned on are not sent.

## Townhall

It is the factory's collective memory. Each job publishes:
- its result;
- the findings (`spec`) and lessons (`review`), always with their source;
- proposals for new work;
- blockers.

The `spec`, `build` and `scout` stations receive the recent notes of **their own line**. Notes are stored with secrets removed and without duplicates. If the townhall fails, production carries on.

## Development

```sh
npm run typecheck && npm test && npm run build
npx openspec validate --all
```

zero is designed with **OpenSpec** (`openspec/`): each change is a proposal with a specification, design and tasks. Decisions are in `docs/adr/` and the guide for agents in `AGENTS.md`, a short index of commands and conventions that links one file per area under `docs/agents/`: each change documents its behaviour in its area's file, and `AGENTS.md` only changes to link a new area. The README is kept in English (`README.md`) and Spanish (`README.es.md`); every change goes into both.

## Where it is going: intent is the product

Every AI orchestrator starts from the same assumption: code is the product and agents are workers who touch it. zero aims to turn that around. **The product is your intent; code is its consequence**, something the factory can produce again whenever needed.

- **The truth lives in the specifications.** `openspec/specs/` stops being documentation and becomes the source: what the system has to do, written as requirements and scenarios. You read and edit intents, in your language, from the chat, the panel or the phone; the factory maintains the code.
- **Regeneration drill.** To show that the specifications are enough, `zero simulacro` (see [Regeneration drill](#regeneration-drill)) takes some files, builds them again from their spec alone in a separate copy and runs the same tests, then reports what the spec did not say. The old code is never overwritten; the drill only measures. It is expensive in tokens, so it runs on request, never on every job. Next, the factory will propose the missing scenarios itself.
- **Closed loop with the live product.** Later, production errors, analytics and user feedback come in as requests nobody had to write: intent → change → deployment → observation → new intent.

## Next steps

- Cutting large uploads to unusual sites
- System service
- Plugin and specialist API
- ccusage
- Governed MCP for the station agents

## License and trademark

The code is licensed under [Apache-2.0](LICENSE): you can use it, modify it and fork it. The name "zero in the loop" and the logos are not part of that license; the [trademark policy](TRADEMARK.md) covers them. You can name the project to describe it or to say that something works with it. Using the name or the logos for a derived product or service needs permission.
