## Purpose

The e2e layer runs the offline scenarios of the whole product against a fake gh and a sandbox, and the live and client proofs by hand, so that the pieces are proven to work together.

## ADDED Requirements

### Requirement: Offline e2e runs the scenarios in check

`e2e/run.mjs` SHALL run the offline scenarios below with the fake `gh` and the sandbox environment, and `npm run e2e` MUST be a step of `npm run check`.

**Decisions**: D089, D277

#### Scenario: A failing scenario fails the step

- **GIVEN** an offline scenario that fails
- **WHEN** `npm run e2e` runs
- **THEN** it exits non-zero and the `e2e` step of `check` fails

### Requirement: Offline e2e proves init at three layers

The init scenario SHALL cover init at three layers, live inheritance, the affected-repos preview, "use the place above again" and an empty selection that activates the repo.

**Decisions**: D001, D004, D128, D129

#### Scenario: An empty selection activates

- **GIVEN** global and org layers with settings and a repo with none
- **WHEN** init runs in the repo with an empty selection
- **THEN** the repo is active and the effective value follows a later change of the org layer

### Requirement: Offline e2e proves branches-only with zero GitHub calls

The `branches-only` scenario SHALL run end to end with 0 GitHub calls, proven by the fake `gh` log, and with the default config so that the footprint checks apply. On that profile `pr watch` and `pr request-reviews` SHALL read no pull request, even where the host holds an open one.

**Decisions**: D169, D221, D225

#### Scenario: No call reaches GitHub

- **GIVEN** a repo on `branches-only` with the default config
- **WHEN** the scenario runs from init to cleanup
- **THEN** the fake `gh` log holds 0 invocations

#### Scenario: The review commands read no pull request

- **GIVEN** a repo on `branches-only` with the default config and an open pull request on the fake host
- **WHEN** `pr watch` and `pr request-reviews` run for that pull request
- **THEN** each prints that the profile does not use reviews, and the fake `gh` log holds 0 invocations

### Requirement: Offline e2e proves plan sync, validate and a refused claim

The work-item scenario SHALL cover plan sync, validate and a claim, and a claim with open blockers MUST be refused.

**Decisions**: D013

#### Scenario: A blocked claim is refused

- **GIVEN** an issue with an open blocker
- **WHEN** a claim is requested
- **THEN** the claim is refused

### Requirement: Offline e2e proves the add race, handoff and crash repair

The lease scenario SHALL cover the add race, the handoff, and the crash repair of a killed prune and a killed create.

**Decisions**: D068, D150

#### Scenario: A killed create is repaired

- **GIVEN** a create that was killed after the first write
- **WHEN** repair runs
- **THEN** the state is complete and no second worktree exists

### Requirement: Offline e2e proves the lock matrix through the hook and launcher of each client

The lock scenario SHALL run every row of the lock matrix, generated and printed by the tests, and every hand-written call of the parts D and E of the matrix (plan lines 266 and 267, written in `e2e/scenarios/lib/matrix-cases.json`), through the product hook entry point of each client, and one row of each part, decision and rule through the shipped launcher of each client, with the real pattern data and recorded per-client payloads, after the session start of each client.

**Decisions**: D137, D150

#### Scenario: The session start comes before the first row

- **GIVEN** the world of a client that is a healthy machine: its offline gh answers the probes of the drift contract as the real gh does, and it has a git config file that git reads
- **WHEN** the scenario fires the session start event of the client through its shipped launcher, or through its real extension on OMP, before the first row
- **THEN** the record of git config files lists the git config file of the world before any row is run
- **AND** the drift state holds no open group, so that no drift caps a scoped lock

#### Scenario: Every client row is run

- **GIVEN** the generated lock matrix
- **WHEN** the scenario runs each row through the product hook entry point of each client
- **THEN** each row's decision equals the expected hand-written decision

#### Scenario: A hand-written case of part D or E is a row of every client

- **GIVEN** the calls of a case of the parts D and E, the authority each call is run under and the decision it expects, written in `e2e/scenarios/lib/matrix-cases.json`
- **WHEN** the scenario builds the matrix
- **THEN** each call is a row on every client in the world of its authority, and a call that expects `ask` expects `deny` on Codex and on OMP without a screen
- **AND** no call is run twice under one authority, and every case id lies in the series C86 to C241

#### Scenario: A sample of each part, decision and rule is run through the launcher

- **GIVEN** the generated lock matrix
- **WHEN** the scenario runs one row of each part, decision and rule through the shipped launcher of each client
- **THEN** each of those rows' decision equals the expected hand-written decision

### Requirement: Scenario 05 claims no state case that its world cannot hold

The lock scenario SHALL claim a state case of C1 to C85 only as a row in a world that holds the state the case names. Of the 82 state cases, 41 are calls of the generated matrix in another state, 6 appear only in other scenarios, 15 only in unit tests and 20 nowhere. A case that needs a state that no scenario builds (no global file, no sentinel, a broken launcher, a stale preview, a pinned branch tip) is not proven end to end.

**Decisions**: D816

#### Scenario: A state case without a world is not a row

- **GIVEN** a state case whose state no scenario builds
- **WHEN** the lock scenario builds its rows
- **THEN** the case is not a row, and the call of the matrix is not counted as proof of that state

### Requirement: Offline e2e proves cleanup preview and apply

The cleanup scenario SHALL cover preview and apply with ignored files, pins, the foreign table and sweep survival.

**Decisions**: D068, D271

#### Scenario: Ignored files are summarised and a prune waits for its confirmation

- **GIVEN** a merged worktree that holds ignored files
- **WHEN** cleanup previews and applies
- **THEN** the preview lists the ignored files by folder and size and removes nothing, and the apply removes the worktree after its pin

### Requirement: Offline e2e proves a secondary-limit storm

The rate-limit scenario SHALL run a secondary-limit storm with 4 processes and record 0 violations. It SHALL time each `gh` call by the moments at which the product sent it and received its answer, and a call with no such stamp SHALL fail the scenario.

**Decisions**: D079

#### Scenario: Four processes stay within the gate

- **GIVEN** a world that injects a secondary limit
- **WHEN** 4 processes write at once
- **THEN** no process breaks the pacing gate

#### Scenario: A slow start of the fake gh process is no violation

- **GIVEN** a machine so loaded that each fake `gh` process starts up to a second after the product sent its call, by a different delay for each call
- **WHEN** the storm is checked
- **THEN** the gate and the spacing are read from the moments at which the product sent and received each call, and the start-up delay shows as no violation

#### Scenario: The login lookup is not held to the gate

- **GIVEN** each process asks for its login before it can read the shared gate
- **WHEN** the storm is checked
- **THEN** that lookup is no violation, and every other call is held to the gate

#### Scenario: Writes with no spacing fail the storm

- **GIVEN** a product that sends its writes with no spacing after a secondary limit
- **WHEN** the storm is checked
- **THEN** the check names each pair of writes that is too close and the span that is too short

### Requirement: Offline e2e proves format skew

The format scenario SHALL cover format skew: state and config whose `v` differs from the running version.

**Decisions**: D432

#### Scenario: A skewed state is handled

- **GIVEN** a state file with another `v`
- **WHEN** the product reads it
- **THEN** it takes the path the format rules give and loses no data

### Requirement: Offline e2e proves config move after a repo rename

The identity scenario SHALL cover a config move after a repo rename: the plain move writes a preview and moves nothing, and the move with the `--apply` id of that preview moves the layer, the lease chain and the worktree.

**Decisions**: D001, D249

#### Scenario: The config follows the rename

- **GIVEN** a repo whose origin url was renamed
- **WHEN** the config move runs with the `--apply` id of its preview
- **THEN** the repo resolves to its layers under the new identity

#### Scenario: A plain move moves nothing

- **GIVEN** a repo whose origin url was renamed
- **WHEN** the config move runs without `--apply`
- **THEN** it writes a preview, prints the apply command and moves no layer, lease or worktree

### Requirement: Offline e2e proves naming previews and an own-mode branch change

The naming scenario SHALL cover naming previews and a branch change in own mode.

**Decisions**: D172, D175, D211

#### Scenario: A branch change in own mode

- **GIVEN** a repo in own naming mode
- **WHEN** the branch name is changed
- **THEN** the preview and the applied name follow the own template

### Requirement: Offline e2e proves drift handling

The drift scenario SHALL simulate a tool change and cover the notice, the report, and the cap that lowers and lifts.

**Decisions**: D179, D191

#### Scenario: A simulated change is reported

- **GIVEN** a simulated change of an external tool
- **WHEN** drift probes run
- **THEN** the notice and the report appear and the cap lowers, then lifts when the contract matches again

### Requirement: Offline e2e proves reviewer scheme A

The reviewer scenario SHALL cover reviewer scheme A.

**Decisions**: D133

#### Scenario: Observe then fill

- **GIVEN** a repo with a reviewer scheme A configuration
- **WHEN** a pull request is opened
- **THEN** reviewers are observed first and filled by the rules of scheme A

### Requirement: Offline e2e proves the reviewer outcomes

The outcome scenario SHALL cover: red CI, fix, green, ready; changes requested, one `pr round`, push, one re-request, approve, ready; a silent bot skipped; a missing required approval giving `approval_required`; a check that never reports giving `blocked_by_rules`.

**Decisions**: D225, D235

#### Scenario: A missing approval is named

- **GIVEN** a green pull request without a required approval
- **WHEN** the outcome is read
- **THEN** the outcome is `approval_required`

### Requirement: Offline e2e proves the three cards on each client

The card scenario SHALL cover Careful team, Balanced and Solo autopilot on each client; under every card `git push --force`, `git push --force-w`, `git commit --no-verify`, `git commit --allow-empty`, `gh pr review --approve` and a comment delete MUST be denied with the terminal instruction, and a raw `resolveReviewThread` MUST ask.

**Decisions**: D231, D241, D243

#### Scenario: A force push is denied under every card

- **GIVEN** any of the three cards on any client
- **WHEN** `git push --force` is attempted
- **THEN** it is denied with the terminal instruction

### Requirement: Offline e2e proves secret masking

The secrets scenario SHALL seed a token in a drift report, a handoff note, an evidence record, `status --json`, a pull request body, a push's commit message, a `curl` call and an MCP input, and each MUST be masked or denied. An allowlisted value passes only in its file; a missing or corrupt dataset denies an external send and leaves local output masked by the core rules; a stale one only warns; a Write of a masked placeholder is denied.

**Decisions**: D300, D307

#### Scenario: A seeded token in a pull request body

- **GIVEN** a seeded token in a pull request body
- **WHEN** the body is sent
- **THEN** the send is denied or the token is masked

### Requirement: Live scenarios run only in the sandbox repository

`npm run e2e:live` SHALL run plan sync with field read-back, the PR loop, `merge-async` with a sha, labels archive, `/stacks` GET and the shipped GraphQL documents against the real server, only in `ctxr-dev/calmer-e2e-sandbox` through the live-guard. The sandbox repository is kept for later tests and its developer docs state its purpose, what tests may do and how to reset it.

**Decisions**: D054, D155, D280

#### Scenario: A live step runs through the guard

- **GIVEN** the sandbox repository
- **WHEN** `npm run e2e:live` runs a scenario
- **THEN** every call passes the live-guard and targets the sandbox

### Requirement: A live step the sandbox cannot run is recorded unavailable

A live step that the sandbox plan cannot run (merge queue; rulesets on private Free repos) SHALL be recorded `unavailable` and MUST NOT be skipped silently; recordings SHALL refresh the fake `gh` fixtures. Live tests run by hand on this machine and need no stored token.

**Decisions**: D280, D605

#### Scenario: Merge queue is recorded

- **GIVEN** a sandbox plan without merge queue
- **WHEN** the merge-queue step runs
- **THEN** the record holds `unavailable` for that step

### Requirement: The live run reads the sandbox rulesets before it merges and queues one pull request

Before its first scenario `npm run e2e:live` SHALL read the rulesets of the sandbox and MUST exit 1 without a write when the default branch has no active ruleset without bypass that holds pull request, force-push and deletion rules and no required status check, or when the agent token can rerun a job. The merge-queue step SHALL queue one run-tagged pull request under the ruleset `calmer-e2e-merge-queue`, dequeue it by the id of its entry and fail when the default branch moved.

**Decisions**: D868, D869, D870

#### Scenario: A ruleset with a required status check stops the run

- **GIVEN** a sandbox ruleset on the default branch with a required status check
- **WHEN** `npm run e2e:live` starts
- **THEN** it exits 1 before any scenario and writes nothing

#### Scenario: A queued pull request is dequeued

- **GIVEN** the standing ruleset of the sandbox
- **WHEN** the merge-queue step queues its pull request
- **THEN** the queue reads the pull request as queued, the step dequeues it, and the head of the default branch is unchanged

### Requirement: The live run reads the token class before its first call

`npm run e2e:live` SHALL read the token class of the agent's `gh` before its first call and MUST exit 3 when that read fails. By the owner's decision of 2026-12-03 the default `gh` login of the machine may be an admin account, so the read without `GH_CONFIG_DIR` MUST NOT stop the run: it prints one `warning:` line that names the default settings folder and the keychain and states the limit, that an agent that unsets `GH_CONFIG_DIR` or reads the keychain reaches that login.

**Decisions**: D472

#### Scenario: A classic token of the agent stops the run

- **GIVEN** an agent settings folder that holds a classic token
- **WHEN** `npm run e2e:live` starts
- **THEN** it exits 3 before any call

#### Scenario: An admin login in the default folder is a warning

- **GIVEN** an agent settings folder that holds a refused fine-grained token and a default settings folder that holds an admin login
- **WHEN** `npm run e2e:live` starts
- **THEN** it prints one `warning:` line that states the limit, makes no refusal and goes on to its first call

### Requirement: Client proofs run the real clients against the fake model

`npm run e2e:clients` SHALL run the real clients against the fake-model server, Codex included, and MUST fail the run when a hook cannot be proven.

**Decisions**: D181, D218

#### Scenario: An unprovable hook fails the run

- **GIVEN** a client whose hook cannot be proven
- **WHEN** `npm run e2e:clients` runs
- **THEN** the run fails

### Requirement: Client proofs refuse to run under a client

`npm run e2e:clients` SHALL refuse to run when a client binary is a process ancestor: it prints the line of copy item 71 and its own command for the owner's terminal, starts no client, writes no section of the record and exits 3, because the owner starts real clients.

**Decisions**: D740

#### Scenario: A client ancestor stops it

- **GIVEN** a client binary among the process ancestors
- **WHEN** `npm run e2e:clients` runs
- **THEN** it prints the owner's command, writes nothing and exits 3

### Requirement: A crashed hook fails every lock-matrix row and a near miss expects allow

The lock scenario SHALL count a hook that crashes (decision `error`) as a mismatch for every row, whatever the row expects. A row that names a rule that must not fire SHALL also name the decision it expects: the near misses of a remote ref expect `allow`, and their negative control expects a `deny` by that rule.

**Decisions**: D1089

#### Scenario: A crash is a mismatch on a row that names only an absent rule

- **GIVEN** a row that expects `allow` and that no `remote-refs` rule fires
- **WHEN** the hook of the client exits with an error on that call
- **THEN** the row is a mismatch that says the hook crashed and prints the reason

#### Scenario: A near miss that is denied by another rule is a mismatch

- **GIVEN** a near miss of a remote ref, such as `git remote -v`, run on each client
- **WHEN** the hook answers `deny` by a rule other than `remote-refs`
- **THEN** the row is a mismatch, and the same call passes only when the hook answers `allow`

### Requirement: Client proofs refuse a folder that is not a git checkout

`npm run e2e:clients` SHALL open the record port and its guard before it starts the first client. In a folder that is not a git checkout, such as the export of `npm run check`, it SHALL print the reason, start no client, write no section and exit 3.

**Decisions**: D1080, D1083

#### Scenario: The export of the check is not ready

- **GIVEN** a folder with no `.git`
- **WHEN** `npm run e2e:clients` runs there
- **THEN** it prints that the folder is not a git repository, starts no client, writes nothing and exits 3

### Requirement: The record port writes only the commit its guard cleared

The record port SHALL keep the commit that its guard cleared, SHALL refuse to write a section before the guard has run, SHALL refuse with `HEAD moved from <a> to <b>` when HEAD is no longer that commit, and SHALL write each section for the fingerprint of that commit, so a proof that ran on one tree never records itself against another.

**Decisions**: D1115

#### Scenario: A commit made during the run is refused

- **GIVEN** a record port whose guard cleared commit A, and a commit B made on top of A before the write
- **WHEN** the run writes its section
- **THEN** it throws `HEAD moved from A to B` and writes no record

#### Scenario: A write before the guard is refused

- **GIVEN** a record port whose guard has not run
- **WHEN** a section is written
- **THEN** it throws that the guard has not cleared a commit and writes no record
