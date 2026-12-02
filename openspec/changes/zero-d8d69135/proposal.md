# Proposal

## Why

When the factory replies to a comment on a GitHub issue, zero will clean the text the agent wrote before posting it. It removes secrets and local paths from the machine (the repository folder, the home folder and others), breaks @mentions so nobody outside gets notified, makes images and embedded media inert so GitHub does not fetch external addresses (a common way to leak data), and caps the comment's length. Until now this depended on the agent following its instructions. Now zero enforces it, like it already does for proposals and research notes. The fixed text the factory adds («Lo tomé como trabajo…») stays as it is. If something had to be removed, the log records a warning without the text.

## What Changes

- Clean the reply station's comment in code before publishing it on the issue
- Supuesto: `publicText` replaces a local path with `(ruta local)` and cuts the rest of that line, because a path with spaces has no known end. A reply that cites a path in the middle of a sentence loses the end of that sentence. That is acceptable for a public comment.
- Supuesto: Broken mentions also stop the factory from notifying the person who commented when the agent writes their @user. That is intended: GitHub already notifies them as a participant in the issue.
- Supuesto: `publicText` leaves web addresses intact, so a plain external link (not an image) is still published. It is not fetched automatically, but it is visible. Allow-listing domains is out of scope.
- Supuesto: The cap is applied after cleaning so the bound is exact. The `…` can cut an escape (`!\` or `&l`) without making it active again.
- Supuesto: Assumption: `MAX_REPLY` = 10,000 characters, well below GitHub's limit (65,536). The request does not give a number.

## Capabilities

### New Capabilities

### Modified Capabilities
- `work-intake`: Clean the reply station's comment in code before publishing it on the issue

## Impact

Generado por zero para el trabajo d8d69135.
