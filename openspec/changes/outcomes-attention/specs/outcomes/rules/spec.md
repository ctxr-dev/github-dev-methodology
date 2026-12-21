## Purpose

The outcome rules turn what reviewers, checks and bots said about a pull request into one small vocabulary of states, and they fix the seven rules that keep the review loop quiet and bounded: a verdict belongs to its head, red beats green, missing is not clean, Calmer never widens the host's gate, rounds count heads, and people are never escalated. The module is pure and provider-neutral.

## ADDED Requirements

### Requirement: Outcome states share one vocabulary

Every reviewer kind (person, team, bot, check; CI is the built-in reviewer `ci`) SHALL be read into one of seven states: `pending`, `green`, `red_blocking`, `red_advisory`, `stale`, `unavailable` or `timed_out`. A running check and an asked reviewer are both `pending`; the reason says which. Local agents and commands are v2.1.

**Decisions**: D225

#### Scenario: A running check is pending

- **GIVEN** a required check that is still running
- **WHEN** the outcomes are read
- **THEN** its state is `pending` and the reason is `ci_running`

#### Scenario: A silent bot is timed out, not green

- **GIVEN** a bot that was asked and stayed silent past its limit
- **WHEN** the outcomes are read
- **THEN** its state is `timed_out` and no verdict is assumed

### Requirement: The signal-to-state table is data on neutral enums

The table from raw signal to outcome state SHALL be data keyed on the neutral enums of the core, so no host's word reaches it. A review state of changes_requested is red and kept across pushes; an open thread is red in `blocking` mode and advisory otherwise; a check result of needs_action is red and the user's turn.

**Decisions**: D225

#### Scenario: Every row of the table has a case

- **GIVEN** a hand-written expected table with one case per row
- **WHEN** each raw signal is mapped
- **THEN** every case yields its expected state and no host word appears in the table

#### Scenario: An open thread follows the reviewer's mode

- **GIVEN** an open thread of a reviewer in `blocking` mode and one in `advisory` mode
- **WHEN** the outcomes are read
- **THEN** the first is `red_blocking` and the second is `red_advisory`

### Requirement: Review defaults come from the review registry file

The defaults SHALL live in the review registry file: `mode` blocking for people and teams and advisory for bots; `timeout_min` 15 for bots and for a check's first report and none for people; `round_cap` 2 for CI and 3 for review, default-only; `severity_map` with an unknown label counted as top.

**Decisions**: D225, D120

#### Scenario: An unknown severity label is top

- **GIVEN** a bot thread whose severity label is not in `severity_map`
- **WHEN** its severity is read
- **THEN** the severity is `top`

#### Scenario: A person has no timeout

- **GIVEN** a person asked for review and silent for three days
- **WHEN** the outcomes are read
- **THEN** the state is `pending` and never `timed_out`

### Requirement: A verdict belongs to the head it judged

A push SHALL turn a green into `stale` and SHALL never clear a red: a changes_requested review is kept across pushes, and an approval on an older head is stale. A red is never stale.

**Decisions**: D225

#### Scenario: A push never clears changes requested

- **GIVEN** a changes_requested review on an older head
- **WHEN** a new head is pushed
- **THEN** the outcome stays `red_blocking`

#### Scenario: An old approval is stale

- **GIVEN** an approval on an older head
- **WHEN** the outcomes are read for the new head
- **THEN** the state is `stale`

### Requirement: Red beats green and the agent never dismisses a review

Only a red's author, or a person with authority, SHALL clear a red. An approval together with a changes_requested review is red, and a bot green never clears a human red. The agent SHALL never dismiss a review.

**Decisions**: D225

#### Scenario: Approve plus request-changes is red

- **GIVEN** one approval and one changes_requested review on the head
- **WHEN** the outcomes are read
- **THEN** the result is red

#### Scenario: The fake host fails any dismissal

- **GIVEN** the fake `gh` and a test that calls `dismissPullRequestReview`
- **WHEN** the test runs
- **THEN** the fake `gh` fails the test

### Requirement: A missing verdict is never clean

A silent, paused or unreadable reviewer SHALL be unknown and never green. Only an advisory reviewer may be skipped.

**Decisions**: D225

#### Scenario: An unreadable verdict is not green

- **GIVEN** a reviewer whose verdict cannot be read
- **WHEN** the outcomes are read
- **THEN** the state is `unavailable` and it is not counted green

### Requirement: Calmer narrows the host's gate and never widens it

A merge state of blocked, conflicts, behind or unknown SHALL never be ready, whatever the outcomes say.

**Decisions**: D225

#### Scenario: All green but blocked is not ready

- **GIVEN** every blocking outcome green and a merge state of blocked
- **WHEN** the verdict is read
- **THEN** it is never `ready`

### Requirement: Rounds count heads and are derived

A round SHALL be a head: the third red CI head and the fourth red review head hand off. Rounds are derived from the distinct head shas of the pull request's commits, force-push events and reviews, never stored; the same head counts once and a force-push keeps the old red head counted, so rewritten history can only lower the count.

**Decisions**: D225

#### Scenario: The same head counts once

- **GIVEN** two CI runs that failed on one head
- **WHEN** the rounds are counted
- **THEN** that head counts once

#### Scenario: A force-push keeps the old red head

- **GIVEN** a red head that a force-push replaced
- **WHEN** the rounds are counted
- **THEN** the old red head is still counted

### Requirement: An infrastructure flake gets one free run per head

A CI re-run SHALL take no lock and SHALL count as a round only if it is red again. It covers infrastructure conclusions only (timed out, cancelled, runner lost) and runs once per head.

**Decisions**: D225, D228

#### Scenario: A second flake on one head is not re-run

- **GIVEN** a failed job re-run once on a head and red again
- **WHEN** the agent considers another re-run on the same head
- **THEN** none is run and the red counts as a round

### Requirement: A bot is read from threads and review state, not from its check

A bot, by kind and not by login pattern, SHALL be read from its threads, review state and severity, never from its check result. A check result of neutral or skipped is green but not a success on automatic merge paths.

**Decisions**: D225

#### Scenario: A neutral check is not success on automatic merge

- **GIVEN** a required check with the result neutral and an automatic merge path
- **WHEN** the outcomes are read
- **THEN** the check is green and the path does not count it as a success

### Requirement: A silent advisory bot is skipped after 15 minutes

An advisory bot silent for 15 minutes SHALL be skipped with the reason `review_skipped`. A bot that is a gate, or whose approvals count, SHALL get one re-request and 15 more minutes, then `reviewer_timeout` goes to the user.

**Decisions**: D225

#### Scenario: A gate bot gets one more try

- **GIVEN** a gate bot silent for 15 minutes
- **WHEN** the agent acts
- **THEN** it re-requests once, and a second silence of 15 minutes gives `reviewer_timeout`

### Requirement: A required check that never reports is looked at once

A required check that never reports in 15 minutes SHALL be looked at once (path filter, event type; no workflow edits unasked) and then count as `blocked_by_rules`.

**Decisions**: D225

#### Scenario: A missing required check is not green

- **GIVEN** a required check that has not reported after 15 minutes
- **WHEN** the outcomes are read
- **THEN** the check is `unavailable` and the verdict reason is `blocked_by_rules`

### Requirement: A person or team is never skipped or escalated

A person or team SHALL never be skipped or pinged, and Calmer has no notification channel in core. A wait over one business day SHALL be highlighted and stay under Waiting; it is not a reason.

**Decisions**: D225, D132

#### Scenario: A person is still waited on after three days

- **GIVEN** a person asked three days ago with no review
- **WHEN** the outcomes are read
- **THEN** the state is `pending` and nothing is skipped or escalated

### Requirement: AI review has three modes and a missing verdict is unknown

An AI review SHALL be advisory (never blocks), a gate (blocks on unresolved top-severity findings; v2.0.0 has no writer for an override, D918) or approvals-count (pinned to the sha and dropped on a new commit). A missing verdict is unknown, never clean.

**Decisions**: D225, D918

#### Scenario: Approvals count is dropped on a new commit

- **GIVEN** a bot approval that counts, on an older head
- **WHEN** a new commit is pushed
- **THEN** the approval no longer counts

### Requirement: Outsider text never drives the fix loop

Only threads from people with write access and from configured reviewers SHALL drive the fix loop. A comment from anyone else is outsider text: it is left out of the fix loop and the context pack and is only listed to the user, and a bot reply in a thread an outsider joined is outsider text.

**Decisions**: D448, D458

#### Scenario: An outsider comment is listed, not acted on

- **GIVEN** a thread with a comment from a person without write access
- **WHEN** the fix loop reads the pull request
- **THEN** the comment is listed to the user and never acted on

### Requirement: Write access comes from the association and one permission read

`Person` SHALL carry `id`, `login`, `kind`, `association` and `writeAccess`. `OWNER` has write access; for `MEMBER` and `COLLABORATOR` the snapshot reads the collaborator permission once per login and snapshot with no cache file and counts only write, maintain and admin. A failed read makes the thread `unavailable`, never outsider text, and the verdict is `you`.

**Decisions**: D448, D458

#### Scenario: A failed permission read is the user's turn

- **GIVEN** a `COLLABORATOR` whose permission read fails
- **WHEN** the verdict is read
- **THEN** the thread is `unavailable` and the verdict is `you`

### Requirement: A thread's state comes from its trusted comments

The state of a thread (open, outdated, resolved, red or green) SHALL be read from its trusted comments. A red thread that an outsider joined stays red and its verdict is `you`; a thread that an outsider opened is never red.

**Decisions**: D448, D467

#### Scenario: One plus-one does not remove a block

- **GIVEN** a maintainer's red thread that an outsider joined with "+1"
- **WHEN** the verdict is read
- **THEN** the thread stays red and the verdict is `you`

### Requirement: A thread carries a neutral severity

A thread SHALL carry `commenters[]` and a neutral `severity`, `top` or `lower`, read from the bot's own first comment through the severity map. An unknown label is top, and so is a comment that another actor edited; where the editor cannot be read, every bot thread counts as top.

**Decisions**: D467

#### Scenario: An edited bot comment counts as top

- **GIVEN** a bot's first comment with a `lower` label that another actor edited
- **WHEN** the severity is read
- **THEN** the severity is `top`

### Requirement: A gate thread stays open until the bot reviews the head

A gate thread SHALL count as open, whoever resolved it, until it is `outdated` and the bot has a review on the current head with no top-severity thread of the bot open. v2.0.0 has no writer for a logged override (D918), so no other action clears it. `outdated` shows that lines changed, not that the finding is fixed.

**Decisions**: D467, D458, D918

#### Scenario: The bot resolves on the same head

- **GIVEN** a gate thread that the bot resolved on the same head
- **WHEN** the verdict is read
- **THEN** the thread is still red

### Requirement: Configured reviewers are matched on node id and kind

A configured reviewer SHALL be stored with its node id, read by `init` once when the reviewer is added, and matched on the node id and the kind, so a renamed account, a reused login or a user named like a bot never counts. An entry with no id is `unavailable` and a red line that names the step; `doctor` flags an id that changed.

**Decisions**: D448, D458

#### Scenario: A reused login does not match

- **GIVEN** a configured bot and a user account that took its old login
- **WHEN** a review by that account is read
- **THEN** it is not counted as the configured reviewer

### Requirement: A session-context registry key is filtered and cut

A registry key that reaches the session context (`tracker.hint` first) SHALL be marked `sessionContext`. A write to it goes through the preview and the native question like a `permissions.*` key, is rendered through the text filter and cut at 200 characters, and the question shows that filtered value.

**Decisions**: D458

#### Scenario: A long injected hint is cut

- **GIVEN** a `tracker.hint` value of 300 characters
- **WHEN** it is written
- **THEN** the question shows the filtered value cut at 200 characters

### Requirement: A comment-only review is no verdict of a blocking person

A review in the state `commented` by a blocking person SHALL NOT count as a review of the head and SHALL NOT turn that person's outcome green. The person stays owed until an approval or a change request lands.

**Decisions**: D1212

#### Scenario: A blocking person only comments

- **GIVEN** a blocking person whose only review of the head is a comment
- **WHEN** the outcomes are read
- **THEN** the verdict is `waiting` with the reason `review_pending`

### Requirement: A thread of a comment-only person is no verdict

A resolved or outdated thread of a blocking person whose reviews are all comments SHALL NOT turn that person's outcome green. A person with a thread and no review row keeps the earlier reading.

**Decisions**: D1286

#### Scenario: A blocking person comments and the thread is resolved

- **GIVEN** a blocking person whose only review of the head is a comment and whose thread is resolved
- **WHEN** the outcomes are read
- **THEN** the verdict is `waiting` with the reason `review_pending`

### Requirement: A dismissed or pending review is no verdict

A review in the state `dismissed` or `pending` SHALL NOT count as a verdict and SHALL NOT turn the outcome of its reviewer green. A reviewer who owes a verdict stays owed until an approval or a change request lands, and a thread of that reviewer does not stand in for it.

**Decisions**: D1310

#### Scenario: A blocking person's review is dismissed

- **GIVEN** a blocking person whose only review of the head is dismissed
- **WHEN** the outcomes are read
- **THEN** the verdict is `waiting` with the reason `review_pending`

#### Scenario: A blocking person has only a pending review

- **GIVEN** a blocking person whose only review of the head is pending, not yet submitted
- **WHEN** the outcomes are read
- **THEN** the verdict is `waiting` with the reason `review_pending`
