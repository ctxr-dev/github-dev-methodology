## Purpose

The watch loop is the one waiting primitive: it polls one neutral snapshot per pull request, hands it to `attention`, and prints a line and fires an event only when the verdict tuple changes. This capability also holds the snapshot query and the review facts that the snapshot carries, so a second host inherits the event contract.

Known limit: `plugins/calmer/skills/calmer/scripts/core/reviewers/context.mjs` reads `permissions.merge` as the settings hold it and passes it to `attention` without the drift cap (`capAuthority`). The cap is applied where the PreToolUse hook builds its lock state (`plugins/calmer/skills/calmer/scripts/clients/drift-cap.mjs`), because the merge itself is judged only there. `attention` uses the authority only to decide whether a ready pull request needs the user (`needs_you`), so with `scoped` and a broken lock row of the client the watch line can say that the agent may merge while the hook still answers the merge with ask. No merge is allowed by this; the line is only too hopeful.

## ADDED Requirements

### Requirement: Watch: one snapshot query serves every reader

The file snapshot.mjs SHALL hold the one GraphQL snapshot query and nothing else of it. A second host SHALL implement `snapshot` and `requestReviews` and inherit the event contract and the reviewer policy unchanged. The snapshot SHALL apply the change host's mapping.json.

**Decisions**: D036, D222

#### Scenario: Core code runs on a fake provider

- **GIVEN** the watch and reviewer policy under a `FakeProvider`
- **WHEN** the import-rule test runs
- **THEN** no GitHub module is imported from the core folders

### Requirement: Watch: the snapshot carries the review facts

The snapshot SHALL carry `headPushedAt`, `viewerPermission` (write or read), `checks[]` with a `missing` row for each required name that never reported, `reviews[]`, `threads[]` with `commenters[]`, `severity` and `lastDigest`, `requested[]`, `decision`, `history` and `update` (`major`, `minor`, `patch` or `unknown`), every value in a neutral enum. The provider SHALL set `update` through the one parser of the update type, from the head commit message first and the title second.

**Decisions**: D240, D458, D983, D984

#### Scenario: A required check that never reported

- **GIVEN** a required check name with no run on the head
- **WHEN** the snapshot is built
- **THEN** `checks[]` holds a row for it with the state `missing`

#### Scenario: A bump names its update type

- **GIVEN** a pull request whose head commit message names the update type, or whose title names the versions
- **WHEN** the snapshot is built
- **THEN** `update` holds `major`, `minor` or `patch` from the message first and the title second, and `unknown` when neither names it

#### Scenario: A force push replaces a red head

- **GIVEN** a head that ended red and was then replaced by a force push
- **WHEN** the snapshot is built
- **THEN** `history.ciRedHeads` still holds that head, once, and never the head under watch

#### Scenario: A thread carries the digest of its last comment

- **GIVEN** a thread whose last comment reads `cafe` followed by a combining accent
- **WHEN** the snapshot is built
- **THEN** `lastDigest` is the sha256 hex of the NFC text of that comment, and a thread with no comment has none

### Requirement: Watch: no checks and the bot clock

A null or empty status rollup SHALL be `no checks`, which is not green for a `scoped` merge. The wait for a bot review SHALL count from the time the head was pushed (the push event, else the first time Calmer saw the head) and never from the committer date.

**Decisions**: D087, D225

#### Scenario: A commit with an old date

- **GIVEN** a head whose commit date is two days old and whose push was a minute ago
- **WHEN** the bot wait is counted
- **THEN** the wait starts at the push

### Requirement: Watch: the scoped wait reads the push GitHub recorded

The snapshot SHALL carry `review.pushRecordedAt`, the latest time GitHub recorded for a push of the head (a force-push event whose after-commit is the head, or a check suite started by a push whose result is the head), or null when there is none. The `scoped` wait SHALL read only that time, so a head with no record has not waited and the first time Calmer saw the head never satisfies it.

**Decisions**: D087, D225

#### Scenario: A head with no recorded push

- **GIVEN** a dependency pull request under `scoped` whose head Calmer first saw weeks ago and for which GitHub recorded no push
- **WHEN** the `scoped` wait is counted
- **THEN** the head has not waited and the pull request is not merged without the user

### Requirement: Watch: write access comes from a permission read

A person SHALL carry `association` from `authorAssociation`, `id` and `writeAccess`. For `MEMBER` and `COLLABORATOR` the snapshot SHALL read the collaborator permission once per login and snapshot, with no cache file, and count only write, maintain and admin; an `OWNER` has write access. A read that fails SHALL make the thread `unavailable` and the verdict `you`, never outsider text.

**Decisions**: D458, D467

#### Scenario: A member with read access

- **GIVEN** a `MEMBER` whose permission is read
- **WHEN** the snapshot is built
- **THEN** that person's comment is outsider text

#### Scenario: A failed permission read

- **GIVEN** a permission read that fails for one login
- **WHEN** the snapshot is built
- **THEN** the thread that person wrote is `unavailable` and is not listed as outsider text

#### Scenario: A reply by the pull request author

- **GIVEN** a thread that a reviewer started and that the pull request author answered, and the author is a `MEMBER` or `COLLABORATOR` whose permission read fails
- **WHEN** the snapshot is built
- **THEN** the thread is not `unavailable` because of that reply, since the author's reply is not review text and the permission of the author is not needed to read it; a thread that the author started, or a reply by another person whose read fails, is still `unavailable`

### Requirement: Watch: thread severity is read from the bot's first comment

The snapshot SHALL read the `severity` (top or lower) of a bot thread from the bot's first comment through the severity map. An unknown label SHALL count as top, and a comment that another actor edited SHALL count as top. Where `editor` and `lastEditedAt` cannot be read, every bot thread SHALL be top.

**Decisions**: D467

#### Scenario: A lower label

- **GIVEN** a bot thread whose first comment carries a label that the map counts as lower
- **WHEN** the snapshot is built
- **THEN** the thread has severity lower

#### Scenario: An edit by another actor

- **GIVEN** the same thread edited by a person
- **WHEN** the snapshot is built
- **THEN** the thread has severity top

### Requirement: Watch: it polls the snapshot and hands it to attention

The watch loop SHALL poll `changeHost.snapshot` and hand each snapshot to `attention` together with the `pollState` it owns, `{unknownReads}`. It SHALL take `attention` as an argument, so the watch and the outcomes build in parallel.

**Decisions**: D222, D240

#### Scenario: A stub attention drives the loop

- **GIVEN** a stub `attention` and a fake snapshot source
- **WHEN** the loop polls
- **THEN** each snapshot reaches the stub with the current `pollState`

### Requirement: Watch: a line prints only when the verdict tuple changes

The watch SHALL print a line and fire an event only when `{verdict, event, reason, needs_you, position, exit}` differs from the previous poll. A line SHALL be `{proto, ts, repo, pr, sha, event, needs_you, reason}`, plus `position` while the pull request is in the merge queue, and the events SHALL be `ci`, `review`, `ready`, `queue`, `merged`, `closed` and `handoff`.

**Decisions**: D075, D114

#### Scenario: A repeated tuple is silent

- **GIVEN** two polls that give the same tuple
- **WHEN** the loop runs both
- **THEN** it prints one line

#### Scenario: A changed reason prints

- **GIVEN** a second poll with another reason
- **WHEN** the loop runs it
- **THEN** it prints a second line

#### Scenario: A move up the merge queue prints

- **GIVEN** a queued pull request whose position goes from 3 to 2 between two polls
- **WHEN** the loop runs both
- **THEN** it prints a second line, which reads `queued, position 2` in text mode and carries `position` 2 with `--events`, and the watch goes on until `merged`

### Requirement: Watch: the loop derives no event of its own

`attention` SHALL be the only producer of `event` and `needs_you`, and the sources of `core/watch` SHALL not derive either. The watch SHALL own the polling, `--bounded`, the exit mapping from `attention.exit` and the one-line output.

**Decisions**: D222, D240

#### Scenario: A source test

- **GIVEN** the sources of `core/watch`
- **WHEN** the test searches them for the computation of `event` or `needs_you`
- **THEN** it finds none

### Requirement: Watch: the exit code comes from attention

`pr watch` SHALL exit 0 on merged, closed and on a ready pull request that a scoped merge may take, 4 on every needs-you stop, 3 on `--bounded`, and 1 on errors and on a queue entry that leaves without a merge.

**Decisions**: D075, D240

#### Scenario: A needs-you stop

- **GIVEN** an `attention` result with exit 4
- **WHEN** `pr watch` ends
- **THEN** it exits 4

### Requirement: Watch: bounded mode ends with exit 3

`--bounded <sec>` SHALL end after that many seconds with exit 3 and the last state, meaning "not done, call again". A harness with a short shell timeout SHALL call it in a loop, and exit 1 means stop and report, never retry in a loop.

**Decisions**: D075

#### Scenario: Nothing is done in time

- **GIVEN** `--bounded 540` and a pull request that is still waiting
- **WHEN** 540 seconds pass
- **THEN** the command prints the last state and exits 3

### Requirement: Watch: one poll per pull request every 60 seconds

The watch SHALL poll once per pull request every 60 s ±15% from one snapshot, never once per check, and run one `pr watch` per open pull request.

**Decisions**: D075, D079

#### Scenario: The interval stays in range

- **GIVEN** a watch run on a fake clock
- **WHEN** it polls 20 times
- **THEN** every interval is between 51 and 69 seconds

### Requirement: Watch: an unknown merge state is counted by the loop

The watch SHALL keep `pollState.unknownReads`, the number of consecutive polls whose merge state was unknown, so that `attention` stays pure and the same snapshot gives the same output.

**Decisions**: D240

#### Scenario: Three unknown polls

- **GIVEN** three consecutive snapshots with an unknown merge state
- **WHEN** the loop passes each to `attention`
- **THEN** `unknownReads` is 1, 2 and 3

### Requirement: Watch: a wait on people only ends the watch and frees the lease

`pr watch` SHALL end with exit 0 when the verdict is `review_pending` and every pending outcome is a person or a team. It SHALL print "PR {pr} waits on {who} since {time}, nothing for you yet." (approved copy RV-1065, no extra line with `--events`) and release the lease of the watched pull request. A running check, a queue entry or a bot inside its window SHALL keep the watch polling.

**Decisions**: D1137, D1138, D1139

#### Scenario: Only dana is asked

- **GIVEN** a lease on a pull request whose only open request is dana
- **WHEN** `pr watch` reads the first snapshot
- **THEN** it prints the line, releases the lease once and exits 0

#### Scenario: A bot inside its window is also asked

- **GIVEN** dana and a gate bot that was asked 1 minute ago
- **WHEN** `pr watch` reads the snapshot
- **THEN** it keeps polling and releases nothing

### Requirement: Watch: waits are shown in plain words

`pr watch` SHALL print "waiting 1.4 days on dana" and highlight a wait over one business day. The rule SHALL not be configurable, SHALL use server time and SHALL derive from `since` and not from a reason.

**Decisions**: D132, D225

#### Scenario: A wait over a weekend

- **GIVEN** a review requested on a Friday evening and a poll on Monday morning
- **WHEN** the line is printed
- **THEN** it shows the wait and highlights it by the business-day rule

### Requirement: Watch: a profile without a change host reads nothing

On `branches-only` the watch SHALL read no pull request and make 0 `gh` calls, and `review.*` SHALL resolve inert with "this profile does not use reviews".

**Decisions**: D036

#### Scenario: Branches-only makes no call

- **GIVEN** the profile `branches-only` and a fake `gh`
- **WHEN** `calmer pr watch` runs
- **THEN** the fake `gh` records 0 calls

### Requirement: Watch: wake wrappers are documented and not built

The per-client wake wrappers SHALL be documented and not built: a Claude background run plus `ScheduleWakeup`, OMP `bash` with `async` and `notify`, and Codex bounded polling.

**Decisions**: D075

#### Scenario: No wrapper ships

- **GIVEN** the command list of the CLI
- **WHEN** it is read
- **THEN** it holds no wake-wrapper command

### Requirement: Watch: the end of a pull request comes from the snapshot

The snapshot SHALL carry `merged` and `closed`, and the watch SHALL end on them with exit 0. It SHALL report `left_queue` with exit 1 only when a pull request that held a queue entry shows none on two reads in a row. A watch that starts after the dequeue never saw the entry and reports the open pull request as it is.

**Decisions**: D970

#### Scenario: One empty read between a queued and a merged read

- **GIVEN** a queued pull request whose next read has no queue entry and whose read after that is merged
- **WHEN** the watch runs
- **THEN** it ends with exit 0 and never says `left_queue`

### Requirement: Watch: the lease is the lease of the watched pull request

The watch SHALL look up once per watch which pull request the branch of the lease carries and SHALL keep the lease only when it is the watched one. A failed or empty lookup SHALL mean no lease, so a red goes to the user.

**Decisions**: D971

#### Scenario: A lease whose lookup fails

- **GIVEN** a lease whose branch lookup fails, and a red head
- **WHEN** the watch runs
- **THEN** it ends with exit 4 and the line needs the user

### Requirement: Watch: the agent's turn ends the watch at once

An `agent` verdict SHALL end the watch with exit 3 on the first read and SHALL print no `(waiting ...)` text and no `still waiting` line. The last line names the cause: a red, a conflict or a stale approval.

**Decisions**: D972

#### Scenario: A red on the pull request of the lease

- **GIVEN** a red check on the pull request of the lease
- **WHEN** the watch reads it
- **THEN** it ends at once with exit 3, names the red and names nobody to wait for

### Requirement: Watch: the snapshot names a bot login[bot] and a team org/slug

The snapshot SHALL name every bot with the suffix [bot] and every team as org/slug, in each person, request, thread and asked row, and SHALL keep a name that is already so named. GitHub sends a bot login without [bot] and a team slug without the organisation, and every other layer uses the long form.

**Decisions**: D1037

#### Scenario: A dependency bot and a team in the GraphQL form

- **GIVEN** an author with the type Bot and the login dependabot, and a requested team with the slug core in the organisation acme
- **WHEN** the snapshot is built
- **THEN** the author is dependabot[bot] and the team is acme/core, and a snapshot built again from those names changes nothing

### Requirement: Watch: every reader of the composed change host sees the persisted head clock

The composition root SHALL hand out the change host wrapped once in the persisted first-seen clock, so merge, round and status read the same `headPushedAt` as `pr watch`. The wrapper SHALL return a host it already wrapped, and a null host, unchanged.

**Decisions**: D1209

#### Scenario: A second wrap does not stack a clock

- **GIVEN** a change host that the first-seen wrapper already wrapped
- **WHEN** `pr watch` wraps it again
- **THEN** it gets the same host back

### Requirement: Watch: --json and --events print only JSON on stdout

`pr watch` with the global `--json` or with `--events` SHALL print on stdout only JSON lines and the final envelope. Every text line, including the failure of a lease release, SHALL go to stderr.

**Decisions**: D1210

#### Scenario: A lease release fails under --json

- **GIVEN** a watch that ends on people only and a lease release that fails
- **WHEN** `pr watch --json` ends
- **THEN** stdout holds only JSON and the failure text is on stderr

### Requirement: Watch: a person nobody asked is the agent's turn

When a configured blocking person has no review of the head and no open request, the watch SHALL NOT end as a wait on people only. It SHALL end with exit 3, keep the lease and print no "nothing for you" line.

**Decisions**: D1211

#### Scenario: A configured person was never asked

- **GIVEN** a lease and a configured person who has no request and no review of the head
- **WHEN** `pr watch` reads the snapshot
- **THEN** it ends with exit 3 and the lease is kept

### Requirement: Watch: a check row carries its failure class

Each completed check run in the snapshot SHALL carry `failureClass`: `infra` for `timed_out`, `cancelled` and a `failure` that lost its runner, `test` for any other `failure`, and null for any other result, next to its `attempt`.

**Decisions**: D1213

#### Scenario: A timed out run

- **GIVEN** a completed check run with the conclusion timed out on its first attempt
- **WHEN** the snapshot is built
- **THEN** the row has `failureClass` `infra` and `attempt` 1

### Requirement: Watch: the people-only line names every waiting party

When `pr watch` ends on people, the line SHALL name in `{who}` every person and team that holds an open request, in the order of the pending outcomes, and `{time}` SHALL be the oldest of their request times.

**Decisions**: D1225

#### Scenario: Two people and a team are asked

- **GIVEN** dana asked at 09:05, eve at 09:02 and team acme/core at 09:10
- **WHEN** `pr watch` ends on people
- **THEN** it prints "PR 7 waits on dana, eve, acme/core since 2026-12-01 09:02 UTC, nothing for you yet."

### Requirement: Watch: a damaged head clock never stops the watch

The head clock SHALL read a record that holds no time (null, a list, a folder at its path) as absent and SHALL keep the per-process clock when it cannot write the record. The watch SHALL go on in every case.

**Decisions**: D1226

#### Scenario: A record that holds null

- **GIVEN** a clock record that holds `null`
- **WHEN** the head is seen
- **THEN** the record is replaced by the time of the head and the watch goes on

#### Scenario: A folder where the record belongs

- **GIVEN** a folder at the path of the record
- **WHEN** the head is seen
- **THEN** the per-process time of the head is used and no error stops the watch

### Requirement: Watch: the head clock folder is bounded

At the first sighting of a head the clock SHALL remove every record that no sighting wrote for 30 days. A record that is only read SHALL stay.

**Decisions**: D1227

#### Scenario: Two old records

- **GIVEN** one record written 31 days ago and one written 29 days ago
- **WHEN** another head is seen for the first time
- **THEN** the 31-day record is removed and the 29-day record stays

### Requirement: Watch: a failed run that lost its runner is infra

A completed check run with the conclusion `failure` whose summary holds a phrase of the lost-runner list of `mapping.json` SHALL have `failureClass` `infra`, in the snapshot as in `checks`. The snapshot SHALL ask GitHub for the summary of each check run of the head.

**Decisions**: D1287

#### Scenario: A runner that lost communication

- **GIVEN** a failed check run on its first attempt whose summary says the runner lost communication with the server
- **WHEN** the snapshot is built
- **THEN** the row has `failureClass` `infra` and the failure does not spend the CI round cap

### Requirement: Watch: a comment on the head counts as asked

When a configured blocking person has a review of the head that carries no verdict, the watch SHALL treat the person as asked: with only such people pending it SHALL end with exit 0 as a wait on them, and `pr request-reviews` SHALL NOT ask them again.

**Decisions**: D1288

#### Scenario: A person commented on the head

- **GIVEN** a configured person whose only review of the head is a comment and who holds no open request
- **WHEN** `pr watch --bounded 540` reads the snapshot
- **THEN** it ends with exit 0, prints that the pull request waits on that person, and releases the lease
