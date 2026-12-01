## 1. Outcomes and attention (slice GO, wave 3a)

- [x] 1.1 Write the signal-to-state table as data and `core/outcomes.mjs` with the seven states, from the neutral enums.
- [x] 1.2 Write the review registry file with `mode`, `timeout_min`, `round_cap` and `severity_map` defaults.
- [x] 1.3 Write `core/attention.mjs` with the ordered verdict list, event, reason, `needs_you`, `since` and exit.
- [x] 1.4 Write the outcome copy file with one plain sentence for each of the 23 reasons.
- [x] 1.5 Add the outcome table cases, the 5 events by 4 kinds matrix and about 30 `attention` golden cases that extend the seed events golden.
- [x] 1.6 Add the invariant tests and the mutation proofs named in the design.

## 2. Rounds and reads (slice GO, wave 3a)

- [ ] 2.1 Write `core/round.mjs` with `planRerequests` and its once-per-head and cap cases, and the test that both request paths end in `changeHost.requestReviews`. Open: `commands/pr-request-reviews.mjs` still imports `core/reviewers/rerequests-stub.mjs`; it must call `planRerequests` from `core/round.mjs` with `outcomesOf` built from `computeOutcomes` over the raw `review.reviewers` map, owned by reviewers-watch (`tests/outcomes/request-paths.test.mjs` proves that `runRequestReviews` with the real planner and `pr round --apply` both end in `changeHost.requestReviews`). Open: `pr watch` needs `ctx.attention` wired to `attention`, and `core/watch/loop.mjs` `finished` must treat exit 3 as not finished, because the frozen output schema makes `exit` an integer and `attention` returns 3 for `agent` and `waiting`; owned by reviewers-watch.
- [x] 2.2 Write `commands/pr-round.mjs`: preview, digest, apply, read-back, the reply grammar, link expansion and the terminal path.
- [ ] 2.3 Write `commands/pr-read.mjs`: threads and logs through the untrusted wrapper, with the repo rule that bans raw reads. Open: the command is written and tested over an optional `changeHost.readText`, but the frozen port (`CHANGE_HOST_METHODS`) and the GitHub change host have no method that returns comment text or logs, owned by core-seams and change-host; the raw-read ban test runs now.
- [ ] 2.4 Add the `pr round` cases: one confirmation for N replies, thread handling, digest refusals, resume by read-back, injection fixture, `never` sends nothing and the question limits against stub limits. Open: the `never` posture and the question limits against stub limits run in the hook, owned by authority-core; the injection fixture needs comment text from `changeHost.readText`, which the frozen port lacks, owned by core-seams and change-host.

## 3. Posted text (slice GO, wave 3a)

- [x] 3.1 Write `core/posted-text.mjs` with `checkPostedText`, importing the shared text-class module, and the posted style file with both rule sets.
- [ ] 3.2 Write the posted templates and `tests/tools/lint-posted-text.mjs`, and run the lint in `npm test`. Open: the default PR description template (`assets/documents/pr-description*`) is not in the tree yet and belongs to docs-readme; the lint covers it as soon as it exists. A claim is an assignee change and a lease is a local record, so no claim or lease comment line exists to lint.
- [x] 3.3 Add the text-filter cases (CRLF, NFC, folded lint, refused classes, stubbed `normalize`) and the shared seeded failing text.

## 4. Slice files

- [x] 4.1 Add the sink file, the doctor check and the release check of this slice.
- [x] 4.2 Run the slice tests on `FakeProvider`; the fake-`gh` round scenario runs in the 3a to 3b integration pass.
