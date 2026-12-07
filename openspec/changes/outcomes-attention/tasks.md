## 1. Outcomes and attention (slice GO, wave 3a)

- [x] 1.1 Write the signal-to-state table as data and `core/outcomes.mjs` with the seven states, from the neutral enums.
- [x] 1.2 Write the review registry file with `mode`, `timeout_min`, `round_cap` and `severity_map` defaults.
- [x] 1.3 Write `core/attention.mjs` with the ordered verdict list, event, reason, `needs_you`, `since` and exit.
- [x] 1.4 Write the outcome copy file with one plain sentence for each of the 23 reasons.
- [x] 1.5 Add the outcome table cases, the 5 events by 4 kinds matrix and about 30 `attention` golden cases that extend the seed events golden.
- [x] 1.6 Add the invariant tests and the mutation proofs named in the design.

## 2. Rounds and reads (slice GO, wave 3a)

- [x] 2.1 Write `core/round.mjs` with `planRerequests` and its once-per-head and cap cases, and the test that both request paths end in `changeHost.requestReviews`. Done: reviewers-watch (PR #73) swapped `core/reviewers/rerequests-stub.mjs` in `commands/pr-request-reviews.mjs` for `planRerequests` from `core/round.mjs` and wired `pr watch` to `attention`; `tests/outcomes/request-paths.test.mjs` proves that `runRequestReviews` with the real planner and `pr round --apply` both end in `changeHost.requestReviews`.
- [ ] 2.2 Write `commands/pr-round.mjs`: preview, digest, apply, read-back, the reply grammar, link expansion and the terminal path. Open: resume by read-back needs the viewer login, which `productionContext` in `bootstrap.mjs` does not supply (task 6.3).
- [x] 2.3 Write `commands/pr-read.mjs`: threads and logs through the untrusted wrapper, with the repo rule that bans raw reads. Done: the command finds the optional tool `changeHost.readText` with `capabilityOf` (`tests/outcomes/pr-read.test.mjs`); the GitHub implementation is `providers/github/read-text.mjs`, offered by `providers/github/change-host.mjs` and covered by `tests/change-host/read-text.test.mjs`; the raw-read ban test runs.
- [x] 2.4 Add the `pr round` cases: one confirmation for N replies, thread handling, digest refusals, resume by read-back, injection fixture, `never` sends nothing and the question limits against stub limits. Done: the injection fixture runs in `tests/outcomes/injection.test.mjs`; the hook cases of authority-core run on the real gate: `never` denies a round apply, `scoped` on the own pull request allows it and no lock allows it (`tests/authority/lock-apply.test.mjs`, "a round apply follows the pull request lock"); a 20-reply round is asked at exactly the stub limit and denied one over it, by characters and by lines, with the reason that names `calmer pr round <n> --apply <id>` and holds no reply, and each client's limits decide (`tests/authority/preview-gate.test.mjs`).
- [x] 2.5 Fix `pr round` to the real change host port: `checks(ref)`, `refUrl({kind: "pr"})`, `reply(ref, threadId, body)`, `resolveThread(ref, threadId)` and `rerunChecks(ref, runIds)`. Case in `tests/outcomes/pr-round-real-host.test.mjs` runs preview and apply on the real GitHub change host over a stub transport.

## 3. Posted text (slice GO, wave 3a)

- [x] 3.1 Write `core/posted-text.mjs` with `checkPostedText`, importing the shared text-class module, and the posted style file with both rule sets. Done (review round 1, CT-05): `loadPostedData` reads the posted folder once through `loadFolder` of `core/data.mjs`, as the core-seams contract asks of the posted-text loader. It checks `style.json` and each template file against their own shapes, and refuses a template id defined twice, a template that names a rule set the style lacks, and a line file. `postedTemplate` names an id that nothing defines. `core/outcomes/reply.mjs`, `tests/tools/lint-posted-text.mjs` and the release check read the folder only through it, and `tests/outcomes/posted-loader-rule.test.mjs` pins that the sinks, registry, posted-text and secrets-dataset loaders each call `loadFolder`.
- [x] 3.2 Write the posted templates and `tests/tools/lint-posted-text.mjs`, and run the lint in `npm test`. Done: the lint renders the posted reply templates with sample values and the default PR description template (`assets/documents/pr-description.md`, owned by docs-readme) through the naming engine, once with a work key and once without, and `tests/outcomes/lint-posted-text.test.mjs` runs it in `npm test`. A claim is an assignee change and a lease is a local record, so no claim or lease comment line exists to lint, and the spec no longer lists them. The lint passes while docs-readme has not shipped the template; the docs-readme tests require the file.
- [x] 3.3 Add the text-filter cases (CRLF, NFC, folded lint, refused classes, stubbed `normalize`) and the shared seeded failing text.

## 4. Slice files

- [x] 4.1 Add the sink file, the doctor check and the release check of this slice.
- [x] 4.2 Run the slice tests on `FakeProvider`; the fake-`gh` round scenario runs in the 3a to 3b integration pass.

## 5. Contribution rounds

- [x] 5.1 Run the private-strings check over each composed reply of `pr round` when a `contrib/<id>` record names the pull request in the upstream repository: `core/outcomes/contribution.mjs` builds the check, `core/outcomes/round-run.mjs` stops the preview and the apply with the thread and the reason before anything is written or asked, and no record means no check. Case C217 in `tests/outcomes/pr-round-contribute.test.mjs`. The record list comes from `listRecords` in `core/contribute/record.mjs`.
- [x] 5.2 Cover the `maintainers` verdict for a read-only viewer in all three of its paths: ready, blocked and an unknown merge state after the third read (three golden cases beside the two that were there).

## 6. Review round 1 follow-ups

- [x] 6.1 State the limit that v2.0.0 writes no issue Status from a verdict (D765). Done: the requirement "A profile decides what is read" of `attention/spec.md` states the limit and no longer says that `flow` and `solo` set the Status, the `scrum` requirement says that no row is moved, and `tests/outcomes/no-status-write.test.mjs` pins that `pr watch` makes no work-item call for any of the five verdicts. A later release can write the Status; it needs a Status call on the work-item port and a rule in `status`, which work-items and status-context-split own.
- [x] 6.2 Write the `scrum` and `kanban` profile rules of `attention/spec.md` in the profile files and the profile registry, which config-registry owns. Done: config-registry (PR #407, D843) carries them as the profile data `statusFromVerdict` (`flow`, `solo`, `scrum`) and `keepMergedInReview` (`scrum`), refuses a custom profile that breaks them, and creates no `kanban` profile (`tests/config/profile-rules.test.mjs`). Nothing reads the fields to write, by D765.
- [ ] 6.3 Supply `ctx.lease` and the viewer login from `productionContext` in `bootstrap.mjs`, so that `pr watch` and `pr round` resume on the real entry point. core-seams owns the file.
- [ ] 6.4 Make `pr watch` and `pr request-reviews` read the review settings with `reviewSettings` from `core/outcomes/settings.mjs` and pass the logged overrides to `computeOutcomes`. reviewers-watch owns `core/reviewers/context.mjs`.
- [x] 6.5 Keep a force-pushed red CI head in `history.ciRedHeads` and set `lastDigest` on each thread in `providers/github/snapshot.mjs`, which reviewers-watch owns.
- [x] 6.6 Add the branches-only scenario "pr watch makes 0 gh calls" to `e2e/scenarios/02-branches-only.scenario.mjs`, which e2e owns.
- [ ] 6.7 Show the merge queue position on the `pr watch` line in `core/watch/line.mjs`, which reviewers-watch owns; `attention` already carries `position`.
- [x] 6.8 Pin `planRerequests` to its frozen three-argument signature by carrying the reviewer map in `policy`; the callers in `commands/pr-request-reviews.mjs` and `core/reviewers/run.mjs`, the contract file and `tests/seams/frozen-payloads.test.mjs` change together. core-seams and reviewers-watch own them. Done: `planRerequests(snapshot, outcomes, policy)` in `core/round.mjs` reads the reviewer map from `policy.reviewers`, `core/outcomes/round-facts.mjs` and `commands/pr-request-reviews.mjs` pass it there, and `tests/outcomes/round-plan.test.mjs` pins the declared parameters to the `arguments` of the contract file (mutants M905, M906). The contract file, its schema and `tests/seams/frozen-payloads.test.mjs` already state three arguments and did not change, and `core/reviewers/run.mjs` takes the planner as a closure and did not change. The edit of `commands/pr-request-reviews.mjs` belongs to reviewers-watch and lands together with this one.
