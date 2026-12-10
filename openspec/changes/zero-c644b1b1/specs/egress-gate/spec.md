# Spec Delta

## ADDED Requirements

### Requirement: Loopback refusal is not suspicious
The gate MUST still refuse a connection whose destination is loopback (localhost, *.localhost, 127.0.0.0/8, ::1, IPv4-mapped 127.x) when the destination is not in the allow list, but it SHALL record it with rule `not-allowed` and never `suspicious`.

#### Scenario: loopback IP by name rule
- **WHEN** judgeName is called with host 127.0.0.1 and port 40395 under a blocklist policy
- **THEN** the verdict is allowed:false with rule `not-allowed`

#### Scenario: localhost and ::1
- **WHEN** judgeName is called with localhost:33737 and with ::1:43627
- **THEN** both are refused with rule `not-allowed`, not `suspicious`

#### Scenario: owner lists keep priority
- **WHEN** 127.0.0.1 is in the owner's block list, or in the allow list
- **THEN** the verdict is `listed` for the block list and allowed for the allow list, as before

### Requirement: Real internal networks stay suspicious
The gate SHALL keep refusing private, link-local, cloud-metadata and other reserved addresses (e.g. 192.168.1.10, 10.0.0.5, 169.254.169.254) with rule `suspicious`, both as a literal destination and as the resolved address of a name; a public name that resolves to loopback MUST also remain `suspicious`.

#### Scenario: literal private IP
- **WHEN** judgeName is called with 192.168.1.10:8080
- **THEN** the verdict has rule `suspicious` and a reason mentioning red local

#### Scenario: name resolving to LAN or loopback
- **WHEN** the gate receives CONNECT printer.example:443 and the lookup returns 192.168.1.10, or evil.example:443 returning 127.0.0.1
- **THEN** the response is 403 with X-Zero-Rule suspicious and the recorded event has rule suspicious

### Requirement: Job is not stopped by loopback refusals
A job whose only gate refusals are loopback destinations MUST NOT be failed or asked about by the egress stop, and the egress summary SHALL NOT count them as suspicious.

#### Scenario: L3 job delivers
- **WHEN** an L3 job finishes with a recorded refusal for 127.0.0.1:<ephemeral port> with rule not-allowed
- **THEN** the job status is delivered

#### Scenario: summary count
- **WHEN** summarizeEgress is given that refused loopback event
- **THEN** suspicious is 0 and blocked is 1

#### Scenario: private IP still stops
- **WHEN** an L3 job has a refusal for 192.168.1.10 with rule suspicious
- **THEN** the job fails naming zero egress allow

### Requirement: Box keeps loopback out of the proxy
The box run arguments MUST set NO_PROXY and no_proxy to `localhost,127.0.0.1,::1` whenever the gate is active.

#### Scenario: env present
- **WHEN** boxRunArgs is called with an egress spec
- **THEN** the arguments contain -e NO_PROXY=localhost,127.0.0.1,::1 and -e no_proxy=localhost,127.0.0.1,::1

### Requirement: Local server in an active-gate job
A local server on 127.0.0.1 started by a job's own tests under an active gate SHALL cause no `suspicious` record, whether the client bypasses the proxy or is sent through it.

#### Scenario: through the gate
- **WHEN** a test starts an HTTP server on 127.0.0.1 and a client sends CONNECT 127.0.0.1:<port> to the real gate with a valid pass under a blocklist policy
- **THEN** the answer is 403, and the gate's events contain no entry with rule suspicious (the entry is not-allowed)

#### Scenario: private IP in same run
- **WHEN** the same gate then receives CONNECT 192.168.1.10:80
- **THEN** the answer is 403 with rule suspicious
