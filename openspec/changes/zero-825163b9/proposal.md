# Proposal

## Why

Hoy, cuando se funde el pull request, GitHub cierra el issue solo (por el «Closes #N» que zero pone en la descripción) y zero comenta que el cambio ya está en la rama base, aunque el despliegue todavía no haya pasado o haya fallado. Con este cambio, cada línea puede declarar en el archivo de la fábrica, con un bloque `deploy`, cómo se confirma que un cambio quedó en producción. Hay tres formas, y se pueden combinar: - unos workflows de GitHub Actions que tienen que terminar bien sobre el commit fundido; - unos entornos de deployments de GitHub (por ejemplo `production`) que tienen que quedar en éxito; - un comando de comprobación que tiene que salir bien. También se puede fijar cuánto tiempo esperar. En esas líneas: - El pull request ya no cierra el issue al fundirse. - zero avisa en el issue que el cambio está en la rama base y que espera confirmar el despliegue. - Cuando se confirma, cierra el issue como completado y dice qué lo confirmó. - Si algo falla o el tiempo se termina, el issue queda abierto con un comentario que dice qué falta. `zero status`, el panel y la estación de destrabe lo muestran como traba. - Si después el despliegue se confirma dentro del plazo (por ejemplo, porque se volvió a correr el workflow), el issue se cierra igual. Las líneas sin `deploy` siguen exactamente como hoy. Funciona igual con cualquier motor.

## What Changes

- Cerrar el issue solo cuando se confirma el despliegue
- Supuesto: Assumption: "confirmed" means every declared check succeeds on the merge commit. Workflows are matched by the run's `name` or by the file name of its `path`, and only the latest run for that head_sha counts. With squash or rebase merges, or deploys that run on a different commit, nothing would match. zero's own merges use merge_method merge, so the merge commit is the one that gets pushed.
- Supuesto: Assumption: a non-zero exit from the check command means "not confirmed yet". It keeps being retried until the deadline, at most once every 5 minutes. The command runs inside the daemon, in the line's repository (the person in charge's checkout), like verify. A slow command holds only the deploy pass, because sh is asynchronous.
- Supuesto: To avoid leaking secrets, comments never include the command's output, only the command and its exit code.
- Supuesto: On lines without autoMerge, a pull request that someone else merges is only found by the deploy pass asking GitHub for the pull request. That adds one request per open delivered pull request per pass on deploy lines.
- Supuesto: After an expired record, nothing retries the confirmation: the issue stays open and the traba stays visible for FAILED_DAYS. Closing it or retrying is up to the person in charge.
- Supuesto: Adding the 'deploys' GithubPass and the 'deploy' JamKind may break exhaustive switches or tests that list the passes or jam kinds. Those need updating.
- Supuesto: Linear and Jira issues are not covered. linear.ts completes them on delivery, not on merge.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Cerrar el issue solo cuando se confirma el despliegue

## Impact

Generado por zero para el trabajo 825163b9.
