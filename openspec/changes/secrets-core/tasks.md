## 1. Masker core (wave 1, after Main freezes the signatures and the mask format)

- [ ] 1.1 Write `index`, `engine`, `mask`, `exact`, `rules-core` and `allow-read` in `core/secrets`, with the loader that returns `{entries, digest}` as Main froze it.
- [ ] 1.2 Write the floors test on dataset v0's own examples, the mask-format test, the fail-closed test and the exact-value test (every encoding, hex and wrapped base64 included).
- [ ] 1.3 Test the loader through a reader that returns other bytes than the file holds: the digest follows the bytes returned.
- [ ] 1.4 Test the PEM rule on a key longer than the window and than the chunk overlap (RSA-8192), and the lone PEM marker rule (C113).
- [ ] 1.5 Write the exact layer's base64 joining and UTF-16 decoding (C111, C169) and the escaper of untrusted text (C178).

## 2. Dataset v0

- [ ] 2.1 Write `shards/v0.jsonl` (the 11 core rules plus the vendor-prefix rules, each with examples) and `prefixes.json`.
- [ ] 2.2 Write the repo rule `tests/repo-rules/secrets-data.test.mjs`: it loads the real dataset through a reader that records opened paths and fails on any path outside `assets/data/secrets`.
- [ ] 2.3 Write `tests/secrets/corpus.mjs` (seeded, generated at test time, nothing valid-shaped committed) and its fixtures under `tests/fixtures/secrets`.

## 3. Canary harness

- [ ] 3.1 Write `tests/canary/canary.test.mjs` over the `meta` of the commands that exist, with the throw and split-write fixtures; it fails a command that has no fixture.
- [ ] 3.2 Confirm that the mutants M1, M4 and M9 fail the suite and that M38 fails its case.

## 4. Class module

- [ ] 4.1 Write `text-classes.mjs`, the generator `tests/tools/gen/unicode-classes.mjs` and its data `unicode-classes.json`.
- [ ] 4.2 Write `tests/text-classes/{classify,rules,table}.test.mjs` and `tests/fixtures/text-classes/samples.json`: the sample classes, 4 and 5 combining marks, joiners, spaces, U+202E escaped as `\u202e`.
- [ ] 4.3 Write the staleness test that runs only where `process.versions.unicode` equals the pin, with the gate record naming that leg.
- [ ] 4.4 Write `tests/repo-rules/text-classes.test.mjs`: no `\p{…}` in `text-classes.mjs`, `posted-text.mjs` or `refname.mjs`, and a failure when `text-classes.mjs` does not exist.

## 5. Sink entry and hand-off

- [ ] 5.1 Write `assets/sinks/secrets-core.json` for the file kinds of this change.
- [ ] 5.2 Hand `shards/v0.jsonl` to `secrets-controls` after the dataset tests pass.
