# Decisions: selfheal

## Naming, Jira, evals (owner answers 2026-11-24; reports: naming-conventions.md, jira-access.md, evals-adoption.md)

- **D179** `active` Self-healing principle (owner): when an external surface Calmer depends on (acli, gh, git, the client hook APIs, GitHub REST/GraphQL) changes and the methodology drifts from it, Calmer must detect it and propose to the user to work on a fix of Calmer itself. This is how the system evolves. Design pending (SelfHeal).

## Tracker access is agent-driven, not hard-coded (owner 2026-11-24) — SUPERSEDES "Jira option A"

- **D190** `active` Same principle for self-healing: integrations the agent drives adapt by reading docs; only Calmer's own fixed dependencies (git, gh, client hook APIs, GitHub REST/GraphQL) need drift probes.

## Self-healing (owner answers 2026-11-24; report: local://selfheal.md, prototype local://selfheal-proto.tgz)

- **D191** `active` Option B in v2.0.0 (~640 source lines, ~107 tests):
  - a data-only `assets/contracts.json` (about 30 rows), with read-only probes behind an allowlist;
  - three tiers: a session tier at most once per 24 h, a doctor tier, and a runtime tier (a hook-payload canary plus failure classification);
  - GitHub GraphQL document validation, deprecation introspection and a merge-class mutation watch, via the scheduler;
  - `capAuthority` can only lower authority to "ask every time" for broken lock rows; only a passing check lifts it;
  - `calmer drift` and `calmer drift report <id>` write a redacted local report;
  - a plain-language session notice of ≤ 500 chars;
  - the lifecycle open → reported | dismissed → resolved.
- **D192** `active` Filing the report as an issue or PR on Calmer needs a second yes and the user's normal authority. It is specified only; the helper comes in v2.1, together with the CI deprecation watch, the hook heartbeat and G1 drift tracking.
- **D193** `active` When the active profile does not use GitHub (the built-in default "branches and worktrees only"), GitHub probes do not run at all; only git and the clients are checked.
- **D194** `active` Stated limit: probes catch about 1 in 5 changes before harm and 1 in 5 after the first failure; about 3 in 5 are invisible to probes. The locks, `onFailure:"block"` and the evals do the real protecting.
