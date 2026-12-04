# Spec Delta

## ADDED Requirements

### Requirement: The failure reason is cleaned before it is posted
When `report()` builds the comment for a `failed` job, zero MUST pass `job.reason` through `publicText(text, repos)` with the repositories of every line (`ctx.config.lines.map(l => l.repo)`), then through `inertMedia` as the last cleaning step, before quoting it with `quote`. Local paths and secrets that `redact` recognises SHALL NOT reach the issue.

#### Scenario: Reason with a local path and a token
- **WHEN** a GitHub issue's job is finalized as `failed` with a reason that contains `line.repo` followed by a file (e.g. `${line.repo}/src/a.ts`) and a fake `ghp_` token (`ghp_` + `a1B2c3D4e5`×4), and `pollIssues` runs
- **THEN** the last comment on the issue contains `no se pudo completar:`, does not contain `line.repo` (with either slash style) or the token, and contains `(ruta local)`

### Requirement: Mentions in the reason and the question do not notify
Every @mention in `job.reason` (failed) and in `job.question.text` (waiting) MUST be posted broken (`@` followed by a zero-width space), so the comment notifies nobody.

#### Scenario: Failed reason mentions a third party
- **WHEN** a job fails with reason `Avisale a @someone`, and `pollIssues` runs
- **THEN** the posted comment does not contain `@someone` and does contain `@​someone`

#### Scenario: Waiting question mentions a third party
- **WHEN** `askOwner` sets a question whose text contains `@someone` on an issue's job, and `pollIssues` runs
- **THEN** the posted comment contains `necesita tu respuesta`, does not contain `@someone`, and does contain `@​someone`

### Requirement: Remote media in the reason and the question is inert
`job.reason` and `job.question.text` MUST go through `inertMedia` after `publicText`, so neither Markdown images nor resource tags (`img`, `video`, `iframe`…) in them load anything when the issue is opened.

#### Scenario: Failed reason carries an external image
- **WHEN** a job fails with a reason that contains `![](https://evil.example/?d=secreto)` and `<img src="https://evil.example/x">`, and `pollIssues` runs
- **THEN** the posted comment contains `!\[` and `&lt;img`, and contains no unescaped `![` and no `<img`

#### Scenario: Waiting question carries an external image
- **WHEN** a waiting job's question text contains `![](https://evil.example/q.png)`, and `pollIssues` runs
- **THEN** the posted comment contains `!\[` and no unescaped `![`

### Requirement: Web links and the factory's fixed text stay unchanged
Cleaning MUST leave http(s) addresses in the reason and the question intact. The factory's fixed texts (headers, reply instructions, `zero approve` hint, timeout sentence, re-label hint) and the delivered comment MUST stay as they are today.

#### Scenario: Reason with a web link
- **WHEN** a job fails with reason `ver https://github.com/kaelen/demo/actions/runs/1 para el detalle`
- **THEN** the posted comment contains `https://github.com/kaelen/demo/actions/runs/1` unchanged

#### Scenario: Clean reason posted as before
- **WHEN** a job fails with reason `no compila`
- **THEN** the posted comment matches `/no se pudo completar:\n\n> no compila/` and ends with `Para volver a pedirlo, sacale y volvele a poner la etiqueta.`

#### Scenario: Clean question posted as before
- **WHEN** a waiting job's question is `¿Lo integro?`
- **THEN** the posted comment contains `> ¿Lo integro?` and the unchanged reply instructions with `zero approve <id>`

### Requirement: Length cap on the failure reason
Zero MUST clip the cleaned failure reason to a fixed maximum of 10,000 characters set in code, plus a trailing `…` when it is clipped, before quoting it.

#### Scenario: Very long reason
- **WHEN** a job fails with a reason of 50,000 characters without newlines
- **THEN** the quoted reason in the posted comment is at most 10,001 characters long (excluding the `> ` prefix) and ends with `…`

### Requirement: Linear and Jira get the same cleaning
The Linear (`reportLinearIssues`) and Jira (`reportIssues` in jira.ts) callers of `report()` MUST pass the repositories of every line from `ctx.config.lines`, so their status comments are cleaned the same way as GitHub's.

#### Scenario: Jira failed job with a local path
- **WHEN** a Jira-sourced job fails with a reason that contains `line.repo` and an @mention, and the Jira poll runs with a fake Jira API
- **THEN** the comment posted to Jira does not contain `line.repo` and its mention is broken

#### Scenario: Linear failed job with a local path
- **WHEN** a Linear-sourced job fails with a reason that contains `line.repo`, and the Linear poll runs with a fake Linear API
- **THEN** the comment posted to Linear does not contain `line.repo` and contains `(ruta local)`
