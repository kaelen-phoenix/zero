# Proposal

## Why

Cualquier estación de cualquier paquete podrá tener una lista ordenada de máquinas en el archivo de la fábrica. Corre solo en la primera que está viva y, si esa se cae, la toma la siguiente. Una máquina que se creía caída pero sigue viva no puede actuar en paralelo, porque cada efecto externo se frena si su época quedó vieja. Las estaciones comparten un estado chico a través de la coordinación. Solo las estaciones que el paquete declara `portable: true` aceptan una lista de varias máquinas. `zero status`, `zero package list` y el panel muestran dónde corre cada estación, su época y si cada respaldo está listo, y avisan cuando una estación con failover no tiene respaldo listo. Los pedidos a demanda se encaminan a la máquina que tiene la concesión. Sin listas todo funciona como hoy.

## What Changes

- Failover de estaciones de paquetes entre máquinas
- Supuesto: Large change; delivered in 5 stages, each leaving tests green.
- Supuesto: Git refs cannot have `stations/<pkg>/<station>` and a child ref under it (directory/file clash), so attempts and shared state go under a sibling prefix such as `stationstate/<pkg>/<station>/...`; the spec asks only that the lease live at `stations/<package>/<station>`.
- Supuesto: `portable` is a new optional manifest key under interface 1; an older zero with strict manifests will reject a package that declares it, which is the safe direction (an old package or old zero never duplicates a station). Likewise an old zero rejects list values in `machines` (its schema is string only), so it cannot take the station; the readiness field makes this visible on new versions.
- Supuesto: Fencing is only as strong as the station calling the fence API before each effect; zero enforces the epoch check on the API but cannot see effects a module does without calling it. The docs must say so.
- Supuesto: With the coordination unreachable the holder cannot renew, so it fails closed: the station stops, then another machine takes over after takeoverMinutes. Clock skew between machines affects the takeover timing; the lease uses the record's own `at` against the reader's clock like claims do.
- Supuesto: `takeoverMinutes` default is `distributed.leaseMinutes`; when `distributed` is off, a list in `machines` is a package problem (failover needs the coordination).
- Supuesto: Late-run slots depend on the shared last-run mark kept by the station through the shared-state API; zero marks scheduled slots itself so modules need not.
- Supuesto: Interpretation: `machine` as a list applies to all stations of the entry, and `machines.<station>` wins over it as today.

## Capabilities

### New Capabilities
- `package-station-failover`: Failover de estaciones de paquetes entre máquinas

### Modified Capabilities

## Impact

Generado por zero para el trabajo 18847737.
