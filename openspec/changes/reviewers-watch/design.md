## Context

Slice GR of wave 3a (plan §8 reviewer scheme A and the watch loop). Policy lives in the core folders `core/reviewers` and `core/watch`, written against `changeHost.snapshot` and `changeHost.requestReviews`. The GitHub calls (`requestReviewsByLogin`, `markPullRequestReadyForReview`) sit in the review-requests provider file and the one snapshot query in `snapshot.mjs`.

## Decisions

- **Process fixed, reviewers configured.** `review.reviewers` is a named map `{kind, who, id, when, rules}`; kinds human, team and bot in v2.0.0; org layer by default, repo overrides. `rules` overrides only the rules the registry marks `per_reviewer`.
- **Draft-silent, observe, fill.** No request on a draft. On ready: wait `settle_seconds` (20; 0 with no native source), observe once, request only the gap with `requestReviewsByLogin {userLogins, botLogins, teamSlugs, union: true}`. Never remove, replace or dismiss; never the author, someone asked or someone who reviewed this head. People before teams (15 pending); teams by slug, never expanded; no rotation, no quorum. `when`: `always`, `{paths}`, `fallback`; CODEOWNERS from the base branch.
- **Re-requests.** Only reviewers with `changes_requested` on an older head, stale approvers and bots that do not review each push; once per head, within 3 rounds, after the reviewer's threads are fixed, outdated or answered. The rule is `planRerequests` in `core/round` (slice GO, signature frozen in wave 1); both `request-reviews` and `pr round` end in `changeHost.requestReviews`.
- **Failure words.** 403 "Upgrade your plan" is `unavailable`; permission failures are `unreadable`; viewer permission below WRITE means "native only"; a wanted name missing afterwards prints `request-ignored: <login>` and exits 1.
- **Identity.** Reviewers are stored with a node id (one read at add time) and matched on id and kind; `doctor` flags a changed id; no id means `unavailable`.
- **Snapshot.** Adds `headPushedAt`, `viewerPermission`, `checks[]` with `missing` rows, `reviews[]`, `threads[]` (`commenters[]`, `severity`), `requested[]`, `decision`, `history`; each person is `Person{id, login, kind, association, writeAccess}`. Write access for MEMBER and COLLABORATOR comes from one permission read per login and snapshot, with no cache file; a failed read makes the thread `unavailable`. Severity comes from the bot's first comment through the severity map; an unknown label or another actor's edit counts as top.
- **Watch.** Polls once per PR every 60 s ±15% from one snapshot, hands each snapshot to `attention` with `pollState{unknownReads}`, prints a line and fires an event only when `{verdict, event, reason, needs_you, exit}` changes, and derives no event itself. Exit: 0 merged, closed or scoped-ready, 4 needs you, 3 `--bounded`, 1 errors and queue exits. `attention` returns exit 3 for the verdicts agent and waiting, so an exit of 3 means not done: the loop keeps polling and only `--bounded` ends it with 3, while every other exit ends the watch at once. Waits print as "waiting 1.4 days on dana" with a one-business-day highlight.
- **Wake wrappers** are documented, not built.

## Risks

- GR and GO build in parallel on a frozen contract: the seed events golden is written by hand in wave 1 and the integration pass checks that GO's `attention` cases agree with it.
- A bot reviewer that acts on comments can be asked to approve by anyone who can comment; the real barrier for a gate is a ruleset that requires a person's approval.

## Contract for change-host

This section is the agreement between this change and change-host. change-host builds the GitHub `changeHost` from the functions named here, and a shape changes only in both changes together.

**snapshot.** `readSnapshot({ graphql, rest, ref, mapping, severityMap, seen, now })` in `providers/github/snapshot.mjs` returns the frozen snapshot. `ref` is `{ id, host, owner, repo, number }` and `id` is written `host/owner/repo#number`. `graphql(query, variables)` returns `data` and throws on a GraphQL error or an HTTP error (an HTTP error carries `status`). `rest(path)` returns the parsed body for a path that starts with `/repos/` and throws in the same way. `severityMap` is the `severity_map` of the review registry file (outcomes-attention): a label in lower case mapped to `top` or `lower`. `seen` is one `Map` for the whole process, so the first time that Calmer saw a head survives between polls; it defaults to a module-level `Map`. Two limits throw `SnapshotLimitError`: more than 100 review threads, and more than 100 check contexts on the head. A thread with more than 100 comments is marked `unavailable` instead.

**Optional additions to the frozen snapshot.** `checkSnapshot` accepts them and no frozen consumer reads them.
- `snapshot.review = { nodeId, readyAt, asked[], assignees[], requestedTeams[], paths[], pathsComplete, codeowners, rules[] }`. `nodeId` is the GraphQL node id of the pull request. `readyAt` is the time of the last ready event, or null. `asked[]` holds `{ kind: human|bot|team, id, login, at }` for each reviewer asked since ready and not removed again, including a team that GitHub swapped for its members. `assignees[]` are persons. `requestedTeams[]` are `{ id, slug }`. `paths[]` are the changed files, and `pathsComplete` is false when the list was cut at 100. `codeowners` is null when the repository has no CODEOWNERS file and otherwise the owners of the changed paths. `rules[]` lists the native review rules that are on, by neutral name; today that is `copilot_code_review`.
- `threads[].unavailable` is `true` when a commenter's permission read failed or the thread has more than 100 comments, and the key is absent otherwise. outcomes-attention reads it as unavailable and never as outsider text.
- A person in `requested[]` or `review.assignees[]` carries `association: "none"` and `writeAccess: false`, because the request list has no association.

"Native source" means a CODEOWNERS file or a native review rule that is present: `review.codeowners` is not null, or `review.rules` is not empty. Only then does the runner wait `settle_seconds` after a ready request.

**requestReviews.** The frozen port has no `markReady` member and `checkProvider` rejects an unknown member, so the ready request rides on `requestReviews` as `ready: true`. `changeHost.requestReviews(ref, wanted)` receives `ref.nodeId` from the runner, which takes it from `snapshot.review.nodeId`, and `wanted = { userLogins, botLogins, teamSlugs, union: true, ready? }`. It calls `requestReviews(graphql, ref.nodeId, wanted)` from `providers/github/review-requests.mjs`. That function sends `markPullRequestReadyForReview` first when `ready` is true, and then one `requestReviewsByLogin` with `union: true`, forced whatever the caller passes. The mutation input travels as the one variable `input`. It returns `{ requested[], unavailable }`. A 403 whose message says "Upgrade your plan" gives `unavailable: true` and no error. Any other 403 throws `ReviewRequestError` with `state: "unreadable"`, and every other error is rethrown unchanged.

**mapping.json.** change-host owns `providers/github/mapping.json`. The snapshot needs these tables, with the host's own spelling as the key and the neutral word as the value:
- `personKind` (`User`, `Bot`, `Mannequin`), `association` (`OWNER`, `MEMBER`, `COLLABORATOR`, `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, `FIRST_TIMER`, `NONE`), `reviewState`, `decision`, `mergeState`, `viewerPermission`, `checkState` (the status of a check run), `checkResult` (the conclusion of a check run) and `queueState`.
- `rollup` and `statusContext`: a host state to `{ state, result }`.
- `rules`: a host rule type to a neutral rule name.
- `writePermissions`: the lower-case permission words that count as write access, `["write", "maintain", "admin"]`.

A word that is missing from a table gives the cautious value: person kind `unknown`, association `none`, merge state `unknown`, decision `none`, viewer permission `read`, review state `pending`, check state `running`, check result `failure` and rollup `running`. Nothing unknown is ever green. The file `tests/fixtures/reviewers/mapping.json` is a complete example.

**Q4 binding.** The registry rows `review.reviewers`, `review.draft_first` and `review.settle_seconds` are in `assets/registry/review-people.json`, and all three require `change-host`. `review.reviewers` is not bound to Q4.2 (`copy: null`). The init flow stores the option of a bound question as the value of the row, and the options of Q4.2 are not values of an object row, so the binding made `tests/init/flow.test.mjs` fail. Q4.2 to Q4.6.1 stay the sub-questions of one reviewer map, and the init-harness change needs a binding that builds the map from their answers before the row can be asked.
