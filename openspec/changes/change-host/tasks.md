## 1. Change host and mapping

- [x] 1.1 Write the tests first: the neutral port on `FakeProvider` with an import-rule test (no GitHub import in the core folders), the mapping test over every enum value fetched in wave 0, `refUrl` for the four kinds, and the scope-facts read (pull request, issue, unreadable number within 10 s)
- [x] 1.2 Build `change-host.mjs` and `mapping.json`: the host's words to the neutral enums, failure class infra or test
- [x] 1.3 Make `reply`, `resolveThread` and `rerunChecks` pass the adapter contract suite
- [ ] 1.4 Add the registry topics `pull-requests` and `transparency`, the sink file `change-host.json`, and the doctor and validate-release checks named `change-host.mjs`. Done: the validate-release check `commands/validate-release/change-host.mjs` (operation table current, mapping covers the schema enums). Open: the registry key ids for Q3 and Q6 are in no merged spec, and adding the two topics makes `tests/fixtures/config/keys-catalog.md` stale (outside this change's prefixes, owned by config-registry); the sink file has no file kind to map until 3.2 and 4.2 write files; the doctor check waits for the doctor change to define how checks are found

## 2. Operation classes

- [x] 2.1 Write the tests first: every entry has a class, near-miss names do not match, a text field has `send` or a reason, a made-up mutation asks
- [x] 2.2 Build `operations.json` and `guardPatterns()` from the wave-0 dump: classes merge, commit, push, `pr`, always-deny, `admin`, `other`; update-branch is `push`
- [x] 2.3 Add the `admin` class and the always-deny administration forms; the generator refuses `other` for administration names
- [ ] 2.4 Regenerate the fallback list and the guard data with no diff; hardening cases C89, C148, C183 and C197; mutants M40 and M51. Open: `operations.json` regenerates with no diff (`tests/tools/classify-operations.mjs check`) and C183 and C197 are covered; the launcher fallback list is owned by launcher-clients-fence, `assets/guard/git-patterns.json` by authority-core, C89 and C148 need the merge work of 3.2, and mutants M40 and M51 have not been run

## 3. Merge, queue, stacks and governance

- [ ] 3.1 Write the tests first: no checks is not ready on automatic paths, a merge bound to the head sha, the scoped facts (allowlist, patch or minor, 14 days from the last push, one required check), queue passthrough (4 tests). Open: not started; the scoped facts read (`scope-facts.mjs`) is tested, the merge and queue tests are not written
- [ ] 3.2 Build `merge.mjs`, `merge-queue.mjs` and `commands/merge.mjs`: `merge-async` with the judged `sha`, evidence line, `strict` size refusal. Open: not started
- [ ] 3.3 Build `stack-status.mjs` and `calmer stack status` as reads only. Open: not started
- [ ] 3.4 Build `governance.mjs` and the `doctor` lines: effective rules, merge methods, approvals required, `current_user_can_bypass`, queue availability, the fingerprint rule. Open: not started
- [x] 3.5 Put the merge and guard files on the owner-merge list and cover them in the completeness test

## 4. PR rules and splitting

- [ ] 4.1 Write the tests first: the size modes, exclusions, title lint per merge style, disclosure answers, `Signed-off-by` never added by an agent. Open: not started
- [ ] 4.2 Build the size module and `calmer pr check [<n>]` over the neutral snapshot. Open: not started
- [ ] 4.3 Wire the splitting question, `splitting.guide = off` and the read-only `doctor` listing of the user's own size rules. Open: not started
