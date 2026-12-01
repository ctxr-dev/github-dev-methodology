## 1. Change host and mapping

- [x] 1.1 Write the tests first: the neutral port on `FakeProvider` with an import-rule test (no GitHub import in the core folders), the mapping test over every enum value fetched in wave 0, `refUrl` for the four kinds, and the scope-facts read (pull request, issue, unreadable number within 10 s)
- [x] 1.2 Build `change-host.mjs` and `mapping.json`: the host's words to the neutral enums, failure class infra or test
- [x] 1.3 Make `reply`, `resolveThread` and `rerunChecks` pass the adapter contract suite
- [ ] 1.4 Add the registry topics `pull-requests` and `transparency`, the sink file `change-host.json`, and the doctor and validate-release checks named `change-host.mjs`. Done: the rows of both topics (`size.mode`, `size.exclude`, `splitting.guide`, `merge.style`, `release.automatic`, `disclosure.label`, `disclosure.trailer`, `claim.mode`) bound to Q3.1, Q3.2, Q3.3, Q6.1, Q6.2 and Q6.3 through their copy ids, and the validate-release check `commands/validate-release/change-host.mjs`. Open: the doctor check `core/doctor-checks/change-host.mjs` goes with 3.4; no sink file is written because this change writes no file, so there is no file kind to map

## 2. Operation classes

- [x] 2.1 Write the tests first: every entry has a class, near-miss names do not match, a text field has `send` or a reason, a made-up mutation asks
- [x] 2.2 Build `operations.json` and `guardPatterns()` from the wave-0 dump: classes merge, commit, push, `pr`, always-deny, `admin`, `other`; update-branch is `push`
- [x] 2.3 Add the `admin` class and the always-deny administration forms; the generator refuses `other` for administration names
- [ ] 2.4 Regenerate the fallback list and the guard data with no diff; hardening cases C89, C148, C183 and C197; mutants M40 and M51. Open: `operations.json` regenerates with no diff (`tests/tools/classify-operations.mjs check`) and C148, C183 and C197 are covered; the launcher fallback list is owned by launcher-clients-fence, `assets/guard/git-patterns.json` by authority-core, C89 is a lock-side case owned by authority-core, and mutants M40 and M51 have not been run

## 3. Merge, queue, stacks and governance

- [x] 3.1 Write the tests first: no checks is not ready on automatic paths, a merge bound to the head sha, the scoped facts (allowlist, patch or minor, 14 days from the last push, one required check), queue passthrough (4 tests)
- [x] 3.2 Build `merge.mjs`, `merge-queue.mjs` and `commands/merge.mjs`: `merge-async` with the judged `sha`, evidence line, `block` size refusal. The neutral readiness judge sits in `core/merge/judge.mjs`
- [x] 3.3 Build `stack-status.mjs` and `calmer stack status` as reads only
- [ ] 3.4 Build `governance.mjs` and the `doctor` lines: effective rules, merge methods, approvals required, `current_user_can_bypass`, queue availability, the fingerprint rule. Open: not started in this pull request; the doctor lines wait for the doctor change to define how checks are found
- [x] 3.5 Put the merge and guard files on the owner-merge list and cover them in the completeness test
- [x] 3.6 Fill `snapshot.review.loads` and offer the optional tool `pullFor`. Done: `snapshot(ref, { loads: [login] })` runs one capped search per human login (`MAX_LOAD_READS`, 10), keyed by lowercase login, and a login whose search fails is left out so that no load means no warning; `changeHost.pullFor({ branch, tip })` returns the number, url, state (`open`, `enqueued`, `merged`, `closed`) and merged head of the pull request of a branch (`merge-queue.mjs`). The `loads` option is passed by `core/reviewers/run.mjs` (reviewers-watch 1.7).

## 4. PR rules and splitting

- [x] 4.1 Write the tests first: the size modes, exclusions, title lint per merge style, disclosure answers, `Signed-off-by` reported when present
- [x] 4.2 Build the size module and `calmer pr check [<n>]` over the neutral snapshot
- [ ] 4.3 Wire the splitting question, `splitting.guide = off` and the read-only `doctor` listing of the user's own size rules. Done: the `splitting.guide` row (yields `off`), the guide lines (`core/size/guide.mjs`) and the size-rule finder. Open: Q3.7 needs `values` yes to on and no to off in `registry/copy/structure.json` before the row can bind to it (owned by the init-harness batch); the `doctor` listing and the session-context lines need the doctor change and the context pack
