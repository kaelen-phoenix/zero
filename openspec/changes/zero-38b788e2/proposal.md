# Proposal

## Why

When Claude is refused a tool (for example a command it lacks permission for), zero writes it down. The trace of that station's call shows how many tools were refused and which ones. If a build attempt fails, the next attempt's feedback says «Se te negaron estas herramientas: …». That way you can tell an attempt that failed because it was missing a permission from one where the code did not work. If Claude reports no refusals, nothing changes.

## What Changes

- Claude engine: record denied tools on the station span and in the retry feedback
- Supuesto: The request says 'the station's span'. Denials are recorded on the agent span (AGENT_SPAN, created in createAgentRunner as a child of zero.station.<name>), which every station call has, rather than on the zero.station.* span the runner opens. This is assumed to satisfy the intent.
- Supuesto: Only the build call's denials feed the retry feedback, as the request asks. Custom writer agents' denials appear on their spans but not in the feedback.
- Supuesto: Input is redacted before trimming, so a cut can never split a secret in a way that dodges the redaction pattern. Inputs never reach the span; they stay only in EngineResult/AgentRun (memory), and so in the box's ZERO-RESULT JSON, which is internal.
- Supuesto: permission_denials is read defensively (Array.isArray, string tool_name) so an older SDK without the field is a no-op; the SDK version is not bumped.
- Supuesto: Other engines (Codex, ACP, CLI) do not fill `denied`; the field is optional and neutral, so no vendor logic leaks outside src/engines/.
- Supuesto: Capability: no engine-specific spec exists under openspec/specs, so factory-observability (spans) is reused.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-observability`: Claude engine: record denied tools on the station span and in the retry feedback

## Impact

Generado por zero para el trabajo 38b788e2.
