# Spec Delta

## ADDED Requirements

### Requirement: Renumerar migraciones duplicadas
When the base is merged into a pull-request branch and a migration file the branch added has the same version as one that exists in the base, the conflict resolver MUST rename the branch's file to the next free version (same zero-padding and same descriptive suffix) before the merge is committed, and MUST NOT leave two migrations with the same version.

#### Scenario: mismo número, nombres distintos
- **WHEN** the base has migrations/0122_users.sql and the branch added migrations/0122_orders.sql, and the base is merged into the branch
- **THEN** the branch file becomes migrations/0123_orders.sql with its content intact, 0122_users.sql is untouched and the merge commit holds no duplicate version

#### Scenario: mismo nombre exacto en conflicto add/add
- **WHEN** both sides added migrations/0122_x.sql with different content so git reports an add/add conflict
- **THEN** the base's file stays at 0122_x.sql, the branch's content is written as the next free version, and the conflict is resolved without invoking a conflict agent

#### Scenario: siguiente versión libre salta ocupadas
- **WHEN** 0122 is duplicated and 0123 already exists in the base
- **THEN** the renamed file takes 0124

### Requirement: Migraciones con fecha y hora
When the project's migrations are named with a timestamp prefix (14 digits, e.g. 20261230101500_name.sql) and a branch migration collides with a base one, the resolver MUST rename the branch's file with a timestamp later than every other migration in that folder, and MUST leave non-colliding migrations unchanged.

#### Scenario: colisión de marca de tiempo
- **WHEN** the branch and the base both have 20261230101500_*.sql files and the base is merged
- **THEN** the branch's file gets a timestamp greater than the highest one in the folder and the name's suffix is kept

#### Scenario: sin colisión
- **WHEN** the branch's migrations have versions no base migration uses
- **THEN** no file is renamed

### Requirement: Conflicto de migración no falla la actualización
When the only conflicts of a merge are duplicate migration versions, the production line MUST finish the merge without spending a build attempt and MUST record a trace span saying how many migrations it renumbered; any other conflict MUST still go through the existing conflict flow.

#### Scenario: solo migraciones
- **WHEN** a refresh merge conflicts only on duplicate migration versions
- **THEN** the job continues to verify with the merge committed, no attempt is spent and a span records the renumbered count

#### Scenario: conflicto mixto
- **WHEN** the merge also conflicts on a source file that resolveSimply cannot resolve
- **THEN** the migrations are renamed and the remaining files follow the conflict agent flow as before

### Requirement: protectedApprovals por línea
The factory file MUST accept an optional `protectedApprovals` list of globs on each line (default empty, strict schema), and verify MUST treat a protected path matching one of them as approved without asking the person in charge.

#### Scenario: ruta aprobada de antemano
- **WHEN** a line has protectedApprovals ['.github/workflows/**'] and a change touches .github/workflows/ci.yml
- **THEN** no protected-path question is asked and the job continues to review

#### Scenario: otra ruta protegida
- **WHEN** the same change also touches .env
- **THEN** a protected-path question is asked listing only .env

#### Scenario: otra línea
- **WHEN** another line without protectedApprovals touches .github/workflows/ci.yml
- **THEN** the question is asked as before

#### Scenario: esquema
- **WHEN** the file has protectedApprovals with a non-string entry
- **THEN** parseFactory rejects it

### Requirement: Registro de las aprobaciones permanentes
Every protected path approved by `protectedApprovals` MUST be recorded in a trace span attribute and in the job's townhall report, naming the line, the matching glob and the paths.

#### Scenario: traza e informe
- **WHEN** a job finishes after a change auto-approved .github/workflows/ci.yml
- **THEN** a span of the job carries the paths and the glob, and the job's report lists them

### Requirement: Solo la persona responsable lo define
The system MUST NOT offer any chat or MCP tool that sets, changes or clears `protectedApprovals`; it MUST be settable only by editing the factory file or through a terminal command, and the chat's answer path MUST NOT add to it.

#### Scenario: herramientas del chat
- **WHEN** the MCP server's tool list is inspected
- **THEN** no tool accepts a protectedApprovals argument

#### Scenario: terminal
- **WHEN** the person runs the terminal command to add or remove a glob on a line
- **THEN** the factory file keeps the change and a glob that is not a string or is empty is refused

#### Scenario: aprobar desde el chat
- **WHEN** a protected-path question is approved from the chat
- **THEN** only the job's approvals grow; the line's protectedApprovals stay unchanged

### Requirement: Aviso al pedir permiso
When a job asks for a permission (parks with a question), the factory MUST make it visible in the status that the chat tools read and in the factory's notifications, with the question, the job id and the expiry.

#### Scenario: estado
- **WHEN** a job parks on a question
- **THEN** the status text lists the pending question with its job id and expiry

#### Scenario: notificación
- **WHEN** the daemon's pass sees a waiting job whose notice has not been sent
- **THEN** one notification is emitted and recorded so it is not sent again

### Requirement: Recordatorio a las 12 horas
The daemon MUST remind the person in charge once per pending question when 12 hours remain before it expires (when the timeout is 12 hours or less, at half of the time), through the same channels as the first notice, and MUST NOT remind of an answered or expired question.

#### Scenario: recordatorio
- **WHEN** a question expires in 11h59m and no reminder was sent
- **THEN** the daemon pass sends one reminder and stores that it did

#### Scenario: una sola vez
- **WHEN** the pass runs again with the same question
- **THEN** no second reminder is sent

#### Scenario: aún falta
- **WHEN** a question expires in 13 hours
- **THEN** no reminder is sent

#### Scenario: ya respondida
- **WHEN** the question was answered before the reminder time
- **THEN** no reminder is sent

#### Scenario: timeout corto
- **WHEN** approvals.timeoutHours is 6 and 3 hours have passed
- **THEN** the reminder is sent
