# Decisions: leases

## Config / install / rename (locked earlier)

- **D005** `active` Lock/lease registry must explicitly list worktrees; fault-tolerant design per LockingResearch.

## GitHub provider, batch D

- **D033** `active` E22: init question for claims/WIP caps. (Invisible identity marker superseded: dropped, see Agent identity and Session handoff.)

## Worktree leases, batch E

- **D038** `history` (superseded by D062) Scope superseded by Session handoff below (no liveness ladder, heartbeat, SessionEnd hooks, leases.json or TTL).
- **D039** `active` Unknown holder: ask once; takeover via `adopt --confirm` after owner confirmation.

## Stacked PRs (local://stacking-tools.md)

- **D051** `deferred` Stack-affine: one session leases the whole stack in one worktree; parallelism via independent stacks.
  - **v2.1 (§17):** stack writes (opt-in, after the live write proof; Calmer's own thin layer and the native atomic merge path only; a rebased stack is pushed by Calmer's own command after a preview, never by an agent's `git push --force`)

## Agent identity (local://agent-identity.md) — owner answers

- **D057** `active` Owner rejects HMAC pseudonyms as overcomplicated. Keep it simple; no overengineering.
- **D059** `active` Cross-client takeover (e.g. Claude continuing OMP work): ask the user.
- **D060** `active` Discovery: list API authoritative; search only for crash reconciliation.
- **D061** `active` O1 marker: dropped entirely (no body marker, no ledger, no HMAC). `plan sync` idempotency marker `<!-- rdm:plan=<plan_id>:<key> -->` stays (different job).

## Session handoff (local://session-handoff.md) — owner answers

- **D062** `active` Minimal design, variant B: NO liveness probes in v2.0.0. Lease record `{key, branch, epoch, state, client, session_id, created_at}` (+ `creator_pid` while `creating`). No heartbeat, no TTL (TTL init question removed), no machine/boot/pid evidence, no SessionEnd hooks.
- **D063** `active` Lease keyed by work key parsed from the branch (`^(\d+)-` → issue number, else the whole last segment); `add` reuses an existing `rdm/*/<key>-*` branch and refuses a second branch for the same key.
- **D064** `active` Adopt silently only when: same session id, or lease `released`. Everything else asks once (crash, new session, other client, remote-only PR by me, untracked worktree). Another login's PR: do not touch. Assigned to another login: ask, default no.
- **D065** `active` No `handoff` command: `release` is the handoff. Probes (omp session lease, claude agents --json) are a later addition.
- **D066** `active` Other client with an ended session: ask once.
- **D067** `active` No `leases.json`; `rdm worktrees list` derives the table from the chains.
- **D068** `active` v2.0.0 lease scope: registry, claim-before-git, add, release, adopt (--confirm), list, repair, gc-state, prune.

## Client capabilities (local://client-capabilities-2026.md) — design implications to adopt

- **D070** `active` SessionEnd and liveness probes: not used in v2.0.0 (see Session handoff).
- **D072** `active` Leases key on the root session id; OMP subagents are not leased (only agent.kind main).

## Worktree identity check (experiment 2026-11-24, git 2.56.1, throwaway repo)

- **D148** `active` 5. Worktree → lease mapping uses the recorded `path` and `common_dir`, not the branch. Detached worktrees (Codex default) have an empty branch, so the key cannot come from the branch there. `status` shows a detached worktree that has no lease as foreign or untracked.
