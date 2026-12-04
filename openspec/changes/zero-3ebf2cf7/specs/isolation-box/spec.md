# Spec Delta

## ADDED Requirements

### Requirement: Claude runs never execute skill shell commands
The Claude engine's SDK options MUST set `settings.disableSkillShellExecution` to true for every run, whatever the access level (read, web, write) and whether or not skills are assigned.

#### Scenario: every access level, with and without skills
- **WHEN** claudeOptions is built for access read, web and write without skills, and for the default access and write access with staged skills
- **THEN** every result's `settings.disableSkillShellExecution` is true

### Requirement: Existing settings isolation is kept
Adding `disableSkillShellExecution` MUST NOT change the rest of `settings`: `disableAllHooks` SHALL stay true, `autoMemoryEnabled` SHALL stay false, and `attribution` SHALL stay { commit: "", pr: "", sessionUrl: false }.

#### Scenario: settings object is exactly the isolated set
- **WHEN** claudeOptions is built for any access level, with or without staged skills
- **THEN** `settings` equals { disableAllHooks: true, autoMemoryEnabled: false, disableSkillShellExecution: true, attribution: { commit: "", pr: "", sessionUrl: false } }
