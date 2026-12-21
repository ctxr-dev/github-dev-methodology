# Decisions: reviewers

## GitHub provider, batch C

- **D023** `active` E14: (1) `rdm doctor` reads rulesets/branch protection read-only and prints a plain table (enabled / missing / meaning). rdm never writes server settings. Additionally: rdm stores a fingerprint of the server-side state it last read (rulesets, branch protection, merge methods, auto-merge, delete-branch-on-merge, issue types/fields, labels) in the repo layer; when a later read detects a change, the agent asks the user whether to refetch and adjust the local repo config (diff shown), never silently.
- **D025** `active` E16: init question (review SLO / draft-first / per-author cap: on, advisory, off).

## GitHub provider, batch D

- **D030** `active` E19: init question (AI review advisory / AI gate with logged override / AI approvals count). The user can override per session explicitly, and the agent must follow that session instruction.

## Client capabilities (local://client-capabilities-2026.md) — design implications to adopt

- **D075** `active` PR watch: one `rdm pr watch --events` plus a per-client wake wrapper.

## Competitive review (local://comp-synthesis.md) — owner answers

- **D107** `active` Reviewers are pluggable. The methodology defines only the review PROCESS (rounds, verdict semantics, sha binding, evidence, escalation). Who reviews and how is configuration, at the global, org or repo layer: a named list of reviewers, each with a kind (human login, bot login, CLI command, MCP tool, client subagent), how it is invoked, how its verdict is read, and per-reviewer overrides of the overridable review rules (round cap, severity mapping, blocking vs advisory, timeout). Different teams and people can define different reviewers. The key registry marks which review rules are overridable per reviewer; the rest are fixed.

## Key-point review part 2 (config + init) — owner answers

- **D121** `active` Reviewers live at the org layer by default, with repo overrides; init suggests reviewers seen in PR history. Constraints the design must respect:
  - many companies assign reviewers automatically (CODEOWNERS with teams, GitHub auto-assignment rules), so Calmer must work with that and never fight it;
  - the user can name specific people to always request at any layer (team lead, an experienced dev);
  - draft-first: no reviewers are requested while the PR is a draft; requests happen only when it goes ready-for-review.
  Research the best practices before locking the design (ReviewerAssignment).

## Layered init model (owner answers, SUPERSEDES the earlier "repo snapshot = full explicit copy, upper layers are templates only" and "accept-all screen" designs)

- **D132** `active` Review SLO setting removed. `status` shows how long each PR has waited for review and highlights waits longer than 1 business day. The per-person cap is 5 (warning only).
- **D133** `active` Reviewer scheme A is accepted (observe then fill, `when`: always/paths/fallback, draft guard, stale-only re-request, soft caps, `unavailable` for plan-gated 403).

## Init copy review (local://init-copy.md) — owner answers

- **D161** `active` Q6.4 is merged into Q4.10: one limit, "how many agent PRs may wait for you at once", 5, warning only.
- **D163** `active` Reviewers: init loops "Add another reviewer?". The v2.0.0 kinds are human, GitHub team and bot; command and AI helper come in v2.1, MCP later. The v2.0.0 copy offers only the v2.0.0 kinds.

## Plan rev 3 review (owner answers 2026-11-24; reports: local://plan3-review-{arch,reliability,simplicity}.md)

- **D204** `active` GitHub hosts: a global key `provider.github.hosts` (default `[github.com]`) lets GitHub Enterprise opt in; doctor probes the host's capabilities.

## appendix §F3: the readings of this plan

- **D724** `plan-reading` **17(bk) What a clean bot review of a gate thread means.** The decision says that a gate thread counts as open, whoever resolved it, until it is outdated and the bot has a review on the current head with no open top-severity thread, or the user logs an override. This plan reads a bot review on the current head as an entry of `reviews[]` by that bot with `sha` equal to the head and a state that is not dismissed, and a top-severity thread as an open thread of that bot whose `severity` is `top` (§8). Who resolved the thread is not read, and `resolvedBy` is not in the snapshot.
- **D728** `plan-reading` **17(bo) What a thread's severity is and what an edit is.** The decision says that `severity` is a neutral value that is read from the bot's first comment and counts as top when another actor edited that comment. This plan reads the neutral values as `top` and `lower`, an unknown label as `top` (§8), and an edit by another actor as an `editor` that is not the bot; where wave 0 finds that the review-comment type does not expose `editor`, every bot thread counts as `top`.

## The watch reads the end of a pull request, the lease and the agent's turn (review round 2, 2026-12-12)

- **D970** `active` The watch reads `merged` and `closed` of the pull request from the snapshot, and a merged or closed pull request has the queue state `merged` or `closed` ahead of any queue entry. The watch infers `left_queue` from two reads in a row: a pull request that held a queue entry in an earlier read and shows none in two consecutive reads has left the queue without a merge, with exit 1. One empty read is not enough, because a queue entry can be missing for a moment. Stated limit: a watch that starts after the dequeue never saw the queue entry, so it cannot tell a pull request that left the queue from one that never entered it, and it reports the ordinary state of the open pull request. Pull request `fix/reviewers-watch-r2` (#743).
- **D971** `active` The lease that the watch hands to attention is the lease of the watched pull request and no other. The watch looks up once per watch, for the branch of the lease, which pull request the branch carries, and keeps the lease only when that pull request is the watched one. A failed lookup, an empty answer or a host with no such lookup means no lease, so a red or a change request on a pull request that the lease does not cover goes to the user and never to the agent. Pull request `fix/reviewers-watch-r2` (#743).
- **D972** `active` An `agent` verdict ends the watch at once with exit 3. The next move is the agent's own (a red, a conflict or a stale approval), so the watch prints no `(waiting ...)` text and no `still waiting` line, because there is nobody to wait for. The last line names the cause, and exit 3 then means that the agent acts and calls the watch again. Pull request `fix/reviewers-watch-r2` (#743).

## Provider names and request read-back (review round 3, rows R3-OU-1, R3-OU-2 and R3-OU-3)

- **D1037** `active` The snapshot names people and teams the way every other layer does, at the provider boundary. GitHub sends a bot login without `[bot]` (`dependabot`, `copilot-pull-request-reviewer`) and a team slug without its organisation (`core`), while the scoped allowlist, the reviewer config, the request mutation and the guard all use `name[bot]` and `org/slug`. `buildSnapshot` therefore turns a bot login into `login[bot]` and a team slug into `organization/slug` in every person, pending request, asked row, thread author and assignee, and the query asks `organization { login }` on a team. A name that already has the long form stays as it is, so the step is idempotent. Pull request `fix/reviewers-watch-r3`.
- **D1038** `active` After a request, a wanted name counts as present when the new read holds the same identity, and an identity is the kind (person, bot or team) with the lower-case name; a bot ignores its `[bot]` suffix. The read-back of `pr request-reviews` and the `re-request` step of `pr round --apply` use that one comparison, so a request that GitHub recorded is never reported as `request-ignored`, and a person who has the login of a bot never stands for the bot. Pull request `fix/reviewers-watch-r3`.

## Review round 4: team requests, the first-seen clock and the people-only wait (row M2, M4, M5, area ou)

- **D1137** `active` The review of round 4 for reviewers-watch (row M2, area ou) puts a team that was asked and has not answered into `snapshot.requested` as a person row: the node id of the team, the name `org/slug` and the kind `unknown`, with the time of its request from the timeline. Before, only `review.requestedTeams` held it, so a configured team that was asked gave `ready` in attention, was planned again and was sent again by a repeated apply. Outcomes already match a configured team by id, so no outcome code changes. The 15 pending requests of the request limit count a team that is both a row and a requested team once. Cites D1037, D1038.
- **D1138** `active` The review of round 4 for reviewers-watch (row M4, area ou) stores the first time a head was seen, because the two 15-minute windows (a silent bot, a check that never reports) start from `headPushedAt` and each `pr watch --bounded` call is a new process that read the clock again from zero. `pr watch` wraps the change host so the first sighting of a pull request and head is kept in the atomic kind `first-seen` (`state/first-seen/<pull request digest>-<head digest>.json`, sink `assets/sinks/reviewers-watch.json`). A push time that GitHub reports and that is earlier than the stored time wins, and the file of a replaced head is removed. A runtime with no home or no atomic store keeps the host as it is.
- **D1139** `active` The review of round 4 for reviewers-watch (row M5, area ou) ends a wait that only people hold. When the verdict is `review_pending` and every pending outcome is a person or a team, `pr watch` prints the approved line "PR {pr} waits on {who} since {time}, nothing for you yet." (RV-1065, no extra line with `--events`), releases the lease of the watched pull request through the same work-key release as the closed-contribution watch, and exits 0. Exit 0 is the reading of this row, because the exit table fixes only 3 for `--bounded`, 4 for needs-you and 1 for errors. A running check, a queue entry and a bot inside its window keep the watch polling. Cites D132, D225.

## Review round 5: the composed head clock, json output, the unasked person and the failure class (rows R5-OU-1, R5-OU-6, R5-OU-7 and R5-OU-9, area ou)

- **D1209** `active` The review of round 5 for reviewers-watch (finding R5-OU-1, high, area ou) wires the persisted first-seen clock of D1138 into the composition root. Only `pr watch` wrapped the change host, so `merge`, `pr request-reviews`, `pr round` and `status` read a per-process clock: with a silent advisory bot `pr watch` said ready at the end of the window while the merge gate kept waiting for the bot. `bootstrap.mjs` now hands out the change host wrapped once by `withFirstSeen`, the wrapper returns a host it already wrapped and a null host unchanged, and `isFirstSeen` tells a wrapped host. The wiring and its test belong to core-seams, the idempotent wrapper to reviewers-watch, and both land together. Cites D1138.
- **D1210** `active` The review of round 5 for reviewers-watch (finding R5-OU-6, medium, area ou) makes `pr watch` with the global `--json` print only JSON on stdout. The dispatcher strips the global flag before the command runs, so the own switch `--json` of the command was never reached and text lines were printed between the JSON lines and the envelope. The command now reads the global flag as well as its own switch and `--events`, and a text line that cannot be JSON (the failure of a lease release, the end of a contribution) goes to stderr. Cites D1139.
- **D1211** `active` The review of round 5 for reviewers-watch (finding R5-OU-7, medium, area ou) reads the wait on people only as a wait on people who were asked. A configured blocking person with no review of the head and no open request is pending in attention, so the watch printed "nothing for you yet" and released the lease for a person that nobody had notified. A configured person who was not requested is now the agent's turn: the watch ends with exit 3 and keeps the lease, and the line of D1139 is printed only when every pending person or team has an open request. Cites D1139.
- **D1213** `active` The review of round 5 for reviewers-watch and outcomes-attention (finding R5-OU-9, medium, area ou) gives the free infrastructure rerun of D225 and D228 a reader and a writer. The snapshot set `failureClass` to null on every check and no rule read it, so a first-attempt `timed_out` or `cancelled` run at the CI cap was handed off. The snapshot now sets `failureClass` to `infra` for timed out and cancelled runs, `test` for a failure and null otherwise, and the round budget does not name `round_cap_ci` while every red run is `infra` on attempt 1. A real failure, or any run after the first attempt, spends the cap. The producer and the consumer land together. Cites D225, D228.

## Review round 5, low findings: the waiting line, the clock record and its folder (rows R5-OU-17 to R5-OU-19, area ou)

- **D1225** `active` The review of round 5 for reviewers-watch (finding R5-OU-17, low, area ou) makes the waiting line of the watch name every party that still waits on a person. The line named one party, so a pull request with two pending reviewers showed one name and a request time that was not the oldest. `core/watch/people-wait.mjs` now builds the list from the pending outcomes and the requested rows of the snapshot, drops duplicates and gives the oldest request time of the group, and `commands/pr-watch.mjs` hands it the snapshot and the configured reviewers. The approved copy PW-WAITS is unchanged and `{who}` holds the list. Mutants M2710 to M2712.
- **D1226** `active` The review of round 5 for reviewers-watch (finding R5-OU-18, low, area ou) keeps a damaged first-seen clock from stopping the watch. A record that held null, or a record that could not be written, ended the watch with an error. `core/reviewers/first-seen.mjs` now replaces a record whose value is null, and `withFirstSeen` keeps the clock of the process when the record cannot be read or written. The record is a convenience for a later run and never a reason to stop. Mutants M2713 and M2714.
- **D1227** `active` The review of round 5 for reviewers-watch (finding R5-OU-19, low, area ou) bounds the folder of first-seen records. The folder got one file per head and never shrank. On the first sighting of a head, `core/reviewers/first-seen.mjs` now removes the records that were not written for 30 days. A read never sweeps and a young record stays, so a watched head keeps its clock. Mutants M2715 to M2717.
