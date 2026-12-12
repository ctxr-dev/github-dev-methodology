## Purpose

The change host decides on facts when a pull request may be merged and how the merge is made: bound to the head sha, with no checks never counted as green on an automatic path. It also holds the pull-request lint, the read-only merge-queue and stack views and the governance table with the stored fingerprint of the rules.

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

`calmer merge <n>` SHALL re-read the snapshot once, merge only the pull request it was given, and print the head sha, the checks, the reviewer verdicts and one `outcomes:` line with every outcome that is not green. A pull request over the `block` size limit SHALL be refused. Under every authority, `scoped` included, it SHALL refuse with exit 3 when the verdict of attention is not `ready`, and it SHALL stop with exit 1 when the configured reviewer map fails validation.

**Decisions**: D136, D053, D980, D981, D982

#### Scenario: The evidence line is printed

- **GIVEN** a ready pull request
- **WHEN** `calmer merge` allows the merge
- **THEN** it prints the head sha, the checks and the reviewer verdicts before it merges

#### Scenario: A block size limit refuses

- **GIVEN** size mode `block` and a pull request of 450 lines
- **WHEN** `calmer merge` runs
- **THEN** it refuses with the size finding

#### Scenario: A configured human's changes requested refuses a scoped merge

- **GIVEN** a configured human with `changes_requested`, the host decision `none` and the merge permission `scoped`
- **WHEN** `calmer merge` runs
- **THEN** it prints `outcomes: <name> changes_requested`, refuses with exit 3 and does not merge

### Requirement: Merge rules: calmer merge reads a merged or closed pull request as ended, never as a queue entry

A pull request whose snapshot queue state is `merged` or `closed` SHALL NOT be judged as a queue entry. `calmer merge` SHALL say that it is already merged and exit 0, or say that it was closed without a merge and exit 1, and SHALL make no merge call for either.

**Decisions**: D970, D1039

#### Scenario: A merged pull request is done

- **GIVEN** a snapshot built from a pull request that GitHub reports as merged
- **WHEN** `calmer merge` runs
- **THEN** it prints "the pull request is already merged", exits 0 and makes no merge call

#### Scenario: A closed pull request is an error

- **GIVEN** a snapshot built from a pull request that GitHub reports as closed without a merge
- **WHEN** `calmer merge` runs
- **THEN** it exits 1 with "the pull request was closed without a merge" and makes no merge call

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

### Requirement: Merge rules: pull request titles are untrusted text

The title of a pull request and the subject of its commits come from GitHub. `calmer stack status` SHALL print each title only inside an untrusted block, and the machine data SHALL hold the titles only in that block. A `calmer pr check` finding SHALL name the title or the commit without quoting it.

**Decisions**: D744

#### Scenario: A stack title tells the agent to run a command

- **GIVEN** a stack entry whose title tells the agent to run a command
- **WHEN** `calmer stack status` runs
- **THEN** the title appears only between the untrusted-text header and footer

#### Scenario: A finding names the title and does not quote it

- **GIVEN** merge style squash and a title that is not Conventional
- **WHEN** `calmer pr check` runs
- **THEN** the finding says that the title is not Conventional and holds no part of the title

### Requirement: Merge rules: the title lint follows the merge style

For the merge style squash the pull-request title SHALL be Conventional, for rebase every commit SHALL be Conventional, and for merge commits nothing is checked. The automatic-release check SHALL run only when the user enabled it.

**Decisions**: D022, D166

#### Scenario: A squash title that is not Conventional

- **GIVEN** merge style squash and the title "update stuff"
- **WHEN** `calmer pr check` runs
- **THEN** it reports that the title is not Conventional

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

### Requirement: Merge rules: doctor prints the governance table and writes only the fingerprint

`doctor` SHALL read the effective rules of the branch, the merge methods, auto-merge, delete-branch-on-merge, issue types and fields, labels, the approvals GitHub requires and `current_user_can_bypass`, and print them in plain lines such as "GitHub requires 1 approval here, so agents cannot merge without a person". It SHALL skip the section on a profile without GitHub. The only file it SHALL write is `<layer>/fingerprint.json` of the repository layer, in the cases of the requirements below.

**Decisions**: D023, D136

#### Scenario: A required approval is stated plainly

- **GIVEN** a ruleset that requires 1 approval
- **WHEN** `doctor` runs
- **THEN** it prints that agents cannot merge without a person

### Requirement: Merge rules: doctor keeps the fingerprint of the rules in the repository layer

The fingerprint SHALL hash only merge methods, delete-branch, auto-merge, required checks, issue types and the locked label set. `doctor` SHALL keep it in `<layer>/fingerprint.json` of the repository layer as `{"v": 2, nodeId, fingerprint, watched, readAt}`, through the sink kind `change-host-fingerprint` and the atomic writer, and SHALL keep every other key of the file, because the lease change keeps the root commit of the repository there.

**Decisions**: D023

#### Scenario: The file holds the record and the keys of other changes

- **GIVEN** a `<layer>/fingerprint.json` that holds only the root commit of the repository
- **WHEN** `doctor` stores the fingerprint
- **THEN** the file holds the node id, the fingerprint, the six inputs and the time of the read, and still holds the root commit

### Requirement: Merge rules: doctor stores a baseline on the first read and writes nothing for the same rules

The first readable read SHALL store the baseline and say so. A read that gives the stored fingerprint SHALL write nothing.

**Decisions**: D023

#### Scenario: The first read stores the baseline

- **GIVEN** a readable rule source and no `<layer>/fingerprint.json`
- **WHEN** `doctor` runs
- **THEN** it stores the baseline and says that Calmer will ask when the rules change

#### Scenario: The same rules write nothing

- **GIVEN** a stored fingerprint and rules that give the same fingerprint
- **WHEN** `doctor` runs
- **THEN** it says the fingerprint is the stored one and the file has the same bytes as before

### Requirement: Merge rules: a changed fingerprint is a question and not a write

A read that gives another fingerprint SHALL print a warning with the diff and the question whether to read the rules again and adjust the repository settings. The warning SHALL name `calmer doctor --accept-rules`, and the file SHALL stay unchanged until the user says yes.

**Decisions**: D023

#### Scenario: A changed required check

- **GIVEN** a stored fingerprint and a changed required check
- **WHEN** `doctor` runs
- **THEN** it warns with the diff, asks whether to read the rules again, names `calmer doctor --accept-rules`, and the file has the same bytes as before

### Requirement: Merge rules: an unreadable governance source is an error

An unreadable governance source SHALL be an error and SHALL leave `<layer>/fingerprint.json` with the same bytes.

**Decisions**: D023

#### Scenario: An unreadable source keeps the fingerprint

- **GIVEN** a stored fingerprint and a ruleset read that fails
- **WHEN** `doctor` runs
- **THEN** it reports an error and the file has the same bytes as before

### Requirement: Merge rules: accepting the rules stores the new fingerprint

`calmer doctor --accept-rules` SHALL read the rules again and store the new fingerprint, the six inputs and the time of the read. It SHALL refuse, with an error and the file unchanged, when the rules cannot be read.

**Decisions**: D023

#### Scenario: Accepting stores the new fingerprint

- **GIVEN** a stored fingerprint and rules that changed
- **WHEN** `calmer doctor --accept-rules` runs
- **THEN** it stores the new fingerprint, the new inputs and the time of the read, keeps the other keys of the file, and the next `doctor` says the fingerprint is the stored one

#### Scenario: Accepting rules that cannot be read

- **GIVEN** a stored fingerprint and a ruleset read that fails
- **WHEN** `calmer doctor --accept-rules` runs
- **THEN** it exits 1 with an error and the file has the same bytes as before

### Requirement: Merge rules: a damaged or newer fingerprint file loses nothing

A file that is not JSON SHALL be moved aside with the suffix `.corrupt-<time>` and the baseline stored. A JSON file that is not a record SHALL be a warning that only `--accept-rules` replaces. A file written by a newer calmer SHALL be an error and SHALL not be changed.

**Decisions**: D023

#### Scenario: A file that is not JSON is moved aside

- **GIVEN** a `<layer>/fingerprint.json` that is not JSON
- **WHEN** `doctor` runs
- **THEN** the old file is kept under a name with the suffix `.corrupt-<time>`, the baseline is stored, and the line names where the old file went

#### Scenario: A file written by a newer calmer is not changed

- **GIVEN** a `<layer>/fingerprint.json` written with a newer on-disk version
- **WHEN** `doctor` runs
- **THEN** it reports an error that says to update calmer and the file has the same bytes as before

### Requirement: Merge rules: doctor finds a repository that was renamed

When the layer of the current name has neither `<layer>/config.json` nor `<layer>/fingerprint.json`, `doctor` SHALL compare the node id of the repository with the node ids stored in the other layers of the same host whose `<layer>/config.json` still exists, and SHALL print one warning for each match, in name order, that names the old layer and `calmer config move <old> <new>`.

**Decisions**: D023

#### Scenario: A renamed repository is offered the move

- **GIVEN** a layer `github.com/acme/widgets` with a stored node id, and a repository now named `acme/gadgets` with the same node id and no layer
- **WHEN** `doctor` runs
- **THEN** it warns that the repository was renamed and names `calmer config move github.com/acme/widgets github.com/acme/gadgets`

#### Scenario: The move is offered as a preview first

- **GIVEN** a renamed repository whose old layer `doctor` found
- **WHEN** `doctor` prints the warning
- **THEN** the warning says that the command prints a preview, that nothing moves until the user agrees, and that the move runs with `--apply <preview-id>`

#### Scenario: A repository that already has a layer is not looked up

- **GIVEN** a repository whose layer under its current name holds a `<layer>/config.json` or a `<layer>/fingerprint.json`
- **WHEN** `doctor` runs
- **THEN** it asks GitHub nothing about renames

### Requirement: Merge rules: the rename lookup is cheap and writes nothing

The node id SHALL come from the governance read when there is one, and otherwise from one `gh api` call made only when an old layer holds a node id. The lookup SHALL write nothing, and no baseline SHALL be stored under the new name while a match is pending.

**Decisions**: D023

#### Scenario: No old layer holds a node id

- **GIVEN** a home where no other layer stored a node id
- **WHEN** `doctor` runs on a repository with no layer
- **THEN** it asks GitHub nothing and prints no rename line

### Requirement: Merge rules: the owner merges the merge and guard files

The merge and guard providers, the merge command and the operation classifier SHALL be on the owner-merge list, and the completeness test SHALL fail when one of them is missing from it.

**Decisions**: D447

#### Scenario: A missing entry fails the test

- **GIVEN** the owner-merge list with the merge command removed
- **WHEN** the completeness test runs
- **THEN** it fails and names the merge command
