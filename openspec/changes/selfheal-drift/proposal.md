## Why

When `git`, `gh`, a client's hook interface or the GitHub API changes under Calmer, its locks can silently stop working. The owner asked that Calmer notice such drift and offer the user a way to fix Calmer itself (option B of the self-healing report). Slice DR (wave 3b) delivers it.

## What Changes

- A contracts table with read-only probes behind an allowlist, in three tiers: session, doctor and runtime.
- `capAuthority`, which can only lower a client's `scoped` authority to `ask` while a lock row is broken.
- `calmer drift` and `calmer drift report <id>`: groups, a redacted local report, a short plain-language notice and a lifecycle.
- Contract rows for client floors, lock patterns, the deny form and the secret-pattern data.
- Capabilities: `selfheal/drift`, `selfheal/contracts`.

## Impact

- Wave 3b. Needs `config-registry`, `request-layer`, `authority-core`, `launcher-clients-fence`, `work-items`, `change-host`, `reviewers-watch` and `secrets-controls`.
- Drift exports its redactor and report reader to the `contribute` flow.
- Out of scope (v2.1): the CI deprecation watch, the hook heartbeat and G1 drift tracking.
