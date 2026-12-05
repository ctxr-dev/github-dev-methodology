# Amend the prefix guard to refuse a branch that names no change

## Why

`prefix` read `openspec/ownership/<id>.json` at the base tip for the id after `<type>/` in the branch name, and returned no findings when that file did not exist. Any unknown, mistyped or suffixed branch id (`fix/doctor-r1`, `fix/ghost`) therefore passed with `prefix: ok`, whatever the branch touched.

## What changes

- MODIFIED `process/guards-text`, requirement "A branch stays inside the prefixes of its change": the change of a branch is the longest ownership id that equals the rest of the branch name or is followed by `-` in it; a branch that fits no id fails and the finding names the missing ownership file; a branch name that is not `<type>/<name>` fails; a `chore/ownership-<suffix>` branch passes only when every changed path is under `openspec/ownership/`, and an empty diff fails.
- `tests/tools/openspec/lib/branch-change.mjs` and `tests/tools/openspec/guards/prefix.mjs` implement the rule. `tests/openspec/prefix-branch.test.mjs` pins it through `check()`, and `tests/mutation/table/process-tooling-prefix.mjs` holds the mutation rows M490 to M496. They land in the pull request of the branch `fix/process-tooling-prefix-guard`.

## Capabilities

`process/guards-text` (modified).

## Impact

- A pull request whose head is not `<type>/<id>` or `<type>/<id>-<suffix>` for an id in `openspec/ownership`, or `chore/ownership-<suffix>`, no longer passes `prefix`.
- A suffixed branch is checked against the prefixes of its id instead of passing without a check.
