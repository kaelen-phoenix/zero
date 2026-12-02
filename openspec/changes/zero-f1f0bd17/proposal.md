# Proposal

## Why

When a pull request is blocked by failed checks, the unjam diagnosis currently sees only the end of the failed log, so it has to guess whether the failure is intermittent or the change broke something. With this change, zero itself checks how each of those checks ends at the tip of the base branch (passes, fails or still running) and adds one line per check to what unjam reads. GitHub is asked at most once per repository and base branch on each pass. If GitHub does not answer, the jam stays as it is today and a warning is written to the log.

## What Changes

- Unjam: show how each failed check ends on the base branch
- Supuesto: The proposal's example line «en la base: pasa» is in Spanish, but the unjam prompt is agent-facing and the conventions put agent instructions in English, so the line is specified in English ('on the base branch <branch>: passes').
- Supuesto: The proposal asks for a cache per repository and check name. The spec caches the whole base read per repository and base branch, which is one call to GitHub and covers every check name, so there are fewer reads than asked.
- Supuesto: The base outcome comes from the base branch's current tip, not from the commit the pull request branched from, so a check that broke on the base after the branch was cut will show 'fails'. That is the signal wanted, but it is not proof of flakiness.
- Supuesto: As in the existing withCheckLogs, a GitHub rate-limit or halt error on the base read is only logged, not rethrown. This differs from automerge's baseFailures, which rethrows GithubHalted and rate limits.
- Supuesto: The existing fake MergeApi in test/unjam.test.ts derives run numbers from 'sha<n>'. A base branch name passed to it would yield NaN runs, so the fake must be adapted carefully so the existing assertions still hold.

## Capabilities

### New Capabilities
- `night-shift`: Unjam: show how each failed check ends on the base branch

### Modified Capabilities

## Impact

Generado por zero para el trabajo f1f0bd17.
