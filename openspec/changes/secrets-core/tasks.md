## 1. Masker core (wave 1, after Main freezes the signatures and the mask format)

- [x] 1.1 Write `index`, `engine`, `mask`, `exact`, `rules-core` and `allow-read` in `core/secrets`, with the loader that returns `{entries, digest}` as Main froze it.
- [x] 1.2 Write the floors test on dataset v0's own examples, the mask-format test, the fail-closed test and the exact-value test (every encoding, hex and wrapped base64 included).
- [x] 1.3 Test the loader through a reader that returns other bytes than the file holds: the digest follows the bytes returned.
- [x] 1.4 Test the PEM rule on a key longer than the window and than the chunk overlap (RSA-8192), and the lone PEM marker rule (C113).
- [x] 1.5 Write the exact layer's base64 joining and UTF-16 decoding (C111, C169) and the escaper of untrusted text (C178).

## 2. Dataset v0

- [x] 2.1 Write `shards/v0.jsonl` (the 11 core rules plus the vendor-prefix rules, each with examples) and `prefixes.json`.
- [x] 2.2 Write the repo rule `tests/repo-rules/secrets-data.test.mjs`: it loads the real dataset through a reader that records opened paths and fails on any path outside `assets/data/secrets`.
- [x] 2.3 Write `tests/secrets/corpus.mjs` (seeded, generated at test time, nothing valid-shaped committed) and its fixtures under `tests/fixtures/secrets`.

## 3. Canary harness

- [x] 3.1 Write `tests/canary/canary.test.mjs` over the `meta` of the commands that exist, with the throw and split-write fixtures; it fails a command that has no fixture. (`validate-release` has no `meta.canary` and belongs to `core-seams`; it is on a stale-guarded exempt list in `tests/canary/harness.mjs`.)
- [ ] 3.2 Confirm that the mutants M1, M4 and M9 fail the suite and that M38 fails its case. (open, owned by `mutation-fake-model` so it can be re-homed there: task 1.1 writes the mutation runner `tests/mutation/run.mjs` and task 1.3 adds the mutant table with a failing test for each defect, which must define M1, M4, M9 and M38; no task of any change lists these four ids yet. The M38 case is `tests/secrets/core/untrusted.test.mjs`, written here and green.)

## 4. Class module

- [x] 4.1 Write `text-classes.mjs`, the generator `tests/tools/gen/unicode-classes.mjs` and its data `assets/data/unicode/unicode-classes.json`.
- [x] 4.2 Write `tests/text-classes/{classify,rules,table}.test.mjs` and `tests/fixtures/text-classes/samples.json`: the sample classes, 4 and 5 combining marks, joiners, spaces, U+202E escaped as `\u202e`.
- [x] 4.3 Write the staleness test that runs only where `process.versions.unicode` equals the pin, with the gate record naming that leg.
- [x] 4.4 Write `tests/repo-rules/text-classes.test.mjs`: no `\p{…}` in `text-classes.mjs`, `posted-text.mjs` or `refname.mjs`, and a failure when `text-classes.mjs` does not exist.

## 5. Sink entry and hand-off

- [x] 5.1 Confirm that this change declares no sink kind and has no `assets/sinks/secrets-core.json`: `core/secrets` and `core/text-classes.mjs` write no file and call no `writeKind` or `readKind`, which `tests/repo-rules/sinks.test.mjs` enforces (the `files` rule of the sink test fails any file write outside the seam files). The file kinds belong to the changes that write files: `core-seams` (`assets/sinks/core-seams.json`) and `secrets-controls` (`assets/sinks/secrets-controls.json`, its task 2.4: the push record and the block record).
- [x] 5.2 Hand `shards/v0.jsonl` to `secrets-controls` after the dataset tests pass.
