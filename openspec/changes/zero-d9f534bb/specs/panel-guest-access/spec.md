# Spec Delta

## Purpose

Vas a poder darle a otra persona su propio link al panel, independiente de tu clave, que solo abre lo que le corresponde. Lo creás con `zero panel invitar <nombre> --solo <paquete o pestañas> [--parte <parte>]` o desde la nueva pestaña "Invitados" del panel. Un invitado ve únicamente las pestañas y formularios que ese paquete ofrece a invitados, y si le diste una parte (por ejemplo una categoría, como una marca), solo los datos de esa parte. No ve las líneas, el estado de la fábrica, los secretos, el chat remoto ni ninguna acción tuya (fundir, andon, aprobar, salidas, ajustes): todo eso le responde "sin acceso", y lo controla zero en el servidor, no el paquete. Cada paquete declara en su manifiesto qué pestañas y qué estaciones a demanda puede ofrecer a un invitado y si se pueden limitar por parte. Queda registrado todo lo que hace cada invitado (`zero panel registro <id>` y el panel), y al revocarlo (`zero panel revocar <id>` o desde el panel) su link y su sesión dejan de servir enseguida. Funciona igual por el túnel desde el celular, y nada de la base nombra un paquete en particular.

## ADDED Requirements

### Requirement: Packages declare what they offer to guests
A package manifest MAY declare `guests: { tabs, stations, parts }`: `tabs` are names of its own tabs, `stations` names of its own stations with `onDemand: true`, `parts` (default false) means a guest may be limited to one category of those tabs. A manifest whose `guests` names an unknown tab, an unknown station or a station without `onDemand` SHALL leave the package out with a problem, and a loaded package SHALL expose the declaration as `LoadedPackage.guests`.

#### Scenario: Valid declaration loads
- **WHEN** a package declares tabs `noticias` and `guests: { tabs: [noticias], parts: true }` and factoryConfig loads it
- **THEN** loadedPackages.problems is empty and the package's `guests` is `{ tabs: ['noticias'], stations: [], parts: true }`

#### Scenario: Unknown tab refused
- **WHEN** a manifest declares `guests: { tabs: [otra] }` and has no tab `otra`
- **THEN** the package is not loaded and a problem naming `otra` is listed

#### Scenario: Station without onDemand refused
- **WHEN** `guests.stations` names a station that does not declare `onDemand: true`
- **THEN** the package is not loaded and a problem is listed

### Requirement: Creating a guest access
`inviteGuest(ctx, { name, solo, part? })` SHALL create a guest with an 8-hex id, a trimmed name of 1 to 60 characters, a fresh random key independent of the panel key, and a scope resolved against a single loaded package's `guests` declaration: `solo` is `<package>` (all of its guest tabs and stations) or a comma-separated list of `<package>/<name>`, where each name is a guest tab and/or a guest station of that package. It MUST refuse with a reason, and store nothing, when the name is empty, too long or already used by an active guest, the package is not loaded or declares no `guests`, a listed name is neither a guest tab nor a guest station, the list mixes packages, or a `part` is given and the package does not declare `parts: true`.

#### Scenario: Whole package
- **WHEN** inviteGuest is called with name 'Ana' and solo 'hello' on a package whose guests offer tab noticias and station publicar
- **THEN** it returns the guest with tabs ['noticias'], stations ['publicar'] and a key, and listGuests shows Ana as active

#### Scenario: Single tab
- **WHEN** solo is 'hello/noticias'
- **THEN** the guest's scope has tabs ['noticias'] and no stations

#### Scenario: Tab not offered
- **WHEN** solo is 'hello/privada' and `privada` is a tab not listed in guests.tabs
- **THEN** it is refused with a reason naming privada and no guest is stored

#### Scenario: Part without parts
- **WHEN** part 'marca-a' is given for a package with `parts: false`
- **THEN** it is refused and no guest is stored

#### Scenario: Independent of the owner key
- **WHEN** a guest is created and then the panel key is rotated
- **THEN** the guest's key still differs from the panel key and still signs in

### Requirement: Guest keys are never stored in clear
The guest record (kv `panel-guest:<id>`) MUST hold only a SHA-256 hash of the guest's session, never the key or the cookie value; the key SHALL be shown only once, in the creation result.

#### Scenario: No key in state
- **WHEN** a guest is created
- **THEN** no kv value contains the returned key or sessionFor(key), and listGuests returns no key

### Requirement: Listing and revoking guests from the CLI
The CLI SHALL offer `zero panel invitar <nombre> --solo <alcance> [--parte <parte>]` (prints the guest's local and, when the tunnel is open, remote link once), `zero panel invitados` (name, id, scope, part, created, revoked and last activity), `zero panel revocar <id>` and `zero panel registro <id>`; an unknown or already revoked id SHALL exit with 1 and a message.

#### Scenario: Revoke unknown
- **WHEN** revokeGuest is called with an id that does not exist
- **THEN** it returns false and nothing changes

#### Scenario: Format lists scope
- **WHEN** formatGuests is given one active guest with tab noticias and part marca-a
- **THEN** the text contains the name, the id, `noticias` and `marca-a`

### Requirement: Signing in with a guest key
POST /login SHALL accept the owner key or the key of an active guest, setting the session cookie derived from the given key; a revoked or unknown key MUST get the failed login page with status 401.

#### Scenario: Guest login
- **WHEN** POST /login with a guest's key
- **THEN** the answer is 303 with a Set-Cookie of sessionFor(guestKey)

#### Scenario: Revoked key
- **WHEN** POST /login with the key of a revoked guest
- **THEN** the answer is 401

### Requirement: Guests only reach their scope
For a guest session the server MUST answer 403, without running the action, any path outside the guest's scope, including `/line`, `/requests`, `/job/*`, `/egress`, `/proposals`, `/research`, `/monitor`, `/control-room`, `/briefing`, `/report`, `/about`, `/agents`, `/remote-chat`, `/packages`, their `/events` streams and every owner POST (`/andon`, `/request`, merge, discard, answer, stop, approve, egress, catalog, unjam, research); the remote chat's routes SHALL treat a guest session as not signed in. It SHALL serve `/` as the guest's own home (their tabs and the forms of their stations), the tabs in scope, their downloads, `/logout`, and the run and upload of stations in scope.

#### Scenario: Owner page refused
- **WHEN** a guest session GETs /line, /egress and /
- **THEN** /line and /egress answer 403 and / answers 200 with the guest's home

#### Scenario: Owner action refused
- **WHEN** a guest session POSTs /andon with a same-origin form
- **THEN** the answer is 403 and the andon is not set

#### Scenario: Tab out of scope
- **WHEN** a guest scoped to hello/noticias GETs /packages/hello/otra
- **THEN** the answer is 403

#### Scenario: OAuth authorize
- **WHEN** a guest session GETs /oauth/authorize with valid parameters while the remote chat is on
- **THEN** it gets the login page, not the approval page

### Requirement: Guest pages hide the factory
A page served to a guest MUST NOT contain the owner's menu entries or links to owner pages, nor other packages' tabs; its menu SHALL list only the guest's tabs and a way to sign out.

#### Scenario: Menu limited
- **WHEN** a guest GETs an in-scope tab
- **THEN** the HTML contains the tab's href and no `href="/line"`, `href="/egress"` or `href="/packages"`, nor the href of a tab outside the scope

### Requirement: A part limits the data
When a guest has a part, the server MUST show in their tabs only items whose category equals the part, offer only that category in the filter whatever `categoria` asks, and serve a download only when an item of that part lists the file.

#### Scenario: Items filtered
- **WHEN** a guest with part 'a' GETs a tab whose data has items in categories a and b, with `?categoria=b`
- **THEN** the page shows the item of a and not the item of b

#### Scenario: Download of another part
- **WHEN** that guest GETs the download path of a file listed only by an item of category b
- **THEN** the answer is 404

### Requirement: Revoking cuts access at once
Revoking a guest MUST make the next request carrying that guest's cookie get the login page, with no cache in between.

#### Scenario: Next request
- **WHEN** a guest has a valid cookie, revokeGuest runs and the guest GETs /
- **THEN** the answer is 401 with the login page

### Requirement: Guest activity is recorded
Every request of a guest session, allowed or refused, SHALL be appended to the guest's log (kv `panel-guest-log:<id>`, newest 200 kept) with its time, method, path without query and whether it was allowed, plus the station for a run or upload; a store failure MUST be logged and never break the request. `guestLog(ctx, id)` returns it.

#### Scenario: Allowed and refused logged
- **WHEN** a guest GETs an in-scope tab and then /line
- **THEN** guestLog returns two entries, the tab allowed and /line refused

#### Scenario: Bounded
- **WHEN** a guest makes 205 requests
- **THEN** guestLog holds the newest 200

### Requirement: Guests ask runs of their stations
A guest MAY POST /packages/run and /packages/upload only for a station in their scope; the run goes through `requestStationRun`/`uploadToStation` with the same checks, and the station's `pass` SHALL get `{ onDemand: true, request?, guest: { id, name, part? } }`; a run asked by the owner MUST NOT carry `guest`. A station out of scope MUST answer 403 without asking a run.

#### Scenario: In scope
- **WHEN** a guest with station publicar and part 'a' POSTs /packages/run with station hello/publicar
- **THEN** stationOnDemandKey is set and the next on-demand pass calls pass with guest { id, name, part: 'a' }

#### Scenario: Out of scope
- **WHEN** the same guest POSTs /packages/run with station hello/otra
- **THEN** the answer is 403 and no on-demand request is stored

#### Scenario: Owner run has no guest
- **WHEN** the owner asks a run of hello/publicar after a guest's run ended
- **THEN** pass gets no `guest`

### Requirement: Managing guests from the owner's panel
The owner's panel SHALL have an "Invitados" tab at `/guests` (owner only) listing guests with scope, state and last activity, a form that creates a guest and shows its links once on the answer page (never in a redirect or query), a revoke button that only asks for confirmation until `confirm=1`, and `/guests/<id>` showing the guest's log.

#### Scenario: Create shows link once
- **WHEN** the owner POSTs /guests with name, solo and confirm
- **THEN** the answer is 200 containing a link with `#k=` and no Location header carries the key

#### Scenario: Revoke needs confirmation
- **WHEN** the owner POSTs /guests/<id>/revoke without confirm=1
- **THEN** a confirmation page is shown and the guest stays active; with confirm=1 it becomes revoked

#### Scenario: Guest cannot manage
- **WHEN** a guest session GETs /guests
- **THEN** the answer is 403
