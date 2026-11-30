## Context

Slice GR of wave 3a (plan §8 reviewer scheme A and the watch loop). Policy lives in the core folders `core/reviewers` and `core/watch`, written against `changeHost.snapshot` and `changeHost.requestReviews`. The GitHub calls (`requestReviewsByLogin`, `markPullRequestReadyForReview`) sit in the review-requests provider file and the one snapshot query in `snapshot.mjs`.

## Decisions

- **Process fixed, reviewers configured.** `review.reviewers` is a named map `{kind, who, id, when, rules}`; kinds human, team and bot in v2.0.0; org layer by default, repo overrides. `rules` overrides only the rules the registry marks `per_reviewer`.
- **Draft-silent, observe, fill.** No request on a draft. On ready: wait `settle_seconds` (20; 0 with no native source), observe once, request only the gap with `requestReviewsByLogin {userLogins, botLogins, teamSlugs, union: true}`. Never remove, replace or dismiss; never the author, someone asked or someone who reviewed this head. People before teams (15 pending); teams by slug, never expanded; no rotation, no quorum. `when`: `always`, `{paths}`, `fallback`; CODEOWNERS from the base branch.
- **Re-requests.** Only reviewers with `changes_requested` on an older head, stale approvers and bots that do not review each push; once per head, within 3 rounds, after the reviewer's threads are fixed, outdated or answered. The rule is `planRerequests` in `core/round` (slice GO, signature frozen in wave 1); both `request-reviews` and `pr round` end in `changeHost.requestReviews`.
- **Failure words.** 403 "Upgrade your plan" is `unavailable`; permission failures are `unreadable`; viewer permission below WRITE means "native only"; a wanted name missing afterwards prints `request-ignored: <login>` and exits 1.
- **Identity.** Reviewers are stored with a node id (one read at add time) and matched on id and kind; `doctor` flags a changed id; no id means `unavailable`.
- **Snapshot.** Adds `headPushedAt`, `viewerPermission`, `checks[]` with `missing` rows, `reviews[]`, `threads[]` (`commenters[]`, `severity`), `requested[]`, `decision`, `history`; each person is `Person{id, login, kind, association, writeAccess}`. Write access for MEMBER and COLLABORATOR comes from one permission read per login and snapshot, with no cache file; a failed read makes the thread `unavailable`. Severity comes from the bot's first comment through the severity map; an unknown label or another actor's edit counts as top.
- **Watch.** Polls once per PR every 60 s ±15% from one snapshot, hands each snapshot to `attention` with `pollState{unknownReads}`, prints a line and fires an event only when `{verdict, event, reason, needs_you, exit}` changes, and derives no event itself. Exit: 0 merged, closed or scoped-ready, 4 needs you, 3 `--bounded`, 1 errors and queue exits. Waits print as "waiting 1.4 days on dana" with a one-business-day highlight.
- **Wake wrappers** are documented, not built.

## Risks

- GR and GO build in parallel on a frozen contract: the seed events golden is written by hand in wave 1 and the integration pass checks that GO's `attention` cases agree with it.
- A bot reviewer that acts on comments can be asked to approve by anyone who can comment; the real barrier for a gate is a ruleset that requires a person's approval.
