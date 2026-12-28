# Tasks

## 1. Etapa 1: Codex sin configuración personal, con esfuerzo explícito y login reenviado

- [x] 1.1 Add an OpenSpec change under openspec/changes/<job id>/ (proposal.md, tasks.md, specs/agent-engines/spec.md) with the five requirements of this spec, and make `npx openspec validate --all` pass
- [x] 1.2 In src/engines/cli.ts codexInvocation, add `--ignore-user-config`, `--ignore-rules` and `-c` `model_reasoning_effort="medium"` (a named constant) for both sandbox modes; never emit `--trust`
- [x] 1.3 Add a pure exported `codexAuthStore(toml: string): string | undefined` that reads only a top-level `cli_auth_credentials_store` (before the first `[table]` header, double or single quotes, optional trailing comment) and accepts only file|keyring|auto
- [x] 1.4 Give codexInvocation an optional fourth parameter `{ authStore?: string }` that adds `-c` `cli_auth_credentials_store="<value>"`; in runCodex read `<CODEX_HOME>/config.toml` (req.env, process.env, else homedir()/.codex) with failures ignored and pass the result
- [x] 1.5 Extend test/engines.test.ts and test/codex-sandbox.test.ts: flags in every access and sandbox mode, no --trust, effort pair, prompt still last; codexAuthStore cases (top level, table, invalid value, comment); a fake-codex run (spawn mocked as in test/engines-signed-out.test.ts) with CODEX_HOME in a temp dir checking the forwarded flag
- [x] 1.6 Document the new flags, the fixed effort and the forwarded sign-in store in the Codex part of docs/agents/engines.md

## 2. Etapa 2: Versión mínima 0.169 con pausa y motor de respaldo

- [x] 2.1 Add `outdated?: string` to EngineResult in src/engines/types.ts
- [x] 2.2 In src/engines/cli.ts add an exported pure `codexVersionOk(output)`/parser (first X.Y.Z, compared numerically with CODEX_MIN_VERSION = "0.169.0") and, in runCodex before mkdtemp, run `codex --version` through runProcess with a 10 s limit; return `{ ok: false, text: "codex <v> is older than 0.169.0 ...", outdated: <v | "desconocida"> }` without exec when it does not pass; a cancelled signal still returns `codex cancelled`
- [x] 2.3 Carry it in src/agent.ts to AgentRun.outdated and the span attribute `zero.engine.outdated` (and in fakeAgents of test/helpers.ts like signed_out)
- [x] 2.4 In src/budget.ts read the latest marks like `signedOut()` does and pause the engine in engineBudget until UNKNOWN_RESET_MS after the call, with the Spanish reason `codex <v> es anterior a la versión 0.169.0 que necesita zero: actualizalo` (engine name in place of codex)
- [x] 2.5 In src/line/runner.ts engineOut, also count `run.outdated` so the station is replaced in the same attempt
- [x] 2.6 Update every fake codex spawn mock (grep test/ for the codex bin regex: engines-signed-out, engines-empty-output, codex-schema, engines-stdin, codex-sandbox and others) to answer `--version` with `codex-cli 0.169.0`, so existing tests keep passing
- [x] 2.7 Add tests: old, minimum, pre-release, unreadable and unsandboxed versions with no exec call recorded; budget pause, reason and pickEngine fallback from a marked span; a later unmarked span ends the pause; runner fallback with fake agents
- [x] 2.8 Document the version gate, the span attribute and the pause in docs/agents/engines.md
