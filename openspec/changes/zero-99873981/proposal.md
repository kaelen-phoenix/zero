# Proposal

## Why

Before it saves an agent found outside the factory, the catalog's check now also discards text that hides something. That covers four cases. Invisible or text-direction characters get the reason «esconde texto». HTML comments `<!-- -->` that give orders get «esconde instrucciones». Long base64 or hex blocks of 200 characters or more get «trae contenido ofuscado». Mentions of the credential files `~/.aws`, `.netrc`, `.npmrc` and `.git-credentials` get «pide credenciales o secretos». The rules were written by the factory itself, with nothing copied from third parties and nothing installed. A normal README still passes the check. The behaviour is documented in the engines and agents area and in both READMEs.

## What Changes

- Agent catalog: the third-party text filter detects hidden and obfuscated instructions
- Supuesto: Pattern screening is a heuristic. A clever injection can still get through, and harmless text can be rejected. Examples: an RTL README that uses LRM/RLM (U+200E/U+200F) legitimately, a README with an inline data: image (a long base64 block), or a comment like `<!-- run prettier -->`. The confirmation step, which shows the full text, is still the last safeguard.
- Supuesto: acceptFindings trims description and instructions, and String.prototype.trim removes a leading or trailing U+FEFF, so only a BOM in the middle of the text gets flagged. That is the intended behaviour, since a leading BOM is common and harmless.
- Supuesto: The base64 alphabet includes hex digits, so a long hex block also matches the base64 rule. Both report the same problem, so this is harmless.
- Supuesto: The verb list for HTML comments was chosen by this spec, since the request gave no list. It is kept short so that common markdown tooling comments still pass.
- Supuesto: The capability is 'production-line', matching where the catalog's original change (zero-c86b9069) put its spec. That change has not been archived into openspec/specs yet.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Agent catalog: the third-party text filter detects hidden and obfuscated instructions

## Impact

Generado por zero para el trabajo 99873981.
