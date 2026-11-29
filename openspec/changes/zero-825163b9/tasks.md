# Tasks

## 1. Etapa 1: El pull request deja de cerrar el issue en líneas con despliegue

- [x] 1.1 Add the `deploy` schema and its validation in src/config.ts, with tests.
- [x] 1.2 In src/line/runner.ts, extract closingIssue and use `Refs #N` instead of `Closes #N` when the line has deploy, with tests in intake and proposal-issues.
- [x] 1.3 In automerge.ts, skip the 'ya está en la rama base' issue comment on deploy lines, add MergeOutcome.deploy and update the formatMerge text, with tests.

## 2. Etapa 2: Pase de confirmación del despliegue

- [x] 2.1 Create src/line/deploy.ts with DeployState, DeployApi, githubDeploys and deployPass (start, confirmation by workflows/deployments/command, failure and deadline comments, closing the issue as completed, command throttling, no command output published).
- [x] 2.2 Add test/deploy.test.ts covering all scenarios with fakes.

## 3. Etapa 3: Daemon, estado, traba y documentación

- [ ] 3.1 Add the 'deploys' GithubPass and run deployPass in src/daemon.ts every INTAKE_MS, only when a line declares deploy, with a daemon test.
- [ ] 3.2 Add FactoryStatus.deploys with its lines in formatStatus and the panel summary, plus the 'deploy' jam kind in collectJams, with tests.
- [ ] 3.3 Update docs/agents/auto-merge.md, both READMEs (config example and paragraph, identical code blocks) and the OpenSpec change; run typecheck, tests and openspec validate.
