## Why

The owner's rule is that Calmer masks credentials, tokens, keys and passwords in every job and on every output path, and that the only bypass is an explicit YES for one value. Every later slice writes through one masker, so the masker core, its dataset v0, its mask format, its canary harness and the shared text-class module must exist first, in wave 1. Retrofitting them later would mean touching every output path again.

## What changes

- Add the masker core in `core/secrets`: `index`, `engine`, `mask`, `exact`, `rules-core` and `allow-read`, with the entry points `mask`, `scan` and `assertSendable`, the BLOCK and MASK profiles, the mask format `ghp_****...(40)`, the exact-value layer from the environment, and fail-closed loading (capability `secrets/masking`).
- Add dataset v0: the folder `assets/data/secrets`, the rule format, the loader digest, the 11 core rules, the vendor-prefix rules, `prefixes.json` and the repo rule that keeps every read inside the folder (capability `secrets/dataset`).
- Add the shared class module `core/text-classes.mjs` with its generated table, its generator and its tests (capability `core/text-classes`).
- Add the canary harness over the `meta` of every command, the seeded corpus and the floors.

## Out of scope

- The sink seams (`core/output`, `core/fs-atomic`, the request layer) are the `core-seams` change; this change only supplies the masker that they call.
- The generated shards, the refresh tool, the allowlist, the outbound guard, the push scan and result masking are the `secrets-controls` change (wave 2).
- The hook wiring and the write guard are the `launcher-clients-fence` change.

## Capabilities

- New: `secrets/masking`, `secrets/dataset`, `core/text-classes`.
