# Spec Delta

## ADDED Requirements

### Requirement: Channel absent keeps today's behaviour
When the factory file's `selfUpdate` has no `channel`, the self-update SHALL behave exactly as before this change: off unless `enabled: true`, following the tip of `<remote>/<branch>` and showing no channel in status.

#### Scenario: No channel, enabled
- **WHEN** selfUpdate is `{ enabled: true }` and the remote branch is one fast-forward commit ahead with no `estable/*` tag
- **THEN** selfUpdateCheck prepares that tip and the state becomes `ready` with `to` equal to the tip, as today

#### Scenario: No channel, disabled
- **WHEN** selfUpdate is absent and the daemon runs its passes
- **THEN** selfUpdateCheck makes no git call and the state stays as it was

### Requirement: Channel setting is validated
The factory file's `selfUpdate.channel` MUST accept only `estable` or `ultimo`, and any other value SHALL be a config error.

#### Scenario: Valid values
- **WHEN** the config is parsed with `selfUpdate: { channel: "estable" }` or `{ channel: "ultimo" }`
- **THEN** parsing succeeds and `config.selfUpdate.channel` holds that value

#### Scenario: Invalid value
- **WHEN** the config is parsed with `selfUpdate: { channel: "beta" }`
- **THEN** parsing fails

### Requirement: Latest channel follows the branch
With `channel: ultimo` the self-update SHALL target the fetched tip of `<remote>/<branch>`, exactly as without a channel.

#### Scenario: Tip ahead of a release
- **WHEN** channel is `ultimo`, enabled, and the remote branch tip is ahead of the newest `estable/*` tag
- **THEN** the prepared `to` is the branch tip, not the tag's commit

### Requirement: Stable channel moves only to released versions
With `channel: estable` the self-update MUST target only the commit of a tag under `refs/tags/estable/` fetched from the remote. Among the tags whose commit has the install's HEAD as an ancestor, it SHALL take the newest by tag creation date, and it SHALL never target a commit that is not such a release.

#### Scenario: Newer release available
- **WHEN** channel is `estable`, enabled, HEAD is at release `estable/a`, and the remote has a newer tag `estable/b` on a descendant commit plus further untagged commits on the branch
- **THEN** the prepared `to` is the commit of `estable/b`, not the branch tip

#### Scenario: No newer release
- **WHEN** channel is `estable`, enabled, the branch moved ahead but no `estable/*` tag points to a descendant of HEAD
- **THEN** nothing is prepared and the state is `idle` with no `available` version

#### Scenario: Release behind HEAD is ignored
- **WHEN** channel is `estable` and the only `estable/*` tag points to an ancestor of HEAD
- **THEN** nothing is prepared (no downgrade)

### Requirement: Channel set with self-update off only looks
When `channel` is set and `enabled` is false, the daily check SHALL fetch and record the channel's available version without preparing it or switching, and it MUST NOT touch the install folder's files.

#### Scenario: Look only
- **WHEN** channel is `estable`, `enabled: false`, and a newer release exists
- **THEN** the state records `available` with that commit (and tag name) and stays `idle`, no npm or build step runs, and no folder is created under `<ZERO_HOME>/self-update`

### Requirement: Release command tags a merged commit
`zero liberar <commit|versión>` SHALL resolve the target in the install folder after fetching `<remote>/<branch>`. A commit-ish becomes tag `estable/<short sha>`. A version name (`v?X.Y.Z…`) that is not an existing ref names tag `estable/v<X.Y.Z…>` on the fetched branch tip. The command MUST refuse a target that is not an ancestor of the fetched branch tip or a tag name that already exists. Otherwise it SHALL create an annotated tag and push only that tag to the remote.

#### Scenario: Release a merged commit
- **WHEN** `zero liberar <sha>` runs where `<sha>` is on the remote branch
- **THEN** an annotated tag `estable/<short sha>` pointing to `<sha>` exists on the bare remote and the command prints its name

#### Scenario: Release by version name
- **WHEN** `zero liberar 1.2.0` runs and no ref `1.2.0` exists
- **THEN** tag `estable/v1.2.0` points to the fetched branch tip on the remote

#### Scenario: Unmerged commit refused
- **WHEN** the target commit is not reachable from `<remote>/<branch>`
- **THEN** the command exits non-zero with a Spanish reason and no tag is created or pushed

#### Scenario: Existing tag refused
- **WHEN** the tag name the target would get already exists locally or on the remote
- **THEN** the command exits non-zero and nothing is pushed

### Requirement: Update on request
`zero actualizar` SHALL record a self-update request (kv `self-update:demand` with the request time). The daemon's next self-update pass MUST then run a check for the configured channel (or the branch tip without a channel) right away, whether or not `enabled` is true and whether or not a check is due. It SHALL prepare the target and switch through the existing ready → switch path, and it SHALL clear the request once that check has run.

#### Scenario: Request with self-update off
- **WHEN** `enabled: false`, a newer target exists and a request is recorded
- **THEN** the next self-update pass prepares it, the state becomes `ready` and is marked as asked for, the daemon treats that ready state like an enabled one (starts no job, launches the switch when no job runs), and the request is cleared

#### Scenario: Already up to date
- **WHEN** a request is recorded and the target equals HEAD
- **THEN** the request is cleared, its outcome says it is already on the latest version of the channel, and nothing is prepared

#### Scenario: Failed commit not retried
- **WHEN** a request is recorded and the target is in the state's `failed` list
- **THEN** nothing is prepared and the request's outcome tells that this version already failed

### Requirement: Update request from chat and panel
The chat SHALL offer a `zero_self_update` tool that records the same request. Over the remote chat it MUST be held for confirmation as a delicate `RemoteAction`. The panel SHALL offer a POST `/self-update` button that records it for a signed-in session.

#### Scenario: Local chat
- **WHEN** the stdio MCP server's `zero_self_update` is called
- **THEN** kv `self-update:demand` is recorded

#### Scenario: Remote chat
- **WHEN** the remote MCP server's `zero_self_update` is called
- **THEN** a pending remote action is held, no request is recorded until it is confirmed, and confirming it records the request

#### Scenario: Panel
- **WHEN** an authenticated POST `/self-update` arrives
- **THEN** the request is recorded and the response redirects back with a Spanish flash message

### Requirement: Status shows channel, version and availability
When `channel` is set, `FactoryStatus.selfUpdate` SHALL carry the channel, the running version (`versionText`) and the available version when one was recorded. It SHALL also carry a pending request. `formatStatus` and the panel summary MUST show them in Spanish `Autoactualización:` lines.

#### Scenario: New version available
- **WHEN** channel is `estable` and the state records `available` with tag `estable/v1.2.0`
- **THEN** formatStatus contains a line with `canal estable`, the current version text and `hay una versión nueva disponible` naming `estable/v1.2.0`

#### Scenario: Up to date
- **WHEN** channel is `ultimo` and nothing is available
- **THEN** the line says the channel and that it is on the latest version

#### Scenario: Pending request
- **WHEN** a request is recorded and not yet handled
- **THEN** a line says that an update was asked for at HH:MM

### Requirement: Stable install is not reported as behind
With `channel: estable`, commits merged into the branch but not released MUST NOT make the install count as behind (`installBehind`). A stale build SHALL still count.

#### Scenario: Behind but stable
- **WHEN** channel is `estable` and the freshness record has `behind: 5` and no `staleBuild`
- **THEN** factoryStatus sets no `install` and formatStatus shows no `Instalación atrasada` line

#### Scenario: Stale build still shown
- **WHEN** channel is `estable` and the record has `staleBuild: true`
- **THEN** the `Instalación atrasada` line is shown
