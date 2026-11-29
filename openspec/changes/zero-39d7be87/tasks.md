# Tasks

## 1. Etapa 1: Channel setting and target resolution

- [x] 1.1 Create openspec/changes/zero-39d7be87 with proposal.md, tasks.md and specs/factory-daemon/spec.md covering every requirement. Before naming requirements, grep the unarchived changes for duplicate names.
- [x] 1.2 src/config.ts: add `channel: z.enum(["estable", "ultimo"]).optional()` to the strict selfUpdate object.
- [x] 1.3 src/self-update.ts: export `RELEASE_PREFIX = "estable/"`. In selfUpdateCheck, `ultimo` or no channel keeps the FETCH_HEAD tip. For `estable`, fetch `+refs/tags/estable/*:refs/tags/estable/*` along with the branch, list tags with `for-each-ref --sort=-creatordate` (peeled commit) and pick the first whose commit has HEAD as an ancestor and differs from HEAD; with none, save idle without `available`.
- [x] 1.4 Add `available?: { commit, tag? }` to SelfUpdateState, recorded whenever the target differs from HEAD and cleared when up to date.
- [x] 1.5 When `channel` is set and `enabled` is false, run the daily check in look-only mode: record `available` and return before prepare. In src/daemon.ts checkSelfUpdate, allow the pass when `enabled || channel`, without changing anything when channel is absent.
- [x] 1.6 Tests in test/self-update.test.ts or a new test/self-update-channel.test.ts: no-channel unchanged; `ultimo` takes the tip; `estable` takes the newest descendant tag and ignores untagged commits and older tags; look-only records `available` without npm/build calls and without folders.

## 2. Etapa 2: zero liberar

- [ ] 2.1 app.ts: `releaseVersion(ctx, target, deps?: { git, install })` returns `{ ok, text, tag? }`. Fetch `<remote>/<branch>` (branch from the config or the checked-out one). Resolve the target with `rev-parse --verify <t>^{commit}`, or for a version name `v?\d+\.\d+\.\d+[\w.-]*` that is not a ref, use FETCH_HEAD and name the tag `estable/v<x.y.z>`; a commit gets `estable/<short sha>`. Refuse a target that is not `merge-base --is-ancestor` of FETCH_HEAD, and a tag that exists locally or via `ls-remote --tags`. Then `git tag -a <name> <sha> -m "zero liberar"` and `git push <remote> refs/tags/<name>`. Every message is in Spanish.
- [ ] 2.2 cli.ts: `case "liberar"` calls releaseVersion on the install folder, prints the text and exits 1 on refusal. Add it to the help text if one exists.
- [ ] 2.3 Tests with a temp repo plus a bare remote: releasing a merged commit pushes the annotated tag; a version name tags the tip; an unmerged commit and an existing tag are refused with nothing pushed.

## 3. Etapa 3: Update on request: CLI, daemon, chat and panel

- [ ] 3.1 src/self-update.ts: `SELF_UPDATE_DEMAND_KEY = "self-update:demand"` holding `{ requestedAt, outcome?, answeredAt? }`, plus `requestSelfUpdate(store, at)` and a reader. Store failures are logged, never thrown.
- [ ] 3.2 selfUpdateCheck: a pending request (no `answeredAt`) makes the check due, bypasses the `enabled` gate and the look-only mode, and records `onDemand: true` on a `ready` state. Every return path (up to date, failed commit, problem, prepared) writes `answeredAt` plus a Spanish outcome.
- [ ] 3.3 src/daemon.ts: run checkSelfUpdate when a request is pending even with `enabled: false`. `selfReady` also accepts a ready state with `onDemand` (keep the once/launchSwitch rule).
- [ ] 3.4 app.ts `selfUpdateRequest(ctx)` wraps requestSelfUpdate with a Spanish text. cli.ts gets `case "actualizar"`.
- [ ] 3.5 src/mcp/server.ts: add a `zero_self_update` tool (not in READ_TOOLS) that goes through `delicate`. Add `{ tool: "zero_self_update"; args: {} }` to RemoteAction with a describeRemoteAction text (`actualizar zero a la última versión del canal`) and its case in confirmRemoteAction.
- [ ] 3.6 src/panel/server.ts: POST `/self-update` records the request and goes back with a flash. src/panel/html.ts gets an `Actualizar ahora` form in the summary next to the Autoactualización lines (escaped, with the existing CSRF/form pattern).
- [ ] 3.7 Tests: a request with `enabled: false` prepares, marks ready and is answered; up to date and failed commit are answered without preparing; daemon selfReady honours onDemand (with the existing fake launchSwitch); the remote MCP holds the action and the local one records it; panel POST records it.

## 4. Etapa 4: Status, freshness and documentation

- [ ] 4.1 app.ts SelfUpdateStatus: add `channel`, `version` (versionText of the install folder, injectable for tests), `available` and `requested` (pending request time). selfUpdateStatus also returns them when `channel` is set or a request is pending, and stays unchanged when channel is absent.
- [ ] 4.2 src/format.ts selfUpdateLines: add a first line `Autoactualización: canal <estable|último> · <version> · <hay una versión nueva disponible: <tag or short commit> | al día>`, plus `actualización pedida a las HH:MM` while a request is pending. The panel reuses selfUpdateLines.
- [ ] 4.3 Stable install not behind: on the stable channel, the place where factoryStatus decides `install` (and the briefing's section) counts only staleBuild. Change only that call site or pass the channel in, and keep install-freshness's own record intact.
- [ ] 4.4 docs/agents/self-update.md: describe the channel, the release tags, zero liberar, zero actualizar, the chat tool, the panel route and the status lines. Update README.md and README.es.md together only if they list self-update or commands (test/docs.test.ts checks parity), and keep test/wording.test.ts passing.
- [ ] 4.5 Tests for formatStatus lines (available, up to date, pending request) and for installBehind being ignored on stable. Run `npm run typecheck`, `npm test` and `npx openspec validate --all`.
