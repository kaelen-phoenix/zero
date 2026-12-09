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

## License

Apache-2.0, like the rest of zero. See `LICENSE` at the root of the repository.
