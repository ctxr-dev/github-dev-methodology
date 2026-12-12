## Purpose

The `attention` function answers one question for a pull request: whose turn is it. It is pure and provider-neutral, reads a neutral snapshot and the reviewer outcomes, and returns the verdict, event, reason, needs-you flag and exit code that `pr watch` and `status` print. It is the only producer of that tuple, so a waiting agent, a person reading status and a script see the same answer.

## ADDED Requirements

### Requirement: Attention is the only producer of the verdict tuple

`attention({snapshot, reviewers, policy, authority, lease, now, pollState})` SHALL be pure and the only producer of `{verdict, event, reason, needs_you, since, who[], outcomes[], exit}`, with verdict `ready`, `agent`, `you`, `waiting` or `done`. `core/watch` and `status` SHALL derive no `event` or `needs_you` of their own.

**Decisions**: D225, D114

#### Scenario: Watch derives nothing itself

- **GIVEN** the source of `core/watch`
- **WHEN** a test scans it for the computation of `event` or `needs_you`
- **THEN** it finds none

### Requirement: The first matching verdict wins

The verdict SHALL be the first match of the ordered list in this capability. Advisory outcomes never change the verdict and are listed in `outcomes`; in a draft only checks count.

**Decisions**: D225

#### Scenario: A bot advisory red does not change the verdict

- **GIVEN** all blocking outcomes green and one advisory bot thread red
- **WHEN** the verdict is read
- **THEN** the verdict ignores the thread and `outcomes` lists it

### Requirement: Merged, closed and queued pull requests end or wait

A merged or closed pull request SHALL be `done`. A pull request in the merge queue SHALL be `waiting` with the reason `queued`, and an entry that leaves without a merge SHALL exit 1 with the reason `left_queue`.

**Decisions**: D225, D114

#### Scenario: An enqueued pull request is not merged

- **GIVEN** a merge-queue entry in state `enqueued`
- **WHEN** the verdict is read
- **THEN** it is `waiting` with the reason `queued` and not `done`

### Requirement: A spent round budget hands off

When the round budget is spent (the third red CI head or the fourth red review head) the verdict SHALL be `you`, the event `handoff` and the exit 4, with the reason `round_cap_ci` or `round_cap_review`.

**Decisions**: D225, D228

#### Scenario: The fourth red review head hands off

- **GIVEN** red reviews on four distinct heads
- **WHEN** the verdict is read
- **THEN** it is `you`, `handoff`, exit 4 and `round_cap_review`

### Requirement: A blocking red belongs to the agent unless no lease is held

When a blocking outcome is red (not a check that waits for someone to approve its run), or the merge state is conflicts, or behind under strict checks, the verdict SHALL be `agent`, or `you` when no lease is held for the key. A red whose threads the agent already answered, with no push needed, SHALL be `waiting`.

**Decisions**: D225

#### Scenario: No lease means the user's turn

- **GIVEN** a red CI outcome and no lease for the key
- **WHEN** the verdict is read
- **THEN** it is `you`

#### Scenario: An answered red waits

- **GIVEN** a red review whose threads the agent answered and no push is needed
- **WHEN** the verdict is read
- **THEN** it is `waiting`

### Requirement: A stale blocking approval is re-requested once

When a blocking approval is stale, the verdict SHALL be `agent`, who re-requests once with the reason `approval_stale`.

**Decisions**: D225

#### Scenario: A stale approval gives the agent the turn

- **GIVEN** a blocking approval on an older head
- **WHEN** the verdict is read
- **THEN** it is `agent` with the reason `approval_stale`

### Requirement: An unavailable or unanswered blocking reviewer is the user's turn

When a blocking outcome is unavailable or timed out, a required check never reported, or a check needs approval to run, the verdict SHALL be `you`.

**Decisions**: D225

#### Scenario: A check that needs approval is yours

- **GIVEN** a check whose run waits for approval
- **WHEN** the verdict is read
- **THEN** it is `you` with the reason `check_action_required`

### Requirement: Pending work waits and a quiet draft is the agent's

Anything pending SHALL give `waiting`. A draft with nothing pending SHALL give `agent`.

**Decisions**: D225

#### Scenario: A draft with only green checks

- **GIVEN** a draft with every check green and nothing pending
- **WHEN** the verdict is read
- **THEN** it is `agent` with the reason `draft`

### Requirement: A blocked or unknown merge state is re-read

When all blocking outcomes are green but the merge state is blocked, the verdict SHALL be `you` with `approval_required` or `blocked_by_rules`. An unknown merge state SHALL be re-read at most 3 polls through `pollState.unknownReads`, kept by watch so `attention` stays pure.

**Decisions**: D225

#### Scenario: The fourth unknown read is the user's turn

- **GIVEN** `pollState.unknownReads` of 3 and a merge state still unknown
- **WHEN** the verdict is read
- **THEN** it is `you`

### Requirement: Ready needs you unless a scoped merge holds

With `viewerPermission` write, an all-green pull request SHALL be `ready` with the reason `all_green`, and `needs_you` true unless the merge is `scoped` and its facts hold. A `scoped` dependency pull request still inside its 14-day wait SHALL be `waiting` with `scoped_wait`. The update type of a `scoped` merge SHALL be read from the key `update` of the snapshot, and a `major`, `unknown` or unreported update SHALL leave `needs_you` true.

**Decisions**: D225, D228, D983

#### Scenario: A scoped dependency PR inside the wait

- **GIVEN** a `scoped` dependency PR, all green, 3 days old
- **WHEN** the verdict is read
- **THEN** it is `waiting` with `scoped_wait` and `needs_you` is false

#### Scenario: A scoped small update after the wait

- **GIVEN** a `scoped` dependency PR, all green, past the wait, with the snapshot `update` `patch`
- **WHEN** the verdict is read
- **THEN** it is `ready` with `all_green` and `needs_you` is false, and a snapshot `update` of `major`, `unknown` or none leaves `needs_you` true

### Requirement: An outside contribution waits on the maintainers

With `viewerPermission` read the pull request SHALL be `waiting` with the reason `maintainers`, printed "waiting on the maintainers", and never `ready` and never the user's.

**Decisions**: D225

#### Scenario: A read-only viewer never gets ready

- **GIVEN** an all-green pull request and `viewerPermission` read
- **WHEN** the verdict is read
- **THEN** it is `waiting` with `maintainers`

### Requirement: Needs-you is true exactly for you and for unscoped ready

`needs_you` SHALL be true exactly for the verdict `you` and for `ready` unless the scoped merge holds. `pr watch` SHALL exit 0 on merged, closed and on a ready PR that a scoped merge may take, 4 on every needs-you stop, 3 on `--bounded` and 1 on errors and queue exits.

**Decisions**: D225, D114

#### Scenario: A ready PR under ask stops the watch with 4

- **GIVEN** an all-green pull request under merge authority `ask`
- **WHEN** `pr watch` reads it
- **THEN** `needs_you` is true and the exit is 4

### Requirement: An event is the one that fits what changed

The `event` SHALL be one of the frozen `ci`, `review`, `ready`, `queue`, `merged`, `closed` and `handoff`, chosen by what changed. No new event, group or row field is added, and consumers ignore unknown values.

**Decisions**: D114, D225

#### Scenario: Five events across four kinds

- **GIVEN** the matrix of 5 events and 4 reviewer kinds
- **WHEN** each of the 20 cases is read
- **THEN** each yields its hand-written expected event

### Requirement: The review snapshot additions are neutral

The snapshot SHALL add `headPushedAt`, `viewerPermission` (`write` or `read`), `checks[{name, required, state, result, attempt, failureClass}]` with `missing` rows, `reviews[{author, state, sha, at}]`, `threads[…]`, `requested[{who, at}]`, `decision` and `history{ciRedHeads[], reviewRedHeads[]}`, every enum neutral, with the host's words mapped by provider data.

**Decisions**: D225

#### Scenario: A required check that never reported is a missing row

- **GIVEN** a required name that never reported
- **WHEN** the snapshot is built
- **THEN** `checks` holds a row for it with state `missing`

### Requirement: The scoped wait counts from the recorded push

The `scoped` wait SHALL count from `review.pushRecordedAt`, the latest push time the host recorded for the head, and a missing value SHALL read as not waited; `headPushedAt` is only the clock of the bot-review wait.

**Decisions**: D225, D930, D931, D932, D933

#### Scenario: A head seen long ago with no recorded push

- **GIVEN** a dependency pull request under `scoped` whose `headPushedAt` is weeks old and whose `review.pushRecordedAt` is missing
- **WHEN** attention is computed
- **THEN** the verdict is waiting with reason `scoped_wait`

### Requirement: The reason enum is additive with 23 values

The `reason` enum SHALL hold 23 values (`all_green` through `maintainers`) and be additive; consumers ignore unknown values. A wait over one business day, on server time, is not a reason: `status` and `pr watch` highlight a `review_pending` person with a `since` older than one business day.

**Decisions**: D225, D132

#### Scenario: A weekend wait is highlighted from since

- **GIVEN** a person asked on Friday 17:00 and a read on Tuesday 09:00 server time
- **WHEN** the row is printed
- **THEN** the wait is highlighted, derived from `since` and not from a reason

### Requirement: Every reason has one plain sentence

Each reason SHALL have one plain sentence in the reasons file of the outcome copy ("Waiting for Dana since 09:14."), under the jargon ban and the posted-text lint. Every sentence SHALL equal an item of the approved copy.

**Decisions**: D227, D225, D1145

#### Scenario: A reason without a sentence fails

- **GIVEN** a reason in the enum with no sentence in the copy file
- **WHEN** the copy test runs
- **THEN** it fails and names the reason

#### Scenario: A sentence without approved copy fails

- **GIVEN** a reason sentence that no approved copy item holds
- **WHEN** the copy test runs
- **THEN** it fails and names the reason

### Requirement: The agent re-reads once and prints the evidence line on green

On green the agent SHALL re-read once and print the evidence line: head sha, checks, reviewer verdicts, and "no checks ran" when there are none, which is ready under `ask` or `never` and not on automatic paths. A merge-queue entry is watched until `merged`; the lease is released after `merged`.

**Decisions**: D225

#### Scenario: No checks ran

- **GIVEN** a green pull request with no checks, under `ask`
- **WHEN** the agent prints the evidence line
- **THEN** it says "no checks ran" and the pull request is ready

### Requirement: Waiting is one cheap poll and ends when only people remain

There SHALL be one poll per PR every 60 s ±15%, never per check, and one `pr watch` per open PR. While machines are outstanding the agent loops `pr watch --bounded 540` (exit 3: call again; exit 1: stop and report). When only people remain it releases the lease, prints "PR 12 waits on dana since 14:02, nothing for you yet" and stops; `status` keeps the row.

**Decisions**: D225

#### Scenario: Only a person remains

- **GIVEN** all machines green and one person asked
- **WHEN** the agent reaches that state
- **THEN** it releases the lease, prints the waiting line and stops

### Requirement: Waiting-for-you counts warn and never refuse

One limit, how many agent PRs may wait for you at once (5), SHALL warn only; `work` mentions it once and never refuses. A per-person cap of 5 is a warning only.

**Decisions**: D132

#### Scenario: A sixth waiting PR warns

- **GIVEN** five agent PRs waiting for the user
- **WHEN** `work` starts a sixth
- **THEN** it mentions the limit once and still starts it

### Requirement: A profile decides what is read

`branches-only` SHALL read no PR (0 `gh` calls; `review.*` resolves inert). `pr-only` runs the full loop with reviews off by default. `solo` has no reviewers. v2.0.0 SHALL write no Status on an issue or a project item from a verdict: `status` and `pr watch` show the verdict and a person moves the item. This is a stated limit.

**Decisions**: D225, D765

#### Scenario: Branches-only makes no gh call

- **GIVEN** the `branches-only` profile and a recording fake `gh`
- **WHEN** `attention` and `pr watch` run
- **THEN** the fake `gh` records 0 calls

#### Scenario: A verdict writes no Status

- **GIVEN** a `flow` repository and a pull request that waits for the user
- **WHEN** `pr watch` prints its verdict
- **THEN** the fake provider records no work-item call

### Requirement: Scrum, roadmap and open-source profiles roll up and wait

`scrum` keeps the rule that a merged row stays In review until the sprint's human review as profile data (`keepMergedInReview`); v2.0.0 acts on no such rule and moves no row (stated limit). `initiative-roadmap` SHALL roll rows up under the feature or epic. `oss-tracking` SHALL request nothing without write access ("native only") and only highlight maintainer waits.

**Decisions**: D225, D765

#### Scenario: A merged scrum row is not moved

- **GIVEN** a merged pull request on the `scrum` profile before the sprint review
- **WHEN** `pr watch` reads it
- **THEN** it writes no Status, and the row stays as the person left it

### Requirement: The CI round cap skips a first-attempt infrastructure flake

The CI round cap SHALL NOT be spent while every red run of the head is an infrastructure failure (`timed_out` or `cancelled`) on its first attempt. A red run of any other class, or any attempt after the first, spends it.

**Decisions**: D1213

#### Scenario: A timed out run at the cap

- **GIVEN** a head at the CI cap whose only red run timed out on its first attempt
- **WHEN** the budget is read
- **THEN** `round_cap_ci` is not named and the run is re-run once
