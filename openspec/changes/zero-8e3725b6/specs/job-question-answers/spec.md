# Spec Delta

## Purpose

Se agrega un archivo de tests, test/answer.test.ts, que prueba directamente cómo se responde a una pregunta de un trabajo: qué permiso queda guardado al aprobar cada tipo de pregunta, cómo se acumulan las aprobaciones, qué dice el motivo al rechazar (incluido "La rama X queda disponible.") y el error al responder a un trabajo que no está esperando. No se cambia código de producción.

## ADDED Requirements

### Requirement: Approving grants the matching permission
Approving a waiting job SHALL put it in `queued`, clear its question and store the permission that matches the question kind (spec-ready sets spec, before-integrate sets integrate, integration-blocked sets retryIntegration).

#### Scenario: each simple kind
- **WHEN** a waiting job with question kind spec-ready, before-integrate or integration-blocked is approved with answerJob
- **THEN** status is queued, question is null and approvals contain spec true, integrate true or retryIntegration true respectively

### Requirement: Protected-path approvals accumulate
Approving a protected-path question SHALL append its data.paths to the protectedPaths already approved, not replace them.

#### Scenario: two approvals
- **WHEN** a job is approved for protected-path with paths ["a"] and, after being asked again, with paths ["b"]
- **THEN** approvals.protectedPaths equals ["a","b"]

### Requirement: Budget approvals accumulate
Approving a budget-exceeded question SHALL add data.extraUsd to the extraBudgetUsd already approved.

#### Scenario: two approvals
- **WHEN** a job is approved for budget-exceeded with extraUsd 1 and then 2.5
- **THEN** approvals.extraBudgetUsd equals 3.5

### Requirement: Egress sequence keeps the maximum
Approving an egress-suspicious question SHALL keep the highest data.seq seen so far in approvals.egressSeq.

#### Scenario: lower seq after higher
- **WHEN** a job is approved for egress-suspicious with seq 9 and later with seq 4
- **THEN** approvals.egressSeq equals 9

### Requirement: Rejecting stops the job and reports the kept branch
Rejecting a waiting job SHALL finalize it as `stopped` with the reason from rejectedByYou, and SHALL append "La rama X queda disponible." only when the question is integration-blocked or the job comes from the night shift AND it has a branch.

#### Scenario: integration-blocked with branch
- **WHEN** a job with branch zero/x and an integration-blocked question is rejected
- **THEN** status is stopped and reason contains "La rama zero/x queda disponible."

#### Scenario: integration-blocked without branch
- **WHEN** the same job has no branch
- **THEN** reason does not contain "queda disponible"

#### Scenario: other kind not from night shift
- **WHEN** a job with a branch and a spec-ready question from a normal source is rejected
- **THEN** reason does not contain "queda disponible"

#### Scenario: night-shift source
- **WHEN** a job with source kind night-shift, a branch and a before-integrate question is rejected
- **THEN** reason contains "queda disponible"

### Requirement: Expired rejections say they were automatic
An expired rejection (opts.expired) SHALL use the reason "Se rechazó solo: <note>." instead of the rejectedByYou text.

#### Scenario: expired
- **WHEN** answerJob is called with reject, note "venció sin respuesta" and expired true
- **THEN** reason starts with "Se rechazó solo: venció sin respuesta." and does not contain "Lo rechazaste vos"

### Requirement: Answering a job that is not waiting fails
answerJob and approveJob MUST throw an error naming the job and its status when the job is not `waiting` or has no question.

#### Scenario: queued job
- **WHEN** answerJob (approve and reject) and approveJob are called on a queued job
- **THEN** each throws an error matching /no está esperando una respuesta/ and containing the job id
