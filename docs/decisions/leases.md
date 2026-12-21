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

## Work start, branch names and closed leases (fix round 1b, 2026-12-05)

- **D807** `active` `calmer work` renders a new branch name through the naming engine: the pattern `naming.branch`, the key, `--type`, and a title taken from `--title` or else from the tracker issue. A name that another key already holds gets the next numeric suffix, so two keys never share a name. A pattern that needs a value the command cannot supply stops with the usage exit, names `--title`, `--type` and `--branch`, and writes no lease. The key shape comes from `naming.key_pattern`, read when a command needs it, so a corrupt layer fails only the commands that read a key. Limit: the title of the tracker issue is read only for a numeric key. See D175 and D177.
- **D808** `active` `calmer work` applies `readiness.mode` before any claim or lease record, to the tracker issue or to the first 64 KB of the `--brief-file` text: `block` refuses with the not-ready exit and the failing points, `ask` stops with the needs-user exit until `--confirm`, and `warn`, the default, starts and prints the failing points before the lease lines. An epic is not scored. Limit: a brief start under `warn` leaves the advice to the context pack.
- **D809** `active` A branch name that holds two work keys stops `calmer worktrees add` and `calmer adopt` with the needs-user exit; `worktrees add --key` says which key. The naming parser `findKey` is the only reader of a key in a branch name. `calmer worktrees list` raises an alert for a held lease whose pull request is merged or closed or whose issue is closed, and lists my open pull requests that have no local worktree. The composition root supplies the file-system type (the mount table on macOS, `stat -f` on Linux) and the gh login, which is read only when a command asks for it.
- **D828** `active` `calmer work` prints the same context pack when the session already holds the key and its worktree exists. It writes no lease record, builds the pack from `--brief-file` when one is given, and prints the pack after the lease and worktree lines, so a second run in the same session gets the same facts as the first.
- **D889** `active` `calmer worktrees list` reads the provider only for the remote-only rows. When that read fails, for example because the settings layer is damaged, it still prints every other row, leaves the remote-only rows empty and adds one alert that names the cause: a failed read of my pull requests never fails the list.
- **D890** `active` The survival of a Calmer-locked worktree under each client's own cleanup (the requirement "A Calmer-locked worktree survives every sweep", task 3.3 of `worktrees-leases`) is proven by the hermetic suite for `git worktree prune` only, and the three client runs are recorded "not run", never green. The only cleanup commands the clients list are `omp worktree clear` and `omp gc`: `omp worktree clear` removes the managed worktrees of the OMP home it runs in, and with `--all` it removes live ones too. `claude` lists `--worktree` and no cleanup command, and `codex` lists none. A hermetic test starts no client against a home that holds live sessions, so no client cleanup runs there. The run of each client's own cleanup is left to the cleanup scenario of the live e2e suite, which the e2e spec says covers sweep survival: it starts each client with an isolated config dir, so a wrong isolation cannot clear the worktrees of other sessions. Limit: until that scenario runs, a client that removes a locked worktree by a means other than `git worktree prune` is not covered, and the record "not run" is the whole result for Claude Code, Codex and OMP.
- **D891** `active` Task 4.3 of `worktrees-leases` closes with the limit of D890 and with the no-origin folder move built from the stored first commit (D002, D145). `calmer doctor` stores `{ v: 2, rootCommit }` in `fingerprint.json` beside the layer of a repository with no origin, once and never rewritten, and in a folder that has no layer it offers `calmer config move local/<old> local/<new>` for every other local layer whose stored first commit is the same. `calmer config move` takes the `local/<16 hex digits>` names. Limit: a first commit is stored only when `doctor` runs on the repository while its layer holds settings, so a folder that moved before any such run, and a layer that holds no settings, give `doctor` nothing to match.
- **D880** `active` The review of round 1 settles which session a preview binds. A preview binds the session that a client supplied, and none where no client did, so a shell that no client names makes a preview that any such shell can apply, as for every other preview. The runtime of the worktrees commands keeps both sessions: `session`, which falls back to the invented `terminal-<ppid>` because a lease needs an owner, and `clientSession`, which is `null` for that shell. The kit carries `clientSession` next to `holder`, and the cleanup preview and its apply take `kit.clientSession` where they took the holder. A preview made under one client session is still refused under another, and the holder of a subagent is still its root session, because the binding of a preview reads `parentId` before `id`.

## Review round 7: the lines above the pack (row R7-WT-7, area wt)

- **D1318** `active` The review of round 7 for status-context-split (finding R7-WT-7, low, area wt) settles what the pack limit counts. `calmer work` prints the lease, branch and worktree lines first and the context pack below them, and the limit `context.pack_max_chars` (4,000 by default, see D1317) counts the pack only. The lease, branch and worktree lines are therefore never cut by it, and the spec says so where it had listed them as pack content. The pack is cut by dropping its last lines, never the lines above it. Mutants M3156 to M3158.
