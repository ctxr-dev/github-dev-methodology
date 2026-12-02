## Why

Calmer needs one place that knows how GitHub models a pull request, a merge and a write, so that the neutral core, the authority locks and the reviewer policy never name GitHub. Wave 3a slice GC builds that place: the GitHub change host, its operation classes, the merge rules and the size check.

## What Changes

- Adds the GitHub change host behind the neutral `changeHost` port: provider selection by host, the mapping of GitHub words to neutral values, `refUrl`, scope facts and the review writes (`reviewers/change-host`).
- Adds the operation data that classifies every GitHub write for the locks, the `admin` class and the generator that refuses unclassified names (`locks/operation-classes`).
- Adds the merge rules: automatic paths need a successful required check, merges are bound to the head sha, the scoped dependency merge, the read-only merge queue and stack views, the title lint, the disclosure answer, the governance table with the stored fingerprint of the rules, and the rename line that offers `calmer config move` (`merge/rules`).
- Adds the size check and the splitting guide rules (`splitting/size-check`).
- Commands: `calmer pr check`, `calmer merge`, `calmer stack status`.

## Capabilities

### New Capabilities

- `reviewers/change-host`: the GitHub change host behind the neutral port.
- `locks/operation-classes`: the classes of every GitHub write and the generator that enforces them.
- `merge/rules`: when and how a pull request is merged, and what `doctor` reads about the server's rules.
- `splitting/size-check`: the size check and the splitting guide.

### Modified Capabilities

None.

## Impact

- Provider files under `plugins/calmer/skills/calmer/scripts/providers/github/` (change host, merge, merge queue, governance, stack status, the guard data and `mapping.json`), the size module, three commands and the registry topics `pull-requests` and `transparency`.
- One file in the repository layer, `fingerprint.json`, with the sink kind `change-host-fingerprint` in `assets/sinks/change-host.json`; the writer is `core/merge/governance-record.mjs`.
- The merge and guard files are on the owner-merge list (D447).
- Needs `config-registry`, `request-layer`, `authority-core` and `test-harness`; wave 3a.
