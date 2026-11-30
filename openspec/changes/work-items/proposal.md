## Why

Calmer's GitHub tracker needs one provider that creates plans as issues, validates issues, labels and hierarchy, enforces acceptance and readiness rules, and treats forge text as untrusted. The plan puts it in slice GI (wave 3a). It must work without writing any file into the user's repository.

## What Changes

- Plan sync (`calmer plan sync <manifest> [--dry-run]`): a ledger-first, GraphQL-based, idempotent creation of issues with types, parents, labels, fields, blockers and iterations, read back after the write.
- Validation (`validate issues`, `validate tree [--up]`, `validate labels`): acceptance rules, the ten-point readiness rubric in three modes, sizes per profile, labels, and claims that refuse open blockers.
- Untrusted forge text: wrapping, marker stripping and the flag on `VERIFY:` lines.
- `iterations extend` with a preview and confirmation.
- Capabilities: `tracker/work-items`, `tracker/plan-sync`.

## Impact

- Wave 3a. Needs `config-registry`, `request-layer` and `test-harness`.
- The context pack and `status` (slice S, `status-context-split`) read through the optional `ctx.contextPack` capability and do not belong to this change.
- Out of scope: the triage and stale lifecycle (v2.1) and any tracker adapter for Jira or other tools (the agent drives those).
