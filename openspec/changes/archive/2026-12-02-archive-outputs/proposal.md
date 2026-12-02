# Archive outputs follow the deltas

## Why

`prefix` found the main specs of an archive pull request through the capabilities that the ownership file of the change lists. An `amend-*` change lists none, so the archive pull requests of `amend-gate-outside` and `amend-prefix-archive` were refused for the main spec that they write. A change that owns a capability could also write any file of that capability folder, although an archive writes only the `spec.md` of each delta.

## What changes

- `prefix` reads the delta specs of the change at the base tip and lets an archive write only the main spec of each capability that a delta names, beside the dated archive folder and the receipt that it already passes.
- The rule is a new capability, not a second MODIFIED text of `process/guards-text`. `amend-prefix-archive` modifies the same requirement and is not archived yet, so a second modification would hold a base fingerprint that goes stale when that archive lands, and the `fingerprint` guard would then refuse the second archive.
- Once both are archived, this requirement defines "the main specs of its capabilities" in the text of `process/guards-text`.

## Capabilities

`process/archive-outputs` (new).
