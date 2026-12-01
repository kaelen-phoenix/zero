# Spec Delta

The panel's guest access itself (sign-in with a guest key, deny by default, the guest's own menu and home, scoped data and downloads, guest runs and uploads, immediate revocation, the activity log and the owner's `/guests` tab) is specified by change `zero-67e0e04c` (capability `control-panel`), which main already ships for the same request. This change adds to it what this request asked and that one does not cover.

## ADDED Requirements

### Requirement: Packages offer whole stations to guests
A package manifest's `guests` MAY list `stations`: names of its own stations with `onDemand: true`, each offered whole. Each SHALL be added to `guests.run`, and to `guests.upload` when the station declares `uploads`, and the list SHALL be kept as `LoadedPackage.guests.stations`. A name that is not a station of the package, repeats, or names a station without `onDemand` MUST leave the package out with a problem naming it.

#### Scenario: Station offered whole
- **WHEN** a package declares `guests: { tabs: [noticias], stations: [publicar] }` and `publicar` has `onDemand: true` and `uploads`
- **THEN** its `guests` is `{ tabs: ['noticias'], stations: ['publicar'], run: ['publicar'], upload: ['publicar'] }`

#### Scenario: Station without onDemand refused
- **WHEN** `guests.stations` names a station that does not declare `onDemand: true`
- **THEN** the package is not loaded and a problem naming the station is listed

#### Scenario: Unknown tab refused
- **WHEN** a manifest declares `guests: { tabs: [otra] }` and has no tab `otra`
- **THEN** the package is not loaded and a problem naming `otra` is listed

### Requirement: Packages may divide guests by part
A manifest's `guests` MAY declare `parts: true` (default false): a guest's scope values are then categories of the tabs' items. Such a package SHALL load with `guests.parts` true and the scope `parte`, and `scope` and `parts` together MUST leave the package out. For a guest limited to some parts, `packageTabView` SHALL show only the items whose `category` is one of them, offer only those categories in the filter whatever category is asked, and `packageTabFile` SHALL serve a file only when an item of those parts lists it.

#### Scenario: Valid declaration loads
- **WHEN** a package declares tabs `noticias` and `guests: { tabs: [noticias], parts: true }`
- **THEN** loadedPackages.problems is empty and its `guests` has tabs ['noticias'] and parts true

#### Scenario: Items filtered
- **WHEN** a guest limited to part 'a' sees a tab whose data has items in categories a and b, asking category b
- **THEN** no item is shown, the filter offers only a, and without a category only the item of a is shown

#### Scenario: Download of another part
- **WHEN** that guest asks for a file listed only by an item of category b
- **THEN** no file is served

#### Scenario: Part without parts
- **WHEN** a part is given for a package that declares no parts nor scope
- **THEN** the invitation is refused and no guest is stored

### Requirement: Inviting with lists and parts
`zero panel invitar` SHALL accept `--parte <parte>` as the same as `--alcance <valor>`, and each `--solo` MAY be a comma-separated list of `<package>` or `<package>/<name>`; a name the package does not offer to guests MUST be refused with a reason naming it, storing nothing.

#### Scenario: Comma list and part
- **WHEN** inviteGuest is called with only ['hello/noticias,hello/publicar'] and the value 'marca-a' on a package with parts
- **THEN** the guest is created with that part and formatGuests shows its name, id, `noticias` and `marca-a`

#### Scenario: Tab not offered
- **WHEN** only is ['hello/privada'] and `privada` is a tab not listed in guests.tabs
- **THEN** it is refused with a reason naming privada and no guest is stored

### Requirement: Guests by their id
`zero panel invitados` SHALL show each guest's id, and `revokeGuest` and `guestLog` SHALL accept a guest's id as well as their name; an unknown or already revoked id MUST change nothing and report failure.

#### Scenario: Revoke by id
- **WHEN** revokeGuest is called with an active guest's id
- **THEN** the guest is no longer listed, and a second call with the same id fails

#### Scenario: Revoke unknown
- **WHEN** revokeGuest is called with an id that does not exist
- **THEN** it fails and the guests stay as they were

#### Scenario: Log by id
- **WHEN** a guest was invited and revoked and guestLog is called with their id
- **THEN** it returns the revocation and the invitation, newest first
