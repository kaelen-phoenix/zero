# Spec Delta

## Purpose

Cualquier estación de cualquier paquete podrá tener una lista ordenada de máquinas en el archivo de la fábrica. Corre solo en la primera que está viva y, si esa se cae, la toma la siguiente. Una máquina que se creía caída pero sigue viva no puede actuar en paralelo, porque cada efecto externo se frena si su época quedó vieja. Las estaciones comparten un estado chico a través de la coordinación. Solo las estaciones que el paquete declara `portable: true` aceptan una lista de varias máquinas. `zero status`, `zero package list` y el panel muestran dónde corre cada estación, su época y si cada respaldo está listo, y avisan cuando una estación con failover no tiene respaldo listo. Los pedidos a demanda se encaminan a la máquina que tiene la concesión. Sin listas todo funciona como hoy.

## ADDED Requirements

### Requirement: Lists in the factory file
The factory file MUST accept, per package entry, `machines.<station>` as either a single machine name (pinned, as today) or an ordered list of names, and `machine` as either a name or a list. The optional `failover` block (`takeoverMinutes`, `returnToPrimary` when-idle|never, `lateRunMinutes`) SHALL take defaults `distributed.leaseMinutes`, `when-idle` and 60. No station name SHALL appear in the code.

#### Scenario: string stays pinned
- **WHEN** the entry has `machines: {a: m1}`
- **THEN** the config parses and pinnedMachine behaves exactly as before

#### Scenario: list parses
- **WHEN** the entry has `machines: {a: [m1, m2]}` and a `failover` block
- **THEN** the config parses with the order kept and the failover defaults filled in

#### Scenario: bad failover
- **WHEN** `returnToPrimary: sometimes` or an empty list is given
- **THEN** the factory file is rejected with a message naming the key

### Requirement: Portable opt-in
The manifest station MUST accept an optional `portable: true` (default false, interface stays 1). A station that is not portable and whose entry lists more than one machine MUST be refused as a package problem naming the station, so the package shows the problem and none of its stations runs duplicated.

#### Scenario: non-portable list rejected
- **WHEN** a station without `portable` has two machines in `machines`
- **THEN** loadPackages reports a problem naming the station and the package's stations stay out

#### Scenario: portable list accepted
- **WHEN** the station has `portable: true`
- **THEN** it loads with its list

#### Scenario: single name unaffected
- **WHEN** a non-portable station has a single machine name
- **THEN** it loads and stays pinned

### Requirement: Station lease
The coordination repository SHALL hold a lease per station at ref `stations/<package>/<station>` with the holder machine and an epoch that rises on every change of holder. The holder SHALL renew it with its heartbeat. Another machine of the list MUST take it only when the holder has not beat for `takeoverMinutes`, by a conditional write (compare-and-swap from the tip read), so that if two take it at once exactly one wins.

#### Scenario: takeover after outage
- **WHEN** the primary's lease is older than takeoverMinutes and the backup runs the lease pass
- **THEN** the backup holds it with epoch+1

#### Scenario: no takeover while alive
- **WHEN** the holder renewed within takeoverMinutes
- **THEN** the backup does not take it

#### Scenario: race of two takes
- **WHEN** two backups try to take the same expired lease with the same tip
- **THEN** exactly one succeeds and the other gets a conflict and does not run

#### Scenario: only listed machines
- **WHEN** a machine not in the list runs the pass
- **THEN** it never takes the lease

### Requirement: Epoch fencing
Zero MUST give stations an API to record an attempt in the coordination with their epoch before each external effect. If the epoch is no longer the current one the write MUST fail and the station MUST abort before the effect, so a machine believed down but still alive never acts in parallel.

#### Scenario: old epoch refused
- **WHEN** a station holding epoch 1 records an attempt after another machine took epoch 2
- **THEN** the call rejects and no effect happens

#### Scenario: current epoch accepted
- **WHEN** the holder records an attempt with the current epoch
- **THEN** the attempt is stored and the call resolves

#### Scenario: unreachable coordination
- **WHEN** the coordination cannot be reached
- **THEN** the call rejects (fails closed)

### Requirement: Shared state API
Station modules SHALL receive in their context a small shared-state API over the coordination (read, write by compare-and-swap, for records, last-run marks and attempt journals), scoped per package and station and size-limited; local state SHALL keep existing. The API MUST refuse writes from a machine that does not hold the lease of a failover station.

#### Scenario: cas write
- **WHEN** two writers update the same key from the same version
- **THEN** one succeeds and the other gets a conflict

#### Scenario: size limit
- **WHEN** a value over the limit is written
- **THEN** it is refused

#### Scenario: non-holder write
- **WHEN** a machine without the lease writes
- **THEN** it is refused

### Requirement: Return to the primary
With `returnToPrimary: when-idle` the primary SHALL regain the lease only when the station is not in the middle of a pass; it MUST never take it mid-pass. With `never` it SHALL not regain it while the current holder is alive.

#### Scenario: waits until idle
- **WHEN** the primary is back and the backup's pass is running
- **THEN** the lease stays with the backup until the pass ends, then returns to the primary with epoch+1

#### Scenario: never mode
- **WHEN** returnToPrimary is never and the backup is alive
- **THEN** the primary does not take it back

### Requirement: Late run
A scheduled pass missed during the handover SHALL run late on the new holder if it is within `lateRunMinutes` of its time, and SHALL be skipped otherwise.

#### Scenario: within margin
- **WHEN** the new holder takes over 20 minutes after a 09:00 slot with lateRunMinutes 60
- **THEN** the 09:00 pass runs once

#### Scenario: outside margin
- **WHEN** the takeover happens 90 minutes after the slot
- **THEN** that slot is skipped

#### Scenario: no double run
- **WHEN** the slot already ran on the old holder (shared last-run mark)
- **THEN** it does not run again

### Requirement: Run only where the lease is
A station with a list of machines MUST run (through `runTurn`, the pass kinds and on-demand requests) only on the machine that holds its lease, and a machine whose lease check fails or is unreachable MUST not run it. On-demand requests (`zero package run`/`upload`) from any machine SHALL be routed to the holder.

#### Scenario: backup idle
- **WHEN** the backup is alive and the primary holds the lease
- **THEN** the backup's passes skip the station

#### Scenario: on-demand routing
- **WHEN** `zero package run` is invoked on a machine that is not the holder
- **THEN** the request is sent to the holder and not run locally

### Requirement: Backup readiness
Each machine of a list SHALL publish in its heartbeat whether it can run each station (declared secrets present, package installed with allow-code, package version). `zero status`, the panel's Packages tab and `zero package list` MUST show per station where it runs, the epoch and each backup as `listo` or `no listo (falta NOMBRE)`, and warn when a failover station has no ready backup.

#### Scenario: missing secret
- **WHEN** a backup lacks INSTAGRAM_ACCESS_TOKEN
- **THEN** the listing shows `no listo (falta INSTAGRAM_ACCESS_TOKEN)`

#### Scenario: warning
- **WHEN** no backup is ready
- **THEN** status, package list and panel show a warning for that station

#### Scenario: old machine
- **WHEN** a machine of the list publishes no lease capability
- **THEN** it is shown as old version and never takes a failover station

### Requirement: Compatibility
Without lists everything SHALL behave as before, and a machine whose version does not understand leases MUST NOT take a failover station.

#### Scenario: no lists
- **WHEN** all `machines` values are names
- **THEN** no lease ref is read or written and runsHere behaves as before

### Requirement: Documentation
README.md and README.es.md MUST document the feature under Packages and Several machines with the same structure and code blocks, and docs/agents/packages.md and distributed.md MUST describe it.

#### Scenario: docs test
- **WHEN** test/docs.test.ts and test/wording.test.ts run
- **THEN** they pass
