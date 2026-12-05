## 1. Test first

- [x] 1.1 `tests/seams/worktrees-root.test.mjs`: the visible default, the legacy fallback, a recorded root, values that are not honoured and the environment that does not move the root.
- [x] 1.2 `tests/config/worktrees-root-lock.test.mjs`: a terminal sets the root and the real path is stored; every client, and a run without a terminal, is refused for set, unset and apply.
- [x] 1.3 `tests/init/worktrees-root.test.mjs`: the question, the default answer, a typed answer, a root kept, a legacy folder that holds work, and the runs under a client.
- [x] 1.4 `tests/worktrees/doctor-checks.test.mjs` and `tests/doctor/worktrees-root-path.test.mjs`: the doctor line, the client checks and the PATH check.

## 2. Code

- [x] 2.1 `core/paths.mjs`: the root functions; `worktreesDir` uses the root.
- [x] 2.2 `assets/registry/worktrees.json`: the row `worktrees.root`, global layer only.
- [x] 2.3 `core/config/cmd-set.mjs`: the refusal and the real path.
- [x] 2.4 `core/init/worktrees-root.mjs` and `core/init/run.mjs`: the question and the record.
- [x] 2.5 `core/doctor-checks/worktrees-leases.mjs` and `core/doctor/pathdrops.mjs`: the root in use.

## 3. Proof

- [ ] 3.1 Run the tests of the five areas and `npm run openspec:check`.
