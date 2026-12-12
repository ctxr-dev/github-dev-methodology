## Purpose

A lease says which session holds which work key in which worktree. This capability defines how Calmer tells a repository and a worktree apart, the lease record and its chain, the holder, the compare-and-swap that keeps two sessions from taking one key, and the evidence that a lease does not use. Every rule here has one test group and one fixture family.

## ADDED Requirements

### Requirement: Origin is read from the common config

The repository origin SHALL be read from the common config with `git config --file <common-dir>/config --get remote.origin.url`, so that `insteadOf` does not change it. A linked, detached, nested native and subdirectory worktree of one clone SHALL resolve the same identity. An `extensions.worktreeConfig` override changes one worktree only, so `doctor` SHALL warn when the worktree value differs.

**Decisions**: D140, D141, D144

#### Scenario: insteadOf does not change the identity
- **GIVEN** a clone whose origin is rewritten by an `insteadOf` rule
- **WHEN** the identity is resolved
- **THEN** it comes from the configured URL and not from the rewritten one

#### Scenario: A worktree override is reported
- **GIVEN** a worktree with a `worktreeConfig` override of `remote.origin.url`
- **WHEN** `doctor` runs there
- **THEN** it warns that the worktree value differs from the common one

### Requirement: A repository without origin gets a local identity

A repository without origin SHALL get the identity `local/<sha256(realpath(common-dir))[:16]>`, the same for every worktree of one clone; a second clone gets a different local identity. fingerprint.json SHALL also store the root-commit sha, and when the folder moves and the identity changes, `doctor` SHALL offer `config move` if the root commit matches an orphaned layer.

**Decisions**: D002, D145, D891

#### Scenario: A second clone differs
- **GIVEN** two clones of one repository with no origin
- **WHEN** the identity is resolved in each
- **THEN** the two identities differ

#### Scenario: A moved folder offers config move
- **GIVEN** a no-origin repository whose folder moved and whose root commit matches an orphaned layer
- **WHEN** `doctor` runs
- **THEN** it offers `config move`

### Requirement: Main checkout means git-dir equals common-dir

The main checkout SHALL be the checkout whose absolute git-dir equals its common-dir, and never one decided by a path prefix. A nested native worktree such as `main/.claude/worktrees/x` SHALL NOT be the main checkout.

**Decisions**: D146, D140

#### Scenario: A nested native worktree is not main
- **GIVEN** a worktree under the main checkout's `.claude/worktrees` folder
- **WHEN** the main-checkout test runs on it
- **THEN** the result is false

### Requirement: Hooks resolve the repository from the payload

A hook SHALL resolve the repository from the payload's `cwd` and the tool's target path, and never from the hook process's own cwd.

**Decisions**: D143, D146

#### Scenario: The payload decides
- **GIVEN** a hook process started in a folder of repository A and a payload whose `cwd` is in repository B
- **WHEN** the hook resolves the repository
- **THEN** it resolves repository B

### Requirement: A worktree maps to its lease by path and common dir

A worktree SHALL map to its lease by the recorded `path` and `common_dir`, never by the branch. A detached worktree, which is the Codex default, has no branch, and `status` SHALL show one that has no lease as foreign or untracked.

**Decisions**: D148, D062

#### Scenario: A renamed branch keeps its lease
- **GIVEN** a leased worktree whose branch was renamed
- **WHEN** the worktree is mapped
- **THEN** it maps to the same lease

#### Scenario: A detached worktree without a lease is shown as foreign
- **GIVEN** a detached worktree and no lease for its path
- **WHEN** `status` lists worktrees
- **THEN** it is listed as foreign or untracked

### Requirement: A working directory outside a work tree is no repo

A `cwd` inside the `.git` folder or outside any work tree SHALL be "no repo". A call that matches nothing locked SHALL be allowed, a locked pattern with no resolvable repo SHALL ask, and commands SHALL exit 2 with a plain message.

**Decisions**: D142, D143

#### Scenario: A command inside the git folder exits 2
- **GIVEN** a `cwd` inside the `.git` folder of a repository
- **WHEN** a command that needs a repository runs
- **THEN** it exits 2 with a plain message

### Requirement: A lease chain holds one record file per epoch

The chain of a key SHALL be `leases/<host>/<owner>/<repo>/<key>/<epoch>.json` in the home. A record SHALL be `{v, key, branch, path, common_dir, epoch, state: creating|held|pruning|released, client, session_id, created_at}`, plus `creator_pid` and `creator_start` in `creating` and `pruning` records only. There SHALL be no leases.json; `worktrees list` derives its table from the chains.

**Decisions**: D062, D067, D068, D1123

#### Scenario: Only a creating or pruning record has creator fields
- **GIVEN** a chain with a `creating` record, a `held` record and a `pruning` record
- **WHEN** the records are validated
- **THEN** only the `creating` and the `pruning` records have `creator_pid` and `creator_start`

### Requirement: The holder is the root session id

The holder of a lease SHALL be the root session id. Claude and Codex subagents share it, OMP subagents resolve through `parentId`, and only `agent.kind: main` SHALL lease. A shell that no client names SHALL lease under a terminal id, and a preview SHALL bind to the session that a client supplied and to none otherwise.

**Decisions**: D072, D062, D880

#### Scenario: An OMP subagent does not lease
- **GIVEN** an OMP subagent session that calls `work`
- **WHEN** the holder is resolved
- **THEN** the root session id is used and the subagent does not lease for itself

#### Scenario: A plain shell binds no preview to its terminal id
- **GIVEN** a shell that no client names, which leases under `terminal-<ppid>`
- **WHEN** it makes a cleanup preview and another such shell applies it
- **THEN** the preview is bound to no session and applies, while a preview made under one client session is refused under another

### Requirement: Mutating commands compare and swap on the head epoch

A mutating command SHALL change a chain only by compare-and-swap on the head epoch through `link()`, SHALL check the epoch, and a stale epoch SHALL exit 5. Records SHALL be written with fsync of the file and its directory, and a malformed record SHALL be quarantined. The key function SHALL live in the work-key module.

**Decisions**: D005, D062, D173

#### Scenario: Sixteen processes race for one key
- **GIVEN** 16 processes that claim the same key at once
- **WHEN** they all run
- **THEN** exactly one wins and the others fail without writing a record

#### Scenario: A stale epoch is refused
- **GIVEN** a command that holds epoch 2 while the head is epoch 3
- **WHEN** it tries to write
- **THEN** it exits 5 and the chain is unchanged

#### Scenario: A malformed record is quarantined
- **GIVEN** a chain with a truncated record file
- **WHEN** the chain is read
- **THEN** the file is quarantined and the chain is read from the valid records

### Requirement: The lease stores the immutable key and the observed branch

The lease SHALL store `key`, which is input and immutable, and `branch`, which is observed at `status`, `list` and `release`. A change of the branch SHALL print "branch changed: old to new". A parsed key SHALL be a hint and never identity.

**Decisions**: D175, D173

#### Scenario: A renamed branch is recorded
- **GIVEN** a lease whose agent ran `git switch -c` to a new name in own-rules mode
- **WHEN** `status` runs
- **THEN** it prints `branch changed: old to new` and records the new branch

### Requirement: A lease carries no liveness evidence, marker or pseudonym

In v2.0.0 a lease SHALL carry no heartbeat, TTL, machine or boot evidence, SessionEnd hook, invisible identity marker, body marker, ledger or HMAC pseudonym. The lease scope SHALL be the registry, claim-before-git, `add`, `release`, `adopt`, `list`, `repair`, state cleanup and prune.

**Decisions**: D062, D070, D057, D061

#### Scenario: A held lease never expires by itself
- **GIVEN** a held lease that is a year old
- **WHEN** `status` runs
- **THEN** the lease is still held and no liveness check runs
