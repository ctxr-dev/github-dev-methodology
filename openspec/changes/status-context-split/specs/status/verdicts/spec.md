## Purpose

`calmer status` shows a person, in one screen, which work needs them, which waits on CI or review, which an agent holds and which can be cleaned up. Its rows come from the verdict of `attention`, so a person reading status, a waiting agent and a script reading `--json` all see the same answer, and its JSON form is a frozen contract that other tools can depend on.

## ADDED Requirements

### Requirement: Status groups work by who must act next

`calmer status` SHALL print five groups in this order: Needs you; Waiting on CI or review; Agent holds the lease; Done and prune candidates; Foreign worktrees.

**Decisions**: D114, D095

#### Scenario: The groups appear in order

- **GIVEN** one row for each group
- **WHEN** `calmer status` prints
- **THEN** the groups appear in the stated order

### Requirement: A status row has the frozen fields

Each row SHALL be `{group, repo, key, branch, path, pr, state, reason, since, needs_you}`, validated by a frozen JSON Schema. Main commits the schema and the golden fixtures in wave 1, and the status slice implements against that frozen contract.

**Decisions**: D114

#### Scenario: A row outside the schema fails

- **GIVEN** a row without `needs_you`
- **WHEN** the golden test validates it against the schema
- **THEN** the test fails and names the field

### Requirement: A healthy repo collapses to one line

A repo with nothing that needs anyone SHALL print as one line.

**Decisions**: D114

#### Scenario: Nothing to do prints one line

- **GIVEN** a repo with no open work, no lease and no foreign worktree
- **WHEN** `calmer status` prints
- **THEN** the repo takes one line

### Requirement: State and needs-you come from attention

For a row with a pull request, `state` SHALL be the verdict of `attention` and the group SHALL follow it; `needs_you` SHALL come from the same function, shared with `pr watch`. Status never derives them itself.

**Decisions**: D114, D225

#### Scenario: Status and watch agree

- **GIVEN** a snapshot whose verdict is `you`
- **WHEN** `status` and `pr watch` read it
- **THEN** both give `needs_you` true and the row is in Needs you

### Requirement: Needs-you holds you and unscoped ready, oldest first

The Needs you group SHALL hold the verdict `you` and, under `ask` or `never`, `ready`, ordered by the oldest `since` first. `since` starts at the current turn.

**Decisions**: D114, D225

#### Scenario: The oldest wait is first

- **GIVEN** two rows in Needs you with different `since`
- **WHEN** `calmer status` prints
- **THEN** the row with the older `since` comes first

### Requirement: The JSON form is a stable envelope

`calmer status --json` SHALL print the envelope `{proto, ok, data, warnings, errors}` with `data.needs_you`, `data.waiting`, `data.holds_lease`, `data.done` and `data.foreign`. It is the stable integration contract, and commands return envelopes and only the entry point prints.

**Decisions**: D114

#### Scenario: The golden envelope matches

- **GIVEN** a golden fixture for a repo with one row in each group
- **WHEN** `status --json` runs on that state
- **THEN** the output equals the fixture

### Requirement: Status prints waits in words and highlights a long one

`status` SHALL print "waiting 1.4 days on dana" and highlight a wait over one business day. This is a display rule from `since`, on server time, and not configurable.

**Decisions**: D132

#### Scenario: A two-day wait is highlighted

- **GIVEN** a person asked 1.4 business days ago
- **WHEN** `calmer status` prints
- **THEN** the row reads "waiting 1.4 days on dana" and is highlighted

### Requirement: An unowned worktree is foreign

A worktree that no lease owns, a detached one included, SHALL be listed under Foreign worktrees, matched by its recorded path and common dir and not by its branch.

**Decisions**: D148

#### Scenario: A detached worktree without a lease

- **GIVEN** a detached worktree with no lease
- **WHEN** `calmer status` prints
- **THEN** it appears under Foreign worktrees

### Requirement: Only a merged pull request is done

A pull request in the merge queue with state `enqueued` SHALL not be listed as done or as a prune candidate; only `merged` counts.

**Decisions**: D114

#### Scenario: An enqueued pull request stays under Waiting

- **GIVEN** a merge-queue entry that is `enqueued`
- **WHEN** `calmer status` prints
- **THEN** the row is under Waiting and not under Done

### Requirement: Status lines use plain words

Every `status` line SHALL explain itself to a user who knows none of Calmer's terms, with no jargon such as "lease" left unexplained, and read as a short note under the posted-text rules.

**Decisions**: D135, D227

#### Scenario: A line with jargon fails the copy test

- **GIVEN** a status line template with an unexplained internal term
- **WHEN** the copy test runs
- **THEN** it fails and names the line

### Requirement: Status reads no pull request on a profile without them

On a profile without pull requests (`branches-only`) status SHALL make 0 `gh` calls and show only worktrees and leases.

**Decisions**: D169, D225

#### Scenario: Branches-only status makes no call

- **GIVEN** the `branches-only` profile and a recording fake `gh`
- **WHEN** `calmer status` runs
- **THEN** the fake `gh` records 0 calls
