# Tasks

## 1. Implementación

- [ ] 1.1 In src/box/egress.ts add a loopback check (host `localhost`/`*.localhost`, 127.0.0.0/8, ::1, IPv4-mapped loopback) used by judgeName after the owner's block/allow lists and before suspiciousName, returning block("not-allowed", Spanish reason saying loopback of the box does not go through the gate and must be reached directly, with NO_PROXY). Keep internalAddress and judgeAddresses unchanged so resolved loopback stays suspicious.
- [ ] 1.2 Confirm in src/box/run.ts that proxyEnv sets NO_PROXY/no_proxy to localhost,127.0.0.1,::1; keep it (adjust the comment only if needed).
- [ ] 1.3 Tests in test/egress.test.ts: update the `why("::1")` expectation in 'refuses what an agent has no reason to reach' (now not-allowed) and add rule tests for 127.0.0.1, localhost, ::1, 192.168.x.x, 10.x and owner-list priority; extend the box network test to assert no_proxy lowercase.
- [ ] 1.4 Gate tests in test/egress.test.ts: start an HTTP server on 127.0.0.1, CONNECT to it through the gate with a valid pass, expect 403 and no event with rule suspicious; CONNECT 192.168.1.10 expects suspicious; name resolving to 127.0.0.1 stays suspicious.
- [ ] 1.5 Job/summary tests: L3 job with a loopback not-allowed refusal is delivered and summarizeEgress reports suspicious 0; private-IP suspicious still fails.
- [ ] 1.6 Document the behaviour in docs/agents/box-and-egress.md (loopback refused as not-allowed, not suspicious; NO_PROXY in the box) and add an OpenSpec change under openspec/changes/ with the requirements; run npm run typecheck, npm test and npx openspec validate --all.
