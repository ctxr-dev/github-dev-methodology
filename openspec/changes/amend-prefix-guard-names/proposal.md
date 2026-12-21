# Amend the prefix guard to refuse a branch that names no change

## Why

`prefix` read `openspec/ownership/<id>.json` at the base tip for the id after `<type>/` in the branch name, and returned no findings when that file did not exist. Any unknown, mistyped or suffixed branch id (`fix/doctor-r1`, `fix/ghost`) therefore passed with `prefix: ok`, whatever the branch touched.

## What changes

- MODIFIED `process/guards-text`, requirement "A branch stays inside the prefixes of its change": the path check names the change that the branch names. The longest-id rule, the failure of a branch that fits no id or is not `<type>/<name>`, and the `chore/ownership-<suffix>` rule are four ADDED requirements of this change in the same capability, because a requirement is at most 500 characters (D1087) and an amend change may add beside a MODIFIED requirement (D1093).
- `tests/tools/openspec/lib/branch-change.mjs` and `tests/tools/openspec/guards/prefix.mjs` implement the rule. `tests/openspec/prefix-branch.test.mjs` pins it through `check()`, and `tests/mutation/table/process-tooling-prefix.mjs` holds the mutation rows M490 to M496. They land in the pull request of the branch `fix/process-tooling-prefix-guard`.
- MODIFIED `process/guards-text`, requirement "One loader reads the ownership folder": a change that lists itself in `needs`, or changes whose `needs` form a cycle, are a finding that names the loop (`tests/tools/openspec/lib/need-cycles.mjs`, D1090).
- MODIFIED `process/guards-text`, requirement "Prefixes of two changes do not overlap": `disjoint` fails on an `ownerMerge` entry that matches no file, option by option (`tests/tools/openspec/lib/owner-merge-paths.mjs`, D1088). The list entry `contracts/clients.json`, a file that never existed, is now `contracts/*.json`.
- MODIFIED `process/guards-text`, requirement "Every requirement cites decisions and every scenario has Given, When and Then": `ledger` fails on a requirement over 500 characters without its Decisions line (`tests/tools/openspec/lib/requirement-length.mjs`, D1087). The requirements of the active amend changes that were over the limit keep one obligation each; their other obligations are ADDED requirements in those amend changes.
- MODIFIED `process/guards-text`, requirement "A change adds only to capabilities it owns": an `amend-*` change may also add requirements to a capability where it holds a MODIFIED requirement, so those ADDED requirements need no change that owns the capability (`tests/tools/openspec/lib/ownership-rules.mjs`, D1093). An ADDED section in a capability where the change modifies nothing, and every REMOVED or RENAMED section, still fail. The code, tests and mutation rows M3204, M3205 and M1814 to M1817 land in the pull request of the branch `fix/process-tooling-amend-adds`.
- The code, tests and mutation rows M1785 to M1797 land in the pull request of the branch `fix/process-tooling-r3ha4`.

## Capabilities

`process/guards-text` (modified).

## Impact

- A pull request whose head is not `<type>/<id>` or `<type>/<id>-<suffix>` for an id in `openspec/ownership`, or `chore/ownership-<suffix>`, no longer passes `prefix`.
- A suffixed branch is checked against the prefixes of its id instead of passing without a check.
