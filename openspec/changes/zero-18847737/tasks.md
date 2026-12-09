# Tasks

## 1. Etapa 1: Configuration and manifest

- [ ] 1.1 Accept string|string[] for `machine` and `machines` values and the optional `failover` block (defaults) in src/config.ts
- [ ] 1.2 Add `portable` to the manifest station in src/packages.ts and carry it into PackageStation
- [ ] 1.3 Add `pinnedMachines` keeping `pinnedMachine` compatible; reject non-portable stations with several machines as a package problem
- [ ] 1.4 Tests in test/package-machine.test.ts and test/packages.test.ts

## 2. Etapa 2: Lease, fencing and shared state protocol

- [ ] 2.1 Add stationRef, StationLease and its strict reader in src/coord/protocol.ts
- [ ] 2.2 Implement acquire, renew, takeover (CAS), release to primary, fenced recordAttempt and shared-state read/write with CAS and size limit
- [ ] 2.3 Protocol tests with memoryCoord: takeover by outage, race of two, fencing of the old epoch, when-idle return, non-listed machine, shared-state CAS

## 3. Etapa 3: Runtime: passes, runsHere, station API, routing

- [ ] 3.1 Add src/coord/stations.ts stationsPass called by coordPass while coordReady
- [ ] 3.2 Make runsHere honour the lease for lists (fail closed) and leave names unchanged
- [ ] 3.3 Give StationContext `shared` and `fence` APIs; track mid-pass for when-idle return
- [ ] 3.4 Late run with lateRunMinutes via the shared last-run mark
- [ ] 3.5 Route on-demand run/upload to the lease holder
- [ ] 3.6 Tests for passes, mid-pass, late run and routing

## 4. Etapa 4: Readiness and display

- [ ] 4.1 Publish station readiness and a `leases` capability in the heartbeat with a strict reader
- [ ] 4.2 Show holder, epoch and each backup listo/no listo plus the no-ready-backup warning in zero status, zero package list and the panel Packages tab
- [ ] 4.3 Show machines without the capability as old version and never let them take a failover station
- [ ] 4.4 Tests for format and panel output

## 5. Etapa 5: Documentation and OpenSpec

- [ ] 5.1 Document in README.md and README.es.md (Packages and Several machines) with the same structure and code blocks
- [ ] 5.2 Update docs/agents/packages.md and docs/agents/distributed.md
- [ ] 5.3 Add the OpenSpec change and run typecheck, tests and `npx openspec validate --all`
