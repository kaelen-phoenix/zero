# Proposal

## Why

Cada línea podrá activar, de forma opcional y apagada por defecto, un análisis estático del cambio con Opengrep, usando reglas de una carpeta del propio repositorio que elige quien está a cargo. El análisis corre después de verify y del chequeo de dependencias, sin modelo, en la caja de aislamiento si la línea la usa, con tiempo límite, y solo informa los hallazgos nuevos respecto del merge-base. Los hallazgos se le pasan a la estación security como datos (no como instrucciones) y nunca hacen fallar el intento por sí mismos. Si Opengrep no está instalado, falla o se pasa del tiempo, el paso se omite con un aviso y el trabajo sigue. El trabajo registra cuántos hallazgos hubo en el span `zero.sast`, para medir antes de volverlo bloqueante. Esta entrega no instala nada ni toca la imagen de la caja: instalar el binario requiere el consentimiento explícito de quien está a cargo.

## What Changes

- Static analysis of the diff with Opengrep as data for security (checkCode)
- Supuesto: The opengrep flag syntax (`--baseline-commit`, `--json`, `--metrics=off`) could not be confirmed on an official page; tests use a fake shell, so a real run is unverified. A wrong flag shows up as a skipped step, never a failed job.
- Supuesto: The binary is not in box/Dockerfile: installing it needs the person in charge's explicit consent. Until then, on container lines the step is skipped as unverified (code 127); worktree lines work if opengrep is on PATH.
- Supuesto: The scan goes through the box shell, which uses the egress gate rather than a hard no-network mode; it relies on --metrics=off and local rules and does not add its own network cut-off.
- Supuesto: The rules folder lives in the branch that build can edit, so build could weaken its own rules. This is acceptable because findings are only advisory data and never gate; reading rules from the merge-base is a possible hardening.
- Supuesto: Rules from the Semgrep registry carry the Semgrep Rules License v1.0; zero ships none and only points at a folder the person in charge chooses.
- Supuesto: Findings counted in zero.sast.findings do not yet measure how many security confirms; that comparison is left to later analysis.
- Supuesto: The opengrep binary runs repo-controlled rules and parses repo code, so it runs only through the same shell as verify (box when available), never from zero's own process outside the shell.
- Supuesto: Wording: user-facing log text is Spanish and the security prompt block is English, like dependencyBlock.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Static analysis of the diff with Opengrep as data for security (checkCode)

## Impact

Generado por zero para el trabajo 7d07b61e.
