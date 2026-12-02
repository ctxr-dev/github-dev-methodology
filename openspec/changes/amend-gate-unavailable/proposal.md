## Why

`npm run e2e:clients` and `npm run e2e:live` exit 3 when a prerequisite is missing: a client is the ancestor, the agent token cannot be read, or the sandbox repository cannot be reached. The gate has no step for them, so `npm run check` neither runs them nor says that they were unavailable. The gate also has no entry shape for a step that could not run for a reason of the machine, so a local run would have to call it either failed or green. The owner decided that a local run reports such a step as unavailable and does not fail, and that a release never accepts one.

## What changes

- MODIFIED `process/local-gate`, requirement "Check runs the steps on an export and records counts from reports": `check` also runs `e2e:clients` and `e2e:live`, which report through their exit code: 0 is a pass, 3 is recorded as `{name, notRun: "unavailable: <reason>"}` and any other non-zero code is a failure.
- MODIFIED `process/local-gate`, requirement "Verify accepts only a complete record of this tree": an unavailable step does not fail a push or a merge record, and a release record refuses it unless the step is named on `UNAVAILABLE_ALLOWED` in `tests/tools/gate/verify.mjs`; that list is empty.
- `tests/tools/gate/steps.mjs`: the two steps in `SCRIPT_STEPS` with the report kind `exit`.
- `tests/tools/gate/verify.mjs`: `UNAVAILABLE_PREFIX`, `UNAVAILABLE_ALLOWED` and the two steps in `CHECK_STEPS`.
- `tests/tools/gate/check.mjs`: prints an unavailable step as `unavailable (<reason>)`.

## Out of scope

- The `check` step list of the contribute check record in the Calmer plugin, which keeps its own five names.
- Running the two runners: the owner runs `e2e:clients` in a plain terminal and `e2e:live` with the sandbox and the agent token.

## Impact

- A release record cannot be written until `e2e:clients` and `e2e:live` have run green on the release tree, in the `check` section and in their own two sections.
- A local `npm run check` under a client or without the token passes and prints the unavailable steps.
