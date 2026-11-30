## Why

Every behaviour test of Calmer v2 needs one isolated place to run: an environment that cannot touch the owner's home, a stand-in for `gh`, a check that nothing leaks to a remote or to the disk, and a guard that fences live GitHub calls to one sandbox repository. Without a shared harness each slice would build its own, and a mistake would reach the owner's account or a foreign repository.

## What Changes

- Adds the capability `testing/harness`: the seven test layers and their commands, the sandbox environment, the sandbox copy of the product, the fake `gh`, the footprint helper, the live-guard, and the rule that security reviews are recorded gates.
- Adds the helper files `tests/helpers/{fake-gh,sandbox-env,sandbox-copy,footprint,live-guard}` and the sinks file of the slice.
- Later slices add their own handler files to the fake `gh`; this change owns the core and the first handlers.

## Impact

- Wave 2 (slice T1). Needs `rename-skeleton`, `core-seams` and `secrets-core`.
- `tests/helpers/sandbox-copy.mjs` is on the owner-merge list.
- Does not specify the local gate or the OpenSpec guards; `process-tooling` owns them.
