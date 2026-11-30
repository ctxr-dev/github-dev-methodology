## Purpose

The change host decides on facts when a pull request may be merged and how the merge is made: bound to the head sha, with no checks never counted as green on an automatic path. It also holds the pull-request lint, the read-only merge-queue and stack views and the read-only governance table.

## ADDED Requirements

### Requirement: Merge rules: an automatic path needs one successful required check

On an automatic path (a `scoped` merge or auto-merge) at least one required check SHALL have succeeded, and a null or empty status rollup SHALL be `no checks` and not ready. Under `ask` or `never` such a pull request is ready and the evidence says "no checks ran".

**Decisions**: D087, D136

#### Scenario: No checks is not ready for a scoped merge

- **GIVEN** a dependency pull request with an empty rollup under `scoped`
- **WHEN** the merge readiness is judged
- **THEN** it is not ready

#### Scenario: No checks under ask

- **GIVEN** the same pull request under `ask`
- **WHEN** the merge readiness is judged
- **THEN** it is ready and the evidence says "no checks ran"

### Requirement: Merge rules: doctor errors on automatic authority with no required check

`doctor` SHALL report an error when the merge or auto-merge authority is `scoped` and the repository has no required check.

**Decisions**: D087

#### Scenario: Scoped merge with no required check

- **GIVEN** `permissions.merge` is `scoped` and the base branch has no required check
- **WHEN** `doctor` runs
- **THEN** it reports an error that names the missing required check

### Requirement: Merge rules: a merge is bound to the judged head sha

A merge SHALL pass the judged head sha to the server: `calmer merge` uses `merge-async` with the `sha`, one merge per command, and `gh pr merge` carries `--match-head-commit`. A head that moved after the verdict SHALL be refused, and `--admin`, `--auto` and `bypass_rules` SHALL never be inside a `scoped` scope.

**Decisions**: D053, D196

#### Scenario: A moved head is refused

- **GIVEN** a verdict for sha A and a head that moved to sha B
- **WHEN** `calmer merge` runs
- **THEN** the server refuses and nothing is merged

#### Scenario: Bypass is out of scope

- **GIVEN** a merge call with `bypass_rules`
- **WHEN** the scope is judged
- **THEN** it is outside every `scoped` scope

### Requirement: Merge rules: the scoped dependency merge needs four facts

A `scoped` merge SHALL hold only when the author login is in the allowlist (`dependabot[bot]`, `renovate[bot]`; an App's `__typename` alone is not enough), the update is patch or minor, the waiting period of 14 days has run from the last head push and not from creation, and at least one required check succeeded.

**Decisions**: D087, D160, D196

#### Scenario: The wait counts from the last push

- **GIVEN** a bot pull request created 20 days ago whose head was pushed 3 days ago
- **WHEN** the scoped merge is judged
- **THEN** the waiting period has not run and the merge asks

#### Scenario: A look-alike author fails

- **GIVEN** an author that is an App but not in the allowlist
- **WHEN** the scoped merge is judged
- **THEN** the scope does not hold

### Requirement: Merge rules: calmer merge merges one pull request and prints its evidence

`calmer merge <n>` SHALL re-read the snapshot once, merge only the pull request it was given, and print the head sha, the checks and the reviewer verdicts. A pull request over the `strict` size limit SHALL be refused.

**Decisions**: D136, D053

#### Scenario: The evidence line is printed

- **GIVEN** a ready pull request
- **WHEN** `calmer merge` allows the merge
- **THEN** it prints the head sha, the checks and the reviewer verdicts before it merges

#### Scenario: A strict size limit refuses

- **GIVEN** `strict` size and a pull request of 450 lines
- **WHEN** `calmer merge` runs
- **THEN** it refuses with the size finding

### Requirement: Merge rules: the merge queue is read and never written

The poll snapshot SHALL add `isInMergeQueue`, `isMergeQueueEnabled` and `mergeQueueEntry{state, position, estimatedTimeToMerge}`. `merge` and `pr watch` SHALL print "queued, position N" and keep watching until `merged`, or exit 1 with the reason when the entry leaves the queue.

**Decisions**: D114

#### Scenario: A queued entry is watched

- **GIVEN** a pull request at position 2 of the queue
- **WHEN** `pr watch` polls
- **THEN** it prints "queued, position 2" and keeps watching

#### Scenario: An entry that leaves the queue

- **GIVEN** an entry that leaves the queue without a merge
- **WHEN** `pr watch` polls
- **THEN** it exits 1 with the reason

### Requirement: Merge rules: enqueued is not merged

Only the state `merged` SHALL count as a merge: lease release and prune SHALL not run for an entry that is only `enqueued`.

**Decisions**: D114

#### Scenario: An enqueued entry keeps its lease

- **GIVEN** a pull request whose queue entry is `enqueued`
- **WHEN** the lease release is judged
- **THEN** the lease is kept

### Requirement: Merge rules: doctor reports merge-queue availability

`doctor` SHALL print "merge queue: available" or "not available (private repo, plan: team)" as read-only lines.

**Decisions**: D114

#### Scenario: A private repository on a team plan

- **GIVEN** a private repository on a team plan
- **WHEN** `doctor` runs
- **THEN** it prints "not available (private repo, plan: team)"

### Requirement: Merge rules: stacks are read-only in v2.0.0

`pr watch` SHALL read `stack{}` and `stackEntry{}` and `calmer stack status` SHALL print them. v2.0.0 SHALL make no stack write and use no `gh-stack` binary.

**Decisions**: D053, D083

#### Scenario: Stack status only reads

- **GIVEN** a pull request in a stack
- **WHEN** `calmer stack status` runs
- **THEN** it prints the stack and makes no write call

### Requirement: Merge rules: the title lint follows the merge style

For the merge style squash the pull-request title SHALL be Conventional, for rebase every commit SHALL be Conventional, and for merge commits nothing is checked. The automatic-release check SHALL run only when the user enabled it.

**Decisions**: D022, D166

#### Scenario: A squash title that is not Conventional

- **GIVEN** merge style squash and the title "update stuff"
- **WHEN** `calmer pr check` runs
- **THEN** it reports the title

#### Scenario: Merge commits are not linted

- **GIVEN** merge style merge commits and any title
- **WHEN** `calmer pr check` runs
- **THEN** it reports no title finding

### Requirement: Merge rules: the disclosure follows the answer

The disclosure of agent work SHALL be hidden by default, or a label plus an Authorship block, or that plus a trailer (Assisted-by or the tool's own). An agent SHALL never add `Signed-off-by`.

**Decisions**: D031

#### Scenario: The default shows nothing

- **GIVEN** the default answer
- **WHEN** a pull request is checked
- **THEN** no label, block or trailer is required

#### Scenario: Signed-off-by from an agent

- **GIVEN** a commit with a `Signed-off-by` line written by an agent
- **WHEN** `calmer pr check` runs
- **THEN** it reports the line

### Requirement: Merge rules: doctor prints the governance table read-only

`doctor` SHALL read the effective rules of the branch, the merge methods, auto-merge, delete-branch-on-merge, issue types and fields, labels, the approvals GitHub requires and `current_user_can_bypass`, and print them in plain lines such as "GitHub requires 1 approval here, so agents cannot merge without a person". It SHALL write nothing and skip the section on a profile without GitHub.

**Decisions**: D023, D136

#### Scenario: A required approval is stated plainly

- **GIVEN** a ruleset that requires 1 approval
- **WHEN** `doctor` runs
- **THEN** it prints that agents cannot merge without a person

### Requirement: Merge rules: an unreadable governance source is an error

An unreadable governance source SHALL be an error and SHALL never update `fingerprint.json`. The fingerprint SHALL hash only merge methods, delete-branch, auto-merge, required checks, issue types and the locked label set, and a change SHALL make the agent ask the user whether to refetch, with the diff shown.

**Decisions**: D023

#### Scenario: A changed required check

- **GIVEN** a stored fingerprint and a changed required check
- **WHEN** the next read detects the change
- **THEN** the agent asks whether to refetch and shows the diff

#### Scenario: An unreadable source keeps the fingerprint

- **GIVEN** a ruleset read that fails
- **WHEN** `doctor` runs
- **THEN** it reports an error and leaves `fingerprint.json` unchanged

### Requirement: Merge rules: the owner merges the merge and guard files

The merge and guard providers, the merge command and the operation classifier SHALL be on the owner-merge list, and the completeness test SHALL fail when one of them is missing from it.

**Decisions**: D447

#### Scenario: A missing entry fails the test

- **GIVEN** the owner-merge list with the merge command removed
- **WHEN** the completeness test runs
- **THEN** it fails and names the merge command
