# Proposal

## Why

The build station gets a short method in English for retries. Right now, when verify, the reviewers or a pull request's failed checks send feedback, it is told only to "address every point". With this change it will be told to treat that feedback as data, reproduce the failure first with the test or command that failed, find the cause before touching code, change one thing at a time and rerun that test, watch a new test fail before writing the code it checks, and wait for conditions instead of using fixed sleeps in tests. The aim is to spend fewer attempts per job. A test locks the wording so it does not get lost. The text is written from scratch: nothing from the outside plugin is copied or installed.

## What Changes

- Build: debugging method for retries with feedback
- Supuesto: Instructions to a model cannot be enforced: the test only checks that the wording is there, not that build follows it. Whether it saves attempts can only be seen later in the townhall digests.
- Supuesto: More text in agents/build.md makes every build prompt a little longer. The 7000-byte cap keeps that small; the current file is about 3.5 KB.
- Supuesto: Assumption: the method goes under the existing 'production-line' capability, because earlier changes to agents/build.md were specced there (zero-4ff11263, zero-621ecbc8).
- Supuesto: test/wording.test.ts does not check agents/build.md (it checks only spec, scout, research, reply, unjam and recruit), so no change is needed there. The new bullets should not address a person anyway.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Build: debugging method for retries with feedback

## Impact

Generado por zero para el trabajo 763fd718.
