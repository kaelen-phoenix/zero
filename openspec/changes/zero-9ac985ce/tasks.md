# Tasks

## 1. Etapa 1: Config, generic supervisor and Claude Code adapter

- [ ] 1.1 Add the openspec change under openspec/changes/ (capability remote-session) and run `npx openspec validate --all`.
- [ ] 1.2 Add `remoteSession` to the schema in src/config.ts (strict, optional, permissionMode refinement rejecting bypass values, checkMinutes default 5).
- [ ] 1.3 Create src/remote-session/ with the `RemoteClient` interface, the registry (claude-code supported; codex, opencode and others declared unsupported with a clear Spanish message), pure supervisor logic (`remoteSessionPass`: due check, adopt, start, backoff, cap, stuck with reason) and kv state `remote-session:state` (no secrets).
- [ ] 1.4 Create the Claude Code adapter in src/engines/ and document it in integrations/claude-code/README.md, keeping the exact command isolated in one place.
- [ ] 1.5 Write tests with a simulated client: start, drop, restart, backoff, cap and stuck, existing session adopted, bypass mode refused, no secrets in state.

## 2. Etapa 2: Daemon, commands, visibility and setup

- [ ] 2.1 Wire a daemon pass in src/daemon.ts (skipped in `once` runs unless injected, never throws), stop the child on shutdown, start on boot.
- [ ] 2.2 Add shared operations in src/app.ts, the `zero remoto on|off|status` command in src/cli.ts and an MCP tool in src/mcp/server.ts.
- [ ] 2.3 Show the state in `zero status`, the briefing (stuck as a jam) and the panel, with the lid and sleep warnings.
- [ ] 2.4 Add the option to src/setup.ts (default no).
- [ ] 2.5 Test the daemon pass, CLI, MCP tool, status/briefing output and setup.

## 3. Etapa 3: Machines, failover and documentation

- [x] 3.1 Add the machine gate and, with `failover` plus `distributed`, the lease through stationLeasePass, fail closed, and stop the session when the lease is lost.
- [x] 3.2 Test: another machine, one holder among two, takeover, coordination unreachable.
- [x] 3.3 Document in docs/agents and in README.es.md and README.md (same structure and code blocks), including the risk of an open session; run typecheck and the tests.
