# zero for Claude Code

This plugin connects Claude Code to [zero](https://zerointheloop.com), the open source software factory that runs on your machine. It only registers zero's MCP server: it brings no commands, agents, skills or hooks of its own.

## What it does

When the plugin is enabled, Claude Code starts the MCP server `zero` with:

```sh
npx -y zero-in-the-loop mcp
```

Through it you can ask the factory for work, follow its jobs and answer its questions from the chat. Everything else (the stations, the budget, the isolation box, the egress gate) stays in zero and works the same with any client.

## Requirements

- Node.js 22 or later.
- zero set up on the machine (`npx zero-in-the-loop setup`, or the one-step installer at https://zerointheloop.com). The MCP server reads the same factory file and ZERO_HOME as the `zero` command.

## Try it locally

From the root of the repository:

```sh
claude --plugin-dir integrations/claude-code
```

Then run `/mcp` inside Claude Code and check that `zero` is connected.

## Other ways to register it

The folder also has a `.mcp.json` that registers the MCP server `zero mcp` with the `zero` command on your `PATH`; the manifest is `.claude-plugin/plugin.json`.

1. Install zero and make `zero` available on your `PATH` (or edit `.mcp.json` to `node /path/to/zero/dist/cli.js mcp`).
2. Add this folder as a plugin, or run `zero install` to register the server directly.
3. Open a new session and ask zero for work.

## License

Apache-2.0, like the rest of zero. See `LICENSE` at the root of the repository.

## Remote session (Remote Control)

zero can keep a Claude Code Remote Control session on for the machine (`remoteSession` with `client: claude-code` in the factory file). The adapter is `src/engines/claude-remote.ts`; the exact command (`claude remote-control --name <name>`) lives only in `claudeRemoteArgs` there and is an assumption to confirm against the installed Claude Code version. It uses the login Claude Code already has (zero stores no token), never passes a permission mode that skips approvals, finds a session opened by hand and watches it without killing it, and can only check that the process is alive: the CLI offers no connection check.

Codex, OpenCode, Antigravity and Cursor have no verified equivalent, so zero says it has no adapter for them and starts nothing.

An open session gives whoever reaches it the access of the person in charge to this machine: protect the Claude account and keep the permission mode normal.
