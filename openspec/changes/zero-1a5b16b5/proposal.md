# Proposal

## Why

The night shift will stop proposing new work on a line while that line already has too many proposals waiting for your decision (10 by default). You can change that limit for the whole factory with `nightShift.maxPendingProposals`, or for one line with `lines[].nightShift.maxPendingProposals`. While the limit is reached, scout does not call the model on that line, so it spends nothing. The log says why it skipped the line. Proposals from the unjam station do not count toward the limit and are never held back by it. Once you approve or reject enough proposals to go back under the limit, scout proposes again on its next pass. The option is documented in both READMEs and in the night-shift area file.

## What Changes

- Scout pauses while a line has too many pending proposals
- Supuesto: Assumption: scoutPass marks the line as scouted for the period (kv scout:<line>) before calling scoutLine, so a line skipped by the cap is retried in the next period (the next day or window), not right after the person in charge decides. This follows the request, which puts the check inside scoutLine.
- Supuesto: Assumption: only origin 'unjam' is left out of the count. Pending proposals with origin 'performance' (from the on-demand audit) count toward the cap, but the audit itself is not gated.
- Supuesto: scoutPass still calls scoutIssues (GitHub reads) before scoutLine skips. That costs no model, but it uses some GitHub quota.
- Supuesto: Adding a defaulted field changes the parsed nightShift object, so tests that compare it with toEqual (test/config.test.ts:200) must be updated.
- Supuesto: With the default of 10, any existing test that runs scoutLine on a line with 10 or more pending proposals would stop calling the agent. None was found, but the full test suite must confirm it.

## Capabilities

### New Capabilities
- `night-shift`: Scout pauses while a line has too many pending proposals

### Modified Capabilities

## Impact

Generado por zero para el trabajo 1a5b16b5.
