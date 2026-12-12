## 1. Test first

- [x] 1.1 `tests/seams/worktrees-root.test.mjs`: the visible default, the legacy fallback, a recorded root, values that are not honoured and the environment that does not move the root.
- [x] 1.2 `tests/config/worktrees-root-lock.test.mjs`: a terminal sets the root and the real path is stored; every client, and a run without a terminal, is refused for set, unset and apply.
- [x] 1.3 `tests/init/worktrees-root.test.mjs`: the question, the default answer, a typed answer, a root kept, a legacy folder that holds work, and the runs under a client.
- [x] 1.4 `tests/worktrees/doctor-checks.test.mjs` and `tests/doctor/worktrees-root-path.test.mjs`: the doctor line, the client checks and the PATH check.
- [x] 1.5 The overlap of the root with the Calmer home: `tests/seams/worktrees-root.test.mjs` for the predicate, `tests/config/worktrees-root-lock.test.mjs` for `calmer config set`, `tests/init/worktrees-root.test.mjs` for the answer of `calmer init` and `tests/worktrees/doctor-checks.test.mjs` for the failed check. Done: the four files exist and pass, with `tests/doctor/worktrees-root-path.test.mjs`.

## 2. Code

- [x] 2.1 `core/paths.mjs`: the root functions; `worktreesDir` uses the root.
- [x] 2.2 `assets/registry/worktrees.json`: the row `worktrees.root`, global layer only.
- [x] 2.3 `core/config/cmd-set.mjs`: the refusal and the real path.
- [x] 2.4 `core/init/worktrees-root.mjs` and `core/init/run.mjs`: the question and the record.
- [x] 2.5 `core/doctor-checks/worktrees-leases.mjs` and `core/doctor/pathdrops.mjs`: the root in use.
- [x] 2.6 `core/paths.mjs`: the predicate `worktreesRootOverlap`, and the `worktrees` entry of `homeTree` only while that folder is the root in use. Done: `core/paths.mjs:75` `worktreesRootOverlap`, `:85` and `:94` the `worktrees` entry while the root is the legacy folder; `tests/seams/worktrees-root.test.mjs`.
- [x] 2.7 The refusal of an overlapping folder in `core/config/cmd-set.mjs` and `core/init/worktrees-root.mjs`, and the failed check in `core/doctor-checks/worktrees-leases.mjs`. Done: `core/config/cmd-set.mjs:26`, `core/init/worktrees-root.mjs:30`, `core/doctor-checks/worktrees-leases.mjs:31`; `tests/config/worktrees-root-lock.test.mjs`, `tests/init/worktrees-root.test.mjs`, `tests/worktrees/doctor-checks.test.mjs`.

## 3. Specs and rows

- [x] 3.1 The deltas of `core-seams`, `config-registry`, `init-harness`, `worktrees-leases` and `doctor` name the worktrees root in place of the folder inside the home. Done: core-seams `specs/core/contracts/spec.md` (paths.mjs reader and overlap predicate requirements), config-registry `specs/config/keys/spec.md` (the `worktrees.root` row and the overlap refusal), init-harness `specs/init/menu/spec.md` (the question and its overlap refusal), doctor `specs/clients/doctor/spec.md` (the PATH roots and the root line) and worktrees-leases `specs/worktrees/lifecycle/spec.md` (D852, D895); `node tests/tools/openspec/cli.mjs check` is all ok.
- [x] 3.2 The mutation rows M800 to M819 in the tables of the owners of the code. Done: M800 to M806 and M813 to M817 in `tests/mutation/table/core-seams.mjs`, M807 and M808 in `config-registry.mjs`, M809 and M810 in `init-harness.mjs`, M811 and M812 in `worktrees-leases.mjs`, M818 and M819 in `doctor.mjs` against `tests/doctor/worktrees-root-path.test.mjs`; `node tests/mutation/run.mjs --only M818,M819` killed 2, survived 0, broken 0.

## 4. Proof

- [x] 4.1 Run the tests of the five areas and `npm run openspec:check`. Done: `node --test tests/seams tests/config tests/init tests/worktrees tests/doctor` gave 1421 tests, 1418 pass, 0 fail, 3 skipped; `node tests/tools/openspec/cli.mjs check` is all ok.

## 5. Review round 3

- [x] 5.1 The legacy folder test of `calmer init` (R3-WT-8, D1047): `core/init/legacy-work.mjs`, `tests/init/worktrees-root.test.mjs`, mutants M1605 to M1610 in `tests/mutation/table/init-harness.mjs`; pull request `fix/init-harness-r3wt8`.
- [x] 5.2 The OMP `worktree.base` and the Codex worktree root in `calmer doctor` (R3-WT-6, D1048, D1049): `core/worktrees/client-roots.mjs`, `core/doctor-checks/worktrees-leases.mjs`, `tests/worktrees/client-roots.test.mjs`, mutants M1611 to M1614 in `tests/mutation/table/worktrees-leases.mjs`, copy item RV-945; pull requests `fix/worktrees-leases-r3wt6` and `docs/docs-readme-rv-945-949`.
