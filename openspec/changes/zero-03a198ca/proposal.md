# Proposal

## Why

Vas a tener un README (inglés y español) y un sitio que se entienden en la primera pantalla: qué es zero en una línea, en qué se diferencia de las herramientas que mejoran tu sesión interactiva, y qué clientes y motores soporta. Arriba aparece una línea de prueba, «N de M PRs fusionados de este repo los entregó zero mismo», con enlace a la búsqueda de GitHub de esos PRs, y un workflow semanal la recalcula sola con el GITHUB_TOKEN. También queda un guion de grabación (cinta de vhs en docs/demo/) con su lugar reservado para el GIF arriba del README, una sección corta «Why it's safe to leave it running» con enlaces a las secciones largas, y un camino «Try it in 5 minutes» con un proyecto de ejemplo diminuto y los comandos exactos hasta ver el primer PR. No cambia ningún comportamiento del código.

## What Changes

- README and site first impression: proof, demo, safety, 5-minute try
- Supuesto: The repo's site spec forbids metrics/star counts on the site, so the proof count goes only in the READMEs; the site gets the definition/contrast/clients copy only. Interpretation recorded.
- Supuesto: test/docs.test.ts rejects any 'kaelen' outside 'github.com/kaelen-phoenix/zero'; a shields endpoint pointing at raw.githubusercontent.com/kaelen-phoenix/zero would fail until the test allowlist is extended (planned in tasks).
- Supuesto: .github/** is a protected path by default: the build will need the job's protectedPaths approval; the workflow can't be run in the factory, only its script is tested.
- Supuesto: The badges branch is created by the first workflow run; until then the badge shows 'invalid' — the README line with the search link works regardless. The 188 of 197 figure is not hardcoded.
- Supuesto: Branch protection or a missing contents: write permission on GITHUB_TOKEN in repo settings could block pushing the badges branch; fallback is to adjust settings or use a gist (needs a new secret, out of scope).
- Supuesto: 'Tested end to end' is only checkable offline as: every command exists in the CLI usage and the sample project's tests pass; a real PR needs a GitHub remote and an engine, which the factory lacks. The sample project is created from scratch by commands rather than a public template, which avoids creating a new repository.
- Supuesto: The GIF itself and the vhs recording are made by the person in charge; the README references docs/demo/zero.gif which won't exist until recorded (a broken image until then); possibly commit a placeholder or use a note.
- Supuesto: test/docs.test.ts requires identical heading levels and sh/yaml blocks (ignoring quoted strings and trailing comments) in both READMEs; every addition must be mirrored exactly.

## Capabilities

### New Capabilities

### Modified Capabilities
- `project-site`: README and site first impression: proof, demo, safety, 5-minute try

## Impact

Generado por zero para el trabajo 03a198ca.
