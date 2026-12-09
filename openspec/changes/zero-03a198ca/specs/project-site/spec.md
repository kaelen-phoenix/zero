# Spec Delta

## ADDED Requirements

### Requirement: First screen of the README
README.md and README.es.md MUST open, within the first 30 lines after the language link and before any other section, with the one-line definition ('a lights-out software factory that runs on your machine and ships PRs while you're away' and its Spanish equivalent), a sentence contrasting zero with tools that improve an interactive session (zero works without you: queue, box, PR, several machines), and a plural list of clients (Claude Code, Codex, agy/Antigravity, OpenCode) and engines (Claude, Codex, Antigravity, OpenCode, ACP, custom CLIs). The existing motto 'zero in the loop' and 'you decide where to step back in' / 'vos decidís dónde volver a entrar' MUST stay.

#### Scenario: definition and contrast present
- **WHEN** the first 30 lines of each README are read
- **THEN** the English one contains 'lights-out software factory', 'ships PRs while you're away' and the contrast sentence; the Spanish one its translation; both name Claude Code, Codex, OpenCode and ACP

#### Scenario: motto kept
- **WHEN** the existing motto test runs
- **THEN** it still passes for both READMEs

### Requirement: Self-built proof line
Both READMEs MUST show, above all sections except the language link, a badge or line stating how many of the merged PRs in the repository were shipped by zero (head branches zero/*) out of the total, linking to a GitHub pull-request search for merged PRs from zero/* branches. The count MUST come from a data file or badge endpoint that a workflow updates, not be hardcoded text that goes stale.

#### Scenario: proof link
- **WHEN** each README's top is read
- **THEN** it contains a link to github.com/kaelen-phoenix/zero/pulls with a query containing is:pr, is:merged and head:zero/, and the same link in both languages

#### Scenario: no stale hardcoded count
- **WHEN** the READMEs are searched for the literal numbers 188 and 197
- **THEN** they do not appear as the proof count; the number is rendered from the badge data

### Requirement: Scheduled proof workflow
A new workflow .github/workflows/self-built.yml MUST run weekly (cron) and on workflow_dispatch, use only the GITHUB_TOKEN (permissions: contents: write, pull-requests: read, no other secrets), count merged PRs in total and those whose head ref starts with zero/ through the GitHub API, and write a shields.io endpoint JSON ({schemaVersion:1,label,message,color}) to a dedicated non-main branch (e.g. badges) so it does not trigger CI or need a PR. The counting logic MUST live in a script under scripts/ that is unit-testable with an injected fetch.

#### Scenario: workflow shape
- **WHEN** the workflow file is parsed
- **THEN** it has a schedule cron trigger and workflow_dispatch, references no secrets other than GITHUB_TOKEN, and does not push to main

#### Scenario: count logic
- **WHEN** the script is run against a fake paginated PR list with 3 merged zero/* PRs, 1 merged other PR and 1 closed unmerged zero/* PR
- **THEN** it outputs 3 of 4 and a valid endpoint JSON message '3 of 4'

### Requirement: Reproducible demo script
The repository MUST include a charmbracelet/vhs tape at docs/demo/zero.tape (with a short docs/demo/README.md explaining how to record it, manually or via a workflow_dispatch workflow, never on every build) producing a 30–60 second recording that shows a request with `zero request`, the job moving through the stations in `zero status`, and the merged PR. Both READMEs MUST reserve the place of the GIF at the top, right below the first-screen text, as an image reference to the demo file.

#### Scenario: tape content
- **WHEN** docs/demo/zero.tape is read
- **THEN** it contains Output, `zero request`, `zero status` and a merged-PR step, and its Sleep/Type timing sums to between 30 and 60 seconds

#### Scenario: gif placeholder
- **WHEN** each README is read
- **THEN** an image reference to docs/demo/ appears before the first '##' heading

#### Scenario: not on each build
- **WHEN** ci.yml is read
- **THEN** it does not run vhs

### Requirement: Why it's safe section
Both READMEs MUST contain a short section 'Why it's safe to leave it running' / its Spanish version at the same heading level and position, listing: isolation box in containers, internet egress gate that blocks suspicious destinations, read-only stations plus a second security review, protected paths, deleted-test detection, spend caps per day and per job, never overwriting your work (worktrees) and the andon stop, each with a link to its long section anchor.

#### Scenario: all guarantees listed with links
- **WHEN** the section is extracted from each README
- **THEN** it mentions box, egress, read-only, security review, protected paths, deleted tests, spending limits, worktree and andon, and every relative '#anchor' link resolves to an existing heading of the same file

#### Scenario: heading parity
- **WHEN** the heading-level parity test runs
- **THEN** both READMEs have identical heading levels in order

### Requirement: Try it in 5 minutes
Both READMEs MUST contain a 'Try it in 5 minutes' / Spanish section with 3–4 exact `sh` commands from installation to seeing the first PR, using a tiny sample project created from scratch with a few commands (or a minimal public template) with a passing test suite. Every `zero` subcommand used MUST exist in the CLI help of src/cli.ts, and the sh blocks MUST be identical in both READMEs after normalization.

#### Scenario: commands exist
- **WHEN** the section's sh block is parsed
- **THEN** each `zero <subcommand>` appears in the usage text of src/cli.ts and the block has at most 4 command lines plus comments

#### Scenario: code block parity
- **WHEN** the existing README code-block parity test runs
- **THEN** it passes

### Requirement: Site first impression without metrics
site/index.html and site/main.js MUST carry the same one-line definition, the contrast with interactive-session tools and the plural clients/engines list in the hero or synopsis (Spanish and English via data-i18n), and MUST keep the section order, ids and numbered markers, the 'no metrics, star counts' rule (so the proof count is NOT shown on the site; the site may only link to the README proof) and no third-party resources.

#### Scenario: i18n complete
- **WHEN** the existing site tests run
- **THEN** every data-i18n key exists in both languages and section order/markers are unchanged

#### Scenario: no external resources or counts
- **WHEN** site/ is scanned
- **THEN** it has no shields.io or raw.githubusercontent.com resource and no numeric merged-PR count

### Requirement: Docs and wording conventions
New documentation MUST follow repository conventions: third-person text says 'the person in charge'/'la persona responsable' (never 'owner'), nothing outside the allowed identifier URL mentions the forbidden words checked by test/docs.test.ts, the behaviour of the workflow and demo is documented in docs/agents/site.md, and the change is an OpenSpec change under openspec/changes/ that validates with `npx openspec validate --all`.

#### Scenario: validators pass
- **WHEN** npm test, npm run typecheck and npx openspec validate --all run
- **THEN** all pass
