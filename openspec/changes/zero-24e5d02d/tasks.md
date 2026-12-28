# Tasks

## 1. Implementación

- [x] 1.1 Complete the OpenSpec change of this job under `openspec/changes/` with the capability `factory-secrets`. Use ADDED requirements with the names given here: `Assignments hide only the value` exists only in the unarchived change zero-2ed0eea4, so do not reuse or modify it.
- [x] 1.2 In src/secrets.ts, widen `ASSIGNMENT`. Drop the leading `\b` instead of adding a prefix group: the prefix then stays outside the match, is kept automatically and costs no backtracking. Suggested pattern, not yet run: `/(password|passwd|secret|token|api[_-]?key)(\\*["']\s*[:=]\s*\\*["']|\s*[:=]\s*(?:\\*["'])?)([^\s"']{8,})/gi`. The first separator branch is the quoted key, which requires a quoted value; the second is today's unquoted key, now also accepting an escaped opening quote.
- [x] 1.3 In the replacer of `redact`, when the character right after the match is a quote, take the trailing backslashes off the value with a plain loop (not a regex) and put them back after `[REDACTED]`. If fewer than 8 characters remain, return the match unchanged. If no quote follows, keep today's behaviour. Leave `PATTERNS`, `findSecret` and the 8-character minimum untouched, and update the JSDoc of `ASSIGNMENT`.
- [x] 1.4 In test/secrets.test.ts, add cases for prefixed keys, two secrets on one line, compact and indented JSON, unquoted JSON values, JSON serialised once and twice, a value ending in a backslash, 7-character values, the harmless counters and `findSecret` returning undefined. Assert exact output or the parsed JSON, and build fake credentials at run time from neutral values such as `PLAIN_VALUE`.
- [x] 1.5 In test/secrets.test.ts, add the linear-time cases with the 200,000-character texts and a 1-second limit for each call.
- [x] 1.6 Update the `src/secrets.ts` entry in docs/agents/core.md with the new forms and the quoted-value rule, keeping the strings that existing tests look for, and add a test for the new wording next to the existing documentation tests.
- [x] 1.7 Run `npm run typecheck`, `npm test` and `npx openspec validate --all`, and fix any existing test whose text is now redacted only if the new output is the intended one.
