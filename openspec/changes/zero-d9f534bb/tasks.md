# Tasks

## 1. Etapa 1: Guest model, manifest declaration and CLI

- [x] 1.1 Manifest `guests` schema and LoadedPackage.guests (src/packages.ts, src/config.ts).
- [x] 1.2 src/panel/guests.ts: records stored only as hashes, create/list/revoke, scope resolution, session lookup, capped activity log that never throws.
- [x] 1.3 app.ts wrappers, formatGuests/formatGuestLog, `zero panel invitar|invitados|revocar|registro` with --solo/--parte, help text.
- [x] 1.4 Tests for the manifest, the model and the formatting.

## 2. Etapa 2: Server enforcement for guest sessions

- [x] 2.1 Login with guest keys; resolve owner/guest on every request, with no cache for guests.
- [x] 2.2 Allow-list for guests (home, in-scope tabs and downloads, logout); 403 for everything else including streams and owner POSTs; remote MCP sees guests as signed out.
- [x] 2.3 Guest menu and home page; part filtering in packageTabView/packageTabFile/tabFile.
- [x] 2.4 Log every guest request; test/panel-guests.test.ts for login, 403s, menu, part, revocation and log.

## 3. Etapa 3: Guest station runs, owner's Invitados tab and docs

- [x] 3.1 Guest run and upload of in-scope stations; `guest` stored in kv and passed to pass by onDemandPass, never on owner runs.
- [x] 3.2 Owner `/guests` tab: list, create with links shown once, revoke behind confirm=1, log page.
- [x] 3.3 Tests for station runs and the /guests tab.
- [x] 3.4 docs/agents/panel.md, docs/agents/packages.md, README.md and README.es.md.

## 4. Merge with origin/main

- [x] 4.1 Resolve the conflicts by keeping main's guest access (zero-67e0e04c) and dropping this branch's duplicate implementation and its tests (test/panel-guest-model.test.ts, the old test/panel-guests.test.ts).

## 5. Additions on top of zero-67e0e04c

- [x] 5.1 Manifest `guests.stations` and `guests.parts` (src/packages.ts, src/config.ts); category matching for parts in visibleItems/tabFile and packageTabView/packageTabFile.
- [x] 5.2 `--parte`, comma lists in `--solo`, guest id in formatGuests, revokeGuest and guestLog by id.
- [x] 5.3 test/panel-guest-parts.test.ts; docs/agents/packages.md, docs/agents/panel.md, README.md and README.es.md; spec rewritten to these additions.
