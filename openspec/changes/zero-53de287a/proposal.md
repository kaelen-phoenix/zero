# Proposal

## Why

La estación build va a tener una regla corta sobre AGENTS.md: tocarlo solo cuando cambia algo que el código no deja ver (garantías, convenciones, el único lugar donde vive cierta lógica), reemplazar o borrar texto viejo antes que agregar, no describir detalles de implementación que se leen en el código, y cambiar juntos los README de cada idioma cuando cambia la documentación. La estación review va a reportar como hallazgo de severidad baja una descripción de AGENTS.md que contradiga el cambio. La idea es que esos archivos, que todas las estaciones cargan en cada llamada, sigan siendo correctos sin seguir creciendo. No cambia el código de zero, solo las instrucciones de las estaciones, sus tests y la documentación del área.

## What Changes

- Build y review cuidan AGENTS.md y los README sin hacerlos crecer
- Supuesto: agents/build.md is the generic build station for every line, not only zero; the rule is phrased generically ('AGENTS.md and the files it links to', 'the README of every language the repository keeps, such as README.md and README.es.md') so it does not assume zero's bilingual README in other repositories.
- Supuesto: The request says 'una sección corta'; build.md and review.md are flat bullet lists, so the rule is written as one bullet each to match the file style and keep build.md under the 7000-byte limit pinned by test/agents.test.ts.
- Supuesto: test/agents.test.ts finds bullets with lines.find(l => l.includes('node_modules'|'feedback')); the new bullet must not contain those words or it could shadow the existing bullets.
- Supuesto: The request is born from a web research note (arXiv study, third-party skill); only its described behaviour is taken, written in-house, with no third-party skill installed or referenced.
- Supuesto: Assumed the review rule covers only AGENTS.md (as the request says), not the area files under docs/agents/ nor the README.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Build y review cuidan AGENTS.md y los README sin hacerlos crecer

## Impact

Generado por zero para el trabajo 53de287a.
