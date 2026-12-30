# Spec Delta

## ADDED Requirements

### Requirement: Denied tools text
src/telemetry/tracer.ts MUST export one function that turns the attributes of one or more spans into the Spanish text of their denied tools: the sum of `zero.engine.denied.count`, then «herramienta negada» when the sum is 1 or «herramientas negadas» otherwise, then «: » and the distinct names of `zero.engine.denied.tools` in order of first appearance joined with ', '. It MUST return undefined when no span has a numeric count above zero, and MUST leave out «: » and the names when no names were recorded.

#### Scenario: plural
- **WHEN** the function gets one span's attributes with count 3 and tools 'Bash, WebFetch'
- **THEN** it returns '3 herramientas negadas: Bash, WebFetch'

#### Scenario: singular
- **WHEN** the function gets one span's attributes with count 1 and tools 'Bash'
- **THEN** it returns '1 herramienta negada: Bash'

#### Scenario: several spans
- **WHEN** the function gets attributes with count 2 and tools 'Bash, WebFetch', and others with count 1 and tools 'Bash'
- **THEN** it returns '3 herramientas negadas: Bash, WebFetch'

#### Scenario: no data
- **WHEN** the function gets attributes without the denied count
- **THEN** it returns undefined

#### Scenario: count without names
- **WHEN** the function gets attributes with count 2 and no tools attribute
- **THEN** it returns '2 herramientas negadas'

### Requirement: Denied tools in zero trace
`renderTrace` MUST add the denied tools text to the line of each span that carries denials, using only that span's own attributes, and MUST NOT add anything about denied tools to other lines.

#### Scenario: agent with denials
- **WHEN** renderTrace gets an agent span with cost 0.25, denied count 3 and denied tools 'Bash, WebFetch'
- **THEN** that span's line contains '$0.250 · 3 herramientas negadas: Bash, WebFetch' and its parent station's line does not contain 'negada'

#### Scenario: agent without denials
- **WHEN** renderTrace gets an agent span without denied attributes
- **THEN** the output does not contain 'negada'

### Requirement: Denied tools in the station detail of the line view
The detail of each station in the panel's production line view MUST show one line with the denied tools text built from the agent spans under the station run that detail describes, and MUST NOT show that line when none of them had denials.

#### Scenario: several calls in one station
- **WHEN** a job's spec station span has two agent spans below it, one with count 2 and tools 'Bash, WebFetch' and one with count 1 and tools 'Bash', and lineView renders productionLine
- **THEN** the spec station's details contain '3 herramientas negadas: Bash, WebFetch'

#### Scenario: other stations unaffected
- **WHEN** only the spec station's agents had denials and the job's build station also ran an agent
- **THEN** the build station's details do not contain 'negada'

#### Scenario: no denials
- **WHEN** no agent span of the job has denied attributes
- **THEN** the job's card does not contain 'negada'

### Requirement: Denied tool names are escaped in the line view
The panel MUST escape the denied tools text as HTML before writing it in the station detail.

#### Scenario: name with HTML
- **WHEN** an agent span below a station has denied count 1 and denied tools '<img src=x>'
- **THEN** the lineView output contains '1 herramienta negada: &lt;img src=x&gt;' and does not contain '<img src=x>'
