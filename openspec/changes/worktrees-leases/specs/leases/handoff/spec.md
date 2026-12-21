## Purpose

Work moves between sessions, clients and crashes. This capability defines when `adopt` takes a lease over silently and when it asks, what it prints, why `release` is the only handoff, how a worktree that Calmer did not make is taken over, and how `worktrees repair` restores a lease whose last write was a transient state after a kill.

## ADDED Requirements

### Requirement: Adopt is silent only for the same session or a released lease

`adopt [--epoch N] [--confirm]` SHALL be silent only when the session id matches the holder or the lease is released.

**Decisions**: D064, D039

#### Scenario: The same session adopts silently
- **GIVEN** a held lease and a call from the session that holds it
- **WHEN** `adopt` runs
- **THEN** it takes the lease over without a question

#### Scenario: A released lease is adopted silently
- **GIVEN** a released lease and a call from any session
- **WHEN** `adopt` runs
- **THEN** it takes the lease over without a question

### Requirement: Adopt asks once in every other case

In every other case `adopt` SHALL ask once: a crash, a new session, another client, a remote-only PR of mine, and an untracked worktree. A takeover by another client with an ended session SHALL also ask once. `--confirm` SHALL be the takeover after the owner's confirmation of an unknown holder.

**Decisions**: D064, D039, D059, D066

#### Scenario: Another client asks
- **GIVEN** a lease held by an OMP session and a call from Claude
- **WHEN** `adopt` runs without `--confirm`
- **THEN** it asks once and changes nothing until the answer is yes

### Requirement: Adopt refuses another login's PR and asks about another assignee

`adopt` SHALL refuse a PR that belongs to another login. It SHALL ask, with the default no, when the work is assigned to another login.

**Decisions**: D064

#### Scenario: Another login's PR is refused
- **GIVEN** a PR opened by another login
- **WHEN** `adopt` runs for its key
- **THEN** it refuses and writes no epoch

### Requirement: Adopt prints the measured state and a warning

`adopt` SHALL print the measured state: HEAD, ahead and behind, dirty files, the last 3 commits, and the PR and CI. When it takes over a held lease it SHALL also print "the previous session may still be running", because v2.0.0 has no liveness probe.

**Decisions**: D062, D064

#### Scenario: A takeover of a held lease warns
- **GIVEN** a held lease and a confirmed takeover
- **WHEN** `adopt` finishes
- **THEN** its output holds the measured state and the line "the previous session may still be running"

### Requirement: Release is the handoff

There SHALL be no handoff command: `release` is the handoff.

**Decisions**: D065

#### Scenario: There is no handoff command
- **GIVEN** the command list of Calmer
- **WHEN** it is searched for `handoff`
- **THEN** no command has that name

### Requirement: Adopt takes over a worktree that Calmer did not make

`adopt` SHALL take over a worktree made by plain `git worktree add` under the recorded worktrees root or under the `worktrees/` folder of the Calmer home, and one under a foreign root, without moving or losing it. The legacy v1 folder `~/.github-dev-methodology/worktrees/<host>/<owner>/<repo>/<branch>` is a fixture.

**Decisions**: D288, D289, D852

#### Scenario: A plain git worktree is adopted in place
- **GIVEN** a worktree made by plain `git worktree add` under the recorded worktrees root and no lease for it
- **WHEN** `adopt` runs and the answer is yes
- **THEN** a lease is written for its path and the folder is not moved

#### Scenario: A v1 folder is adopted in place
- **GIVEN** a worktree in the legacy v1 folder
- **WHEN** `adopt` runs and the answer is yes
- **THEN** a lease is written and the worktree is neither moved nor lost

### Requirement: Alerts name a vanished worktree and a finished PR or issue

`repair` and `status` SHALL raise "worktree vanished while the lease was held" with the newest pinned ref, if any. They SHALL also raise an alert when a PR is merged or closed while a lease is held, and when the issue is closed.

**Decisions**: D062, D222

#### Scenario: A vanished worktree is reported with its pin
- **GIVEN** a held lease whose worktree was deleted and a pin of its branch
- **WHEN** `status` runs
- **THEN** it raises the alert and names the newest pinned ref

### Requirement: Repair runs first on a stuck key and writes by compare-and-swap

`worktrees repair` SHALL run first in `status`, `work` and `adopt` on a key whose head is `pruning` or `creating`. Each repair rule SHALL key on evidence that `repair` can observe and SHALL write a new epoch by compare-and-swap.

**Decisions**: D222, D068

#### Scenario: Status repairs a stuck head first
- **GIVEN** a key whose head is `pruning` after a kill
- **WHEN** `status` runs
- **THEN** repair runs before the status is computed

### Requirement: Repair undoes a prune that never got past the pin

When the head is `pruning` and the worktree is still registered in `git worktree list`, `repair` SHALL write back the previous state (`held` or `released`) and relock the worktree with the Calmer reason. Every record that `repair` writes SHALL carry the client and the session of the last `held` or `released` record before the `pruning` head, so that `repair` never changes the holder of a lease.

**Decisions**: D222, D1180

#### Scenario: A kill between pruning and the pin
- **GIVEN** a `pruning` head and a worktree that is still registered
- **WHEN** `repair` runs
- **THEN** the previous state is written as a new epoch and the worktree is locked with the Calmer reason

#### Scenario: A repair by another session gives the lease back to its holder
- **GIVEN** a lease held by session A, a `pruning` head written by session B whose process is gone, and a worktree that is still registered
- **WHEN** session C runs `repair`
- **THEN** the new epoch is `held` by session A, so that A releases its lease and C does not

### Requirement: Repair finishes a prune whose pin matches the branch tip

When the head is `pruning`, the worktree is gone and a pin exists whose sha equals the branch tip, `repair` SHALL finish the prune after the tip check: delete the branch and write `released`. If the branch tip moved, it SHALL keep the branch, write `released` and raise an alert.

**Decisions**: D222, D119

#### Scenario: A kill after the removal
- **GIVEN** a `pruning` head, no worktree, and a pin that equals the branch tip
- **WHEN** `repair` runs
- **THEN** the branch is deleted and `released` is written

#### Scenario: The branch moved after the pin
- **GIVEN** the same state with a branch tip that differs from the pin
- **WHEN** `repair` runs
- **THEN** the branch stays, `released` is written and an alert is raised

### Requirement: Repair reports a worktree that vanished without a pin

When the head is `pruning`, the worktree is gone and no pin exists, `repair` SHALL raise "worktree vanished while the lease was held" and write `released`.

**Decisions**: D222

#### Scenario: No pin, no worktree
- **GIVEN** a `pruning` head, no worktree and no pin
- **WHEN** `repair` runs
- **THEN** the alert is raised and `released` is written

### Requirement: Repair leaves a pruning head alone while its pruner is alive

A `pruning` record SHALL carry `creator_pid` and `creator_start` of the process that prunes, as a `creating` record does. When that pid is alive and its start time matches, `repair` SHALL leave the head unchanged. When the pid is dead or its start time differs, `repair` SHALL settle the head by the pruning rules above. A prune SHALL check the result of its closing `released` append: a lost compare-and-swap SHALL be reported as a failed prune with its pin ref and SHALL NOT count as removed.

**Decisions**: D062, D222, D1123

#### Scenario: A live pruner is left alone
- **GIVEN** a `pruning` head whose pid and start time match a live process
- **WHEN** `repair` runs
- **THEN** the record is unchanged and the worktree is not locked again

#### Scenario: A pruner that is gone is settled
- **GIVEN** a `pruning` head whose pid is dead or now belongs to another process
- **WHEN** `repair` runs
- **THEN** the head is settled by the pruning rules

#### Scenario: A lost closing record is reported
- **GIVEN** a prune that removed the worktree and whose `released` append lost the compare-and-swap
- **WHEN** the prune ends
- **THEN** the prune is reported as failed with its pin ref and is not counted as removed

### Requirement: Repair quarantines a creating record whose creator is gone

When the head is `creating` and the recorded `creator_pid` is dead, or its start time `creator_start` differs from the process that now holds that pid, `repair` SHALL quarantine the record and, when its path is registered, list the worktree as untracked so that `adopt` can take it. A live creator with a matching start time SHALL be left alone.

**Decisions**: D222, D062

#### Scenario: A reused pid is not the creator
- **GIVEN** a `creating` record whose pid now belongs to another process with a different start time
- **WHEN** `repair` runs
- **THEN** the record is quarantined and the registered worktree is listed as untracked

#### Scenario: A live creator is left alone
- **GIVEN** a `creating` record whose pid and start time match a live process
- **WHEN** `repair` runs
- **THEN** the record is unchanged

### Requirement: Work refuses a creating or pruning head that its own session holds

`work` SHALL exit with the stale exit and the repair-first message, and write no record, when this session holds the head of the key and the head is `creating` or `pruning` after the repair of that key. A head of another session keeps the needs-user exit that names `adopt`. When `git worktree add` fails, `work` SHALL report the `fatal:` or `error:` line of git and not its `Preparing worktree` progress line.

**Decisions**: D1249

#### Scenario: A second work of one session meets its own creating head
- **GIVEN** a `creating` head of this session whose creator is alive
- **WHEN** this session runs `work` for the same key
- **THEN** it exits with the stale exit and the repair-first message, and no record is written

#### Scenario: Git refuses the worktree
- **GIVEN** a branch that git refuses to check out in a new worktree
- **WHEN** `work` runs
- **THEN** the message is the `fatal:` line of git and not the `Preparing worktree` line

### Requirement: A held lease whose worktree folder is gone raises the vanished alert

`list`, `repair` and `status` SHALL raise "worktree vanished while the lease was held" for a `held` head whose worktree path does not exist or is not in the worktree list of git, the worktree that Calmer locked included, which git never marks as prunable. The alert names the newest pin of the branch when one exists, and the lease stays held.

**Decisions**: D1250

#### Scenario: A locked worktree whose folder was deleted
- **GIVEN** a held lease whose worktree is locked by Calmer and whose folder was deleted by hand
- **WHEN** `list`, `repair` or `status` runs
- **THEN** each one raises the alert for the key and the lease is still held

#### Scenario: A folder that is back raises nothing
- **GIVEN** the folder of that worktree is back
- **WHEN** `list` runs
- **THEN** no vanished alert is raised

### Requirement: Work makes the folder again for a lease whose worktree folder is gone

`work` SHALL claim again, and run `git worktree add -f -f` over the entry that git still lists, when the head is `held` by this session or `released` and the folder of its worktree does not exist, so that the folder exists before `held` is written. When another session holds such a lease, `work` SHALL name that session and not `adopt`.

**Decisions**: D1314

#### Scenario: The holder works again after its folder was deleted by hand
- **GIVEN** a held lease of this session whose worktree is locked by Calmer and whose folder was deleted by hand
- **WHEN** this session runs `work` for the key
- **THEN** the folder exists with a checkout, git lists it once and locked, and the head is `held`

#### Scenario: A released lease whose folder is still gone
- **GIVEN** the same lease after `release`, with the folder still gone
- **WHEN** this session runs `work` for the key
- **THEN** the folder exists again and the head is `held`

#### Scenario: Another session meets the lease
- **GIVEN** a held lease of another session whose folder is gone
- **WHEN** this session runs `work` for the key
- **THEN** the exit is needs-user, the message names the holding session and its `work`, and no record is written

### Requirement: Adopt refuses a worktree whose folder is gone

`adopt` SHALL exit with an error and write no record when git lists the worktree of the key and its folder does not exist. The message names the vanished alert and the session that runs `work`, or says that `work` makes a new worktree when the head is `released` or absent.

**Decisions**: D1314

#### Scenario: Another session adopts a vanished lease
- **GIVEN** a held lease of session A whose folder was deleted by hand
- **WHEN** session B runs `adopt --confirm` for the key
- **THEN** the exit is an error, the message names session A and its `work`, and the head is unchanged

#### Scenario: The holder adopts its own vanished lease
- **GIVEN** the same lease
- **WHEN** session A runs `adopt`
- **THEN** the exit is an error and the head is unchanged

#### Scenario: A released lease whose folder is gone
- **GIVEN** a released lease whose folder is gone and that git still lists
- **WHEN** `adopt` runs
- **THEN** the message says that nothing is adopted and that `work` makes a new worktree

### Requirement: Release and adopt refuse a head that a live creator or pruner holds

After the repair of the key, `release` and `adopt` SHALL exit with the stale exit and the repair-first message, and write no record, when the head is `creating` or `pruning` and its creator is alive, as `work` already does.

**Decisions**: D1314

#### Scenario: Release over a live creating head
- **GIVEN** a `creating` head of this session whose creator is alive
- **WHEN** this session runs `release` for the key
- **THEN** it exits with the stale exit and the repair-first message, and no record is written

#### Scenario: Adopt over a live pruning head
- **GIVEN** a `pruning` head of another session whose pruner is alive
- **WHEN** this session runs `adopt --confirm` for the key
- **THEN** it exits with the stale exit and the repair-first message, and no record is written
