## Context

Reviewer outcomes follow option A, "quiet and bounded" (research: the review outcomes report of the plan). The code is pure and provider-neutral: `core/outcomes.mjs`, `core/attention.mjs`, `core/round.mjs` and `core/posted-text.mjs` read the neutral `ChangeSnapshot` of the core and never a host's word. The GitHub calls (`reply`, `resolveThread`, `rerunChecks`) belong to the change host slice; this slice owns the policy and the commands `calmer pr round` and `calmer pr read`.

## Outcome states

One vocabulary for every reviewer kind: `pending`, `green`, `red_blocking`, `red_advisory`, `stale`, `unavailable`, `timed_out`. `pending` is one state because no rule reads a running check differently from an asked reviewer; the reasons `ci_running` and `review_pending` say which. The table from raw signal to state is data keyed on the neutral enums, so a host's word never reaches it.

Defaults live in the review registry file: `mode` blocking for people and teams and advisory for bots; `timeout_min` 15 for bots and for a check's first report; `round_cap` 2 CI and 3 review (default-only); `severity_map` with an unknown label counted as top. The reviewer map of scheme A is another slice's data file.

## The seven rules

1. A verdict belongs to its head. 2. Red beats green. 3. Missing is not clean. 4. The ball is in one court. 5. Calmer narrows the host's gate and never widens it. 6. Rounds count heads: 2 CI, 3 review, one free infrastructure re-run. 7. Wait cheaply and leave when only people remain; people are never escalated automatically.

## Verdict order

`attention` returns `{verdict, event, reason, needs_you, since, who[], outcomes[], exit}` and is the only producer of `{verdict, event, reason, needs_you, exit}`. The first match wins: (1) merged or closed is done, queued is waiting; (2) a spent round budget is you with exit 4; (3) a blocking red, conflicts or behind: agent, or you without a lease; (4) a stale blocking approval: agent re-requests once; (5) unavailable or timed out blocking outcome, missing check, check needing approval: you; (6) pending is waiting, a quiet draft is the agent; (7) green but blocked: you, and unknown re-read at most 3 polls; (8) otherwise ready. `pollState.unknownReads` is kept by watch so `attention` stays pure. Advisory outcomes never change the verdict.

`needs_you` is true exactly for `you` and for `ready` unless the scoped merge holds. Exit codes of `pr watch`: 0 merged, closed, or ready under a scoped merge; 4 every needs-you stop; 3 `--bounded`; 1 errors and queue exits.

## Contracts

The snapshot gains `headPushedAt`, `viewerPermission`, `checks[]`, `reviews[]`, `threads[]`, `requested[]`, `decision` and `history`. Every person is a `Person{id, login, kind, association, writeAccess}`. Rounds are derived from distinct head shas and never stored. No new event, group or row field exists. The reason enum has 23 values, is additive, and consumers ignore unknown values. A wait over one business day is not a reason but a display fact from `since`.

The host calls of this slice go through the neutral change host only: `reply({threadId, body})`, `resolveThread({threadId})`, `rerunChecks({runId})`, `checks({sha})`, `refUrl({kind, ...})` with the kinds `commit`, `file`, `pr` and `issue`, and `requestReviews(ref, {userLogins, botLogins, teamSlugs})` where the ref carries the pull request node id. A check row names its run with `runId`; a row without a whole-number `runId`, and a row that is not the first attempt of an infrastructure failure, is never re-run. `pr read` finds the optional tool `readText` with `capabilityOf` and calls `readText(ref, {threads, log})`. It expects a list of `{source, comments: [{who, association, writeAccess, text}]}`: the review thread comments with `threads`, the failing check logs with `log`, and the pull request comments and review summaries with neither. A host without the tool gets a refusal and no text.

## Rounds and replies

`planRerequests(snapshot, outcomes, policy)` is code once and is called by `request-reviews` and `pr round`; both end in `changeHost.requestReviews`. `pr round` without `--apply` writes a preview of kind `pr-round` and sends nothing; the CLI prints it in full. The digest covers repository, pull request, head, thread states, composed texts, reviewer set, failed run ids and step order; it expires in 30 minutes and binds repo, session and home. Apply recomputes the digest, sends steps in order and resumes by read-back.

The reply grammar (a kind and one line of at most 200 characters, a lead written by the CLI, plain text only, references as `{commit}`, `{file}`, `{pr}`, `{issue}` placeholders expanded into links) makes a hidden tag, comment, link, entity, escape or code span impossible. The question is built by the hook, with replies first and counts and digest last, within the two limits that wave 0 records per client. A round too long for either goes to the terminal path, which refuses under a client ancestor and re-prints every reply. The refusal is a hurdle, not a barrier.

## Outsider text

Text from a reviewer, a commenter or a ticket is data. Only threads of people with write access and configured reviewers drive the fix loop. Write access comes from `authorAssociation` and, for MEMBER and COLLABORATOR, one permission read per login and snapshot. Thread state is read from trusted comments; a red thread an outsider joined stays red and gives `you`. A gate thread counts as open until it is outdated and the bot reviewed the current head with no open top-severity thread. Stated limit (D918): v2.0.0 has no writer for a logged override; the read side stays, and a log that a later release writes is honoured at once. Stated limit: anyone who can comment can ask a comment-driven bot to review again, so the real barrier for a gate is a ruleset that requires a person's approval.

Rejected alternatives: telling the skill to label raw `gh` output itself (unwrapped on the first forgotten call); leaving severity out of the thread shape (every bot thread would count as top); making a whole thread outsider text when an outsider joins (one "+1" would remove a maintainer's block); reading who resolved a thread or a thread-opened time (a click any comment can cause; a field the shape lacks); matching reviewers on login with a refresh (the window stays open between refreshes); a second classifier for outsider text (the association and permission are the classifier).

## Posted text

`checkPostedText(text, rules)` is the one validator; the runtime grammar and the template lint call it, so one seeded failing text proves both. It calls `assertSendable` first. Rules are data in the posted style file: length per template, no word of four or more capitals outside an allowlist, no exclamation marks, emoji or filler openers, short sentences, linked references only, and the autolink forms. A second rule set, `contribution`, serves `contribute send`. The text filter normalises to LF and NFC, refuses control, format, separator, private-use and unassigned characters and any space but U+0020, and takes its classes from the shared text-class module with no `\p{…}` anywhere. Stated limits are repeated in the README: lookalike letters, invisible fillers and the blank Braille cell are not caught; newer Unicode characters are refused until the table is regenerated.

## Tests

Hand-written `expected.json`, never produced by the code under test; the tests run on `FakeProvider`, and the fake-`gh` round scenario runs in the 3a to 3b integration pass. One case per row of the outcome table and the 5 events by 4 kinds matrix; about 30 `attention` golden cases that extend the seed events golden; `planRerequests` cases; the invariants (a push never clears changes_requested, an old approval is stale, a bot green never clears a human red, a missing verdict is never green); `pr round` cases for digest, read-back, the grammar, link expansion, the question limits and the terminal path. Mutation proofs: dropping the human-red veto, dropping the sha binding, counting a timeout as green, counting neutral as success on automatic paths and accepting a bare reference each fail a named test.
