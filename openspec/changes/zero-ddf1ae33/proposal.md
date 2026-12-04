# Proposal

## Why

Zero posts status comments on GitHub, Linear and Jira issues. Two texts in those comments are still posted exactly as they were stored: the reason a job failed and the question a job is waiting on. After this change, zero cleans both itself before posting them. Local paths on your machine are replaced with "(ruta local)". Tokens and secrets are removed. @mentions are broken so they notify nobody. Images and media tags are made inert, so opening the issue loads nothing from outside. Web links stay as they are. A very long failure reason is cut at 10,000 characters and ends with "…". The factory's fixed texts and the delivery link do not change.

## What Changes

- Clean the failure reason and the waiting question before posting them on issues
- Supuesto: The stopped comment also shows `job.reason` (through `reasonForOthers`). The request only names the failed reason and the waiting question, so the stopped branch stays unfiltered. Its reasons are usually fixed factory texts but could come from a trace.
- Supuesto: `publicText`'s path dropping cuts a line from the first non-repository absolute path to its end. A reason line that mixes a path and useful text loses the rest of that line. This is accepted, as it already is for replies.
- Supuesto: Windows drive paths outside the home folder and outside the line repositories (e.g. `D:/tmp/x`) may not be caught by `dropPaths`, which skips a `/` preceded by `:`. Tests should use `line.repo` or paths under the home folder, which `reportText`/`scrubLocal` do catch.
- Supuesto: `repos` is optional with a default of `[]` so the existing direct call in test/coord-runner.test.ts keeps compiling. A future caller that forgets to pass it still gets redaction, home-path scrubbing, broken mentions and inert media, but not removal of line repositories outside the home folder.
- Supuesto: No `log.warn` is added when something is removed, unlike `publishable` in comments.ts. The request did not ask for one.

## Capabilities

### New Capabilities

### Modified Capabilities
- `work-intake`: Clean the failure reason and the waiting question before posting them on issues

## Impact

Generado por zero para el trabajo ddf1ae33.
