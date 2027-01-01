# Tasks

- [x] 1.1 Red tests through `check()` for the longest-id rule, a branch that names no change, a branch without a type and a `chore/ownership-*` branch in `tests/openspec/prefix-branch.test.mjs`
- [x] 1.2 Resolve the change in `tests/tools/openspec/lib/branch-change.mjs` and refuse in `tests/tools/openspec/guards/prefix.mjs`
- [x] 1.3 Replace the test in `tests/openspec/prefix.test.mjs` that expected a branch with an unknown id to pass
- [x] 1.4 Add the mutation rows M490 to M496 in `tests/mutation/table/process-tooling-prefix.mjs`
- [x] 2.1 Refuse a `needs` self-loop and a cycle of `needs` in `tests/tools/openspec/lib/ownership.mjs` and `need-cycles.mjs`
- [x] 2.2 Fail `disjoint` on an `ownerMerge` entry that matches no file in `owner-merge-paths.mjs`, and name `contracts/*.json` in the list
- [x] 2.3 Fail `ledger` on a requirement over 500 characters without its Decisions line in `requirement-length.mjs`
- [x] 2.4 Add the mutation rows M1785 to M1797 in `tests/mutation/table/process-tooling.mjs`
- [x] 3.1 Let an amend change add beside a MODIFIED requirement in `tests/tools/openspec/lib/ownership-rules.mjs` with the mutation rows M3204, M3205 and M1814 to M1817 (pull request `fix/process-tooling-amend-adds`, D1093)
