## 1. Test first

- [x] 1.1 Add the red tests in `tests/gate/steps.test.mjs`, `tests/gate/verify.test.mjs`, `tests/gate/record.test.mjs` and `tests/gate/check.test.mjs`: exit 3 is unavailable, exit 0 passes, any other code fails, a push record accepts an unavailable step, and a release record refuses it with an empty allowed list.

## 2. Gate

- [x] 2.1 Add `e2e:clients` and `e2e:live` to `SCRIPT_STEPS` and `CHECK_STEPS`, and the exit-code report kind.
- [x] 2.2 Add `UNAVAILABLE_PREFIX` and `UNAVAILABLE_ALLOWED` (empty) to `verify.mjs` and make `entryProblems` honour them.
- [x] 2.3 Print an unavailable step as `unavailable (<reason>)` in `check.mjs`.

## 3. Proof

- [x] 3.1 Run `tests/gate`, `tests/repo-rules`, the OpenSpec check, the prefix guard and the strict validation of this change.
