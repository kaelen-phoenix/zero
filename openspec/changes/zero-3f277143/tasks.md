# Tasks

## 1. Implementación

- [ ] 1.1 Bump @anthropic-ai/claude-agent-sdk to ^0.3.318 in package.json and update package-lock.json (npm install --package-lock-only @anthropic-ai/claude-agent-sdk@^0.3.318); run npm run typecheck since SDKResultMessage types change.
- [ ] 1.2 Add optional `credentialExpiresAt?: string` (ISO) to QuotaReport in src/engines/types.ts.
- [ ] 1.3 In src/engines/claude.ts claudeResult, read `credential_expires_at` defensively (it may be a number in seconds/ms or ISO string; accept only a valid date; no cast failures on the older type), and merge it into quota (creating {billing:'subscription', windows:[]} when none), only when present; keep refusedQuota behaviour and cut-path toEqual results unchanged.
- [ ] 1.4 In src/agent.ts quotaAttrs add the span attribute `zero.credential.expires_at` only when set.
- [ ] 1.5 In src/budget.ts read that attribute in readings() into Reading, and add to BudgetState a `sessions: {engine, expiresAt}[]` (latest per engine); keep other engines' behaviour and distributed planReadings untouched.
- [ ] 1.6 In src/format.ts add `sessionExpiryLines(b, now)` (Spanish, threshold const SESSION_WARN_DAYS = 10, uses resetTime-style date and signInHint) and call it where budgetLine is rendered in formatStatus (~line 730) and in src/panel/html.ts near line 444; use 'vos' wording per test/wording.test.ts.
- [ ] 1.7 Tests: extend test/engines-claude-timeout.test.ts style fake SDK (with and without the field, invalid value), test/budget.test.ts (attribute read, latest wins), and format/panel tests for under/over 10 days, no data, expired; update any BudgetState fixtures that need `sessions`.
- [ ] 1.8 Document in docs/agents/engines.md (budget bullet) and add an OpenSpec change under openspec/changes/ with a delta spec; run npx openspec validate --all, npm run typecheck, npm test.
