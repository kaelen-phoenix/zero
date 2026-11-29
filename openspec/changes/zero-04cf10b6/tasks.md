# Tasks

## 1. Implementación

- [ ] 1.1 In test/helpers.ts, add and export a pure function (for example `runFailure(cmd: string, args: string[], r: Pick<SpawnSyncReturns<string>, "error" | "status" | "signal" | "stderr">): string`). It builds `${cmd} ${args.join(" ")}: ` followed by the parts that are present: the spawn error (`(r.error as NodeJS.ErrnoException).code` plus its message, or only the message), `exit <status>` (or `exit none` when status is null), `signal <signal>` when set, and the trimmed stderr when it is not empty. It never writes the word undefined.
- [ ] 1.2 Change `run` to throw `new Error(runFailure(cmd, args, r))` when `r.error` is set or `r.status !== 0`. Keep returning `r.stdout.trim()` on success. Leave the signature, `gitIn` and `gitRepo` as they are.
- [ ] 1.3 In test/helpers.test.ts, add a `describe("run")` block. A command that does not exist must give a message with ENOENT and without "undefined". A failing git command on gitRepo() must give a message with the exit status and git's stderr. A successful git command must still return the trimmed stdout. Call runFailure with a signal-killed result (status null, signal SIGKILL, stderr undefined) and check that the message names SIGKILL and has no "undefined".
- [ ] 1.4 Add an OpenSpec change under openspec/changes/ for capability test-suite-stability, with these requirements given new names, distinct from the ones in zero-579ed7a6.
- [ ] 1.5 Run `npm run typecheck`, `npx vitest run test/helpers.test.ts`, `npx openspec validate --all`, then `npm test`.
