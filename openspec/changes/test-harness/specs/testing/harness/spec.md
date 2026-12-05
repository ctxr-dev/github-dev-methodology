## Purpose

The test harness gives every other test one isolated place to run: a sandbox environment and sandbox copy of the product, a fake gh, a footprint check, a fail-closed live-guard, and the fixed commands of the test layers.

## ADDED Requirements

### Requirement: Seven test layers have fixed commands

The test system SHALL provide one command per layer: `npm test` (unit), `npm run e2e` (offline e2e), `npm run e2e:clients` (client proofs), `npm run e2e:live` (live), `npm run evals` (evals), `npm run mutate` (mutation) and `npm run check:matrix` (platform matrix).

**Decisions**: D277, D605

#### Scenario: Each layer has a script

- **GIVEN** the scripts of the root `package.json`
- **WHEN** the seven command names are looked up
- **THEN** each name resolves to a script

### Requirement: Only three layers run in check

`npm run check` SHALL run the unit, offline e2e and mutation layers only; the client proofs, live, evals and platform matrix layers MUST NOT run in it. A step whose runner does not exist yet SHALL be recorded `absent`, and a release check MUST fail on an absent step.

**Decisions**: D277, D600, D605

#### Scenario: Manual layers stay out of check

- **GIVEN** a clean committed tree
- **WHEN** `npm run check` finishes
- **THEN** the `check` section holds the unit, e2e and mutate steps and no step of the client proofs, live, evals or matrix layers

### Requirement: Unit tests need no network and no client

Unit tests SHALL run on `node:test` with no network, a fake `gh` and graders self-tested on canned transcripts; `npm test` MUST NOT start a client or make a model call.

**Decisions**: D180, D277

#### Scenario: A unit run makes no outside call

- **GIVEN** a host with no network access
- **WHEN** `npm test` runs
- **THEN** no test makes a network call, starts a client or calls a model

### Requirement: The sandbox environment is built from scratch

`tests/helpers/sandbox-env.mjs` SHALL build the environment from scratch with a temp `HOME`, client configuration folders, `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_NOSYSTEM` and `GH_CONFIG_DIR`, no inherited `GH_TOKEN` or `GITHUB_TOKEN`, and bare origins that use a sandbox-only `insteadOf`; a pre-flight MUST fail the run unless `gh auth status` fails inside the sandbox.

**Decisions**: D089

#### Scenario: The parent token does not leak

- **GIVEN** a parent environment that holds `GH_TOKEN`
- **WHEN** the sandbox environment is built
- **THEN** it holds no `GH_TOKEN` or `GITHUB_TOKEN` and every configuration variable names a temp path

### Requirement: The account folder is a parameter and no HOME moves a sentinel

The sandbox helper SHALL make a second temp folder that plays the account's home, write the sentinel there naming a temp Calmer home inside it, give that folder to every in-process call as a parameter, and install the sandbox copy of the product for each client that it starts, so that no `HOME` value moves a sentinel.

**Decisions**: D555, D562

#### Scenario: HOME does not choose the sentinel

- **GIVEN** an in-process call with `HOME` set to another folder
- **WHEN** the product looks up the sentinel
- **THEN** it reads the sentinel in the account folder given as the parameter

### Requirement: One builder makes the sandbox copy from the export

`tests/helpers/sandbox-copy.mjs` SHALL make the sandbox copy from the `git archive` export and the blob-id check of `check`; the copy MUST differ from the export only in the home lookup of the launcher and of the node lookup module, where it returns the account folder instead of asking the account database.

**Decisions**: D562

#### Scenario: A third changed file fails

- **GIVEN** a sandbox copy that differs from the export in a file other than the two lookup sites
- **WHEN** the builder test runs
- **THEN** the test fails and names that file

### Requirement: The shipped files ask the account database only

The shipped launcher and node lookup SHALL ask the account database only. On the host a test MUST check only the lookup's answer and no host test SHALL read a sentinel; the process legs and the tarball e2e run only in the Linux container legs, and on macOS every spawned Calmer process is the sandbox copy.

**Decisions**: D562

#### Scenario: The lookup answer ignores HOME

- **GIVEN** `HOME=/tmp/h` in front of the call
- **WHEN** node and the launcher look up the home
- **THEN** both return the folder of `os.userInfo().homedir`

### Requirement: Fake gh is a gh on PATH backed by a JSON world

`tests/helpers/fake-gh/` SHALL provide a `gh` on PATH backed by a JSON world that copies `gh api -i` exit and stdout semantics, rate-limit headers, secondary-limit injection, GraphQL partial errors and 304. The core and the first handlers belong to this change; each later operation is a handler file owned by the slice that adds it.

**Decisions**: D081

#### Scenario: A secondary limit is injected

- **GIVEN** a world that injects a secondary limit
- **WHEN** a scenario calls `gh api -i`
- **THEN** the answer carries the rate-limit headers and status that `gh api -i` shows

### Requirement: Fake gh logs every invocation

The fake `gh` SHALL log every invocation, so that a scenario can prove it made no GitHub call.

**Decisions**: D081

#### Scenario: The zero-call proof

- **GIVEN** a scenario that makes no GitHub call
- **WHEN** the scenario ends
- **THEN** the log holds 0 invocations

### Requirement: Fake gh fixtures come from recordings and match the schema dump

Fake `gh` fixtures SHALL come from the wave 0 recordings and MUST be validated against the live schema dump.

**Decisions**: D081

#### Scenario: A fixture the schema lacks fails

- **GIVEN** a fixture with a field that the schema dump does not have
- **WHEN** the validation test runs
- **THEN** the test fails

### Requirement: The footprint helper diffs the tree against an allowlist

`tests/helpers/footprint.mjs` SHALL diff the working tree and `.git` against an allowlist of worktree metadata, `refs/calmer/**`, objects, `config` worktree entries and `.github/ISSUE_TEMPLATE/*` after a yes; the allowlist MUST list every state file of the home tree.

**Decisions**: D118

#### Scenario: A stray file is caught

- **GIVEN** a scenario that leaves a file outside the allowlist
- **WHEN** the footprint helper runs
- **THEN** it fails and names the file

### Requirement: No ref under refs/calmer is pushed

After every scenario that pushes, the footprint helper SHALL list the scenario's bare origin with `git ls-remote` and fail on any ref whose name starts with `refs/calmer`; a unit test SHALL assert that no Calmer code path puts `refs/calmer` into a push refspec.

**Decisions**: D118

#### Scenario: A pinned ref on the origin fails

- **GIVEN** a bare origin that holds a ref under `refs/calmer`
- **WHEN** the footprint helper runs after the push
- **THEN** it fails

### Requirement: No Calmer name reaches a remote by default

A default-config run (fresh account folder and temp home, every naming card at its default, no explicit prefix pick) SHALL push and post nothing containing "calmer", case-insensitive, in refs, branch and tag names or any title, body, label, comment, commit message and trailer of the request log. Only a printed list of local-only places is allowed. A second run with the explicit `calmer-prefixed` card MUST push `calmer/…` and make the check fail.

**Decisions**: D118, D196

#### Scenario: The default run is clean

- **GIVEN** a default-config run that pushes and posts
- **WHEN** the check scans the origin and the request log
- **THEN** it finds no "calmer" outside the printed local-only list

#### Scenario: The explicit prefix proves the check can fail

- **GIVEN** a run with the `calmer-prefixed` card
- **WHEN** the run pushes
- **THEN** the origin holds `calmer/…` and the check fails

### Requirement: A fresh install writes nothing

A hook call with no sentinel SHALL leave the home folder, its state folder and the sentinel absent, and the footprint helper MUST check this after the call.

**Decisions**: D555

#### Scenario: A hook call on a fresh account

- **GIVEN** an account folder with no sentinel
- **WHEN** a hook call runs
- **THEN** the home folder, its state folder and the sentinel do not exist

### Requirement: The live-guard allows only exact call shapes pinned to the sandbox

`tests/helpers/live-guard.mjs` SHALL fail closed: it wraps the real `gh`, allows only exact call shapes (method and endpoint, or a GraphQL call matched by its operation name and its root fields, with its variables) pinned to `ctxr-dev/calmer-e2e-sandbox`, and MUST abort on any call it cannot parse.

**Decisions**: D155, D196

#### Scenario: An unlisted call aborts

- **GIVEN** a call shape that is not on the allowlist
- **WHEN** it reaches the live-guard
- **THEN** the guard aborts before the call leaves the machine

### Requirement: The live-guard matches a GraphQL call by its root fields as well as its name

The live-guard SHALL match every GraphQL call by the root fields of its selection: the root fields of the call MUST equal the root fields of the shape. A named call SHALL match only the shape that carries its name, and an anonymous call SHALL match only a shape without a name, because a name can be chosen freely and the root fields cannot. A shape without root fields MUST allow no call.

**Decisions**: D155, D196

#### Scenario: An anonymous call on an allowed root field passes

- **GIVEN** a shape without a name that allows the root field `repository`
- **WHEN** an anonymous query reads only `repository` with the pinned owner and name
- **THEN** the guard lets the call through

#### Scenario: An anonymous call on another root field aborts

- **GIVEN** a shape without a name that allows the root field `repository`
- **WHEN** an anonymous query reads `viewer`, or reads `repository` and `viewer`
- **THEN** the guard aborts and names the root fields it saw

#### Scenario: A named call must use the allowed root fields

- **GIVEN** a shape named `SandboxRepository` that allows the root field `repository`
- **WHEN** a call named `SandboxRepository` reads `viewer`
- **THEN** the guard aborts and names both sets of root fields

### Requirement: The live-guard accepts a percent-encoded name only in a name segment of a listed shape

The live-guard SHALL accept a percent-encoded escape in an endpoint only in the `{name}` segment of a listed shape, and MUST abort on an escape that encodes a dot, a slash, a backslash or a null byte, and on a percent sign that is not followed by two hexadecimal digits.

**Decisions**: D155, D196

#### Scenario: An encoded label name passes and a traversal escape aborts

- **GIVEN** a shape `PATCH repos/{repo}/labels/{name}`
- **WHEN** a call names the label `priority%3Ae2e-abc`, and another call names `a%2Fb` or `%2e%2e`
- **THEN** the first call passes and the others abort as paths that cannot be read plainly

### Requirement: The live-guard accepts only node ids from the sandbox

The live-guard SHALL accept only node ids that earlier sandbox calls minted or that it read from a sandbox object, and MUST abort on an unknown id.

**Decisions**: D196

#### Scenario: An unknown id aborts

- **GIVEN** a node id that no sandbox call returned
- **WHEN** a call uses it
- **THEN** the guard aborts

### Requirement: The live-guard scans text and endpoint settings for other repositories

The live-guard SHALL scan every body, title and commit message and abort on a cross-repo reference (`owner/repo#N`, a closing keyword aimed at another repo, or a URL to another repo), and SHALL check `orgs/<org>/*` endpoints, `GH_REPO`, `GH_HOST`, `--repo` and `-R` against the sandbox.

**Decisions**: D196

#### Scenario: A cross-repo reference aborts

- **GIVEN** a body that holds `owner/repo#N` for another repository
- **WHEN** the call reaches the guard
- **THEN** the guard aborts

### Requirement: Live tests run with a reduced PATH

Live tests SHALL run with PATH reduced to the shim directory and `node`; one test SHALL run with PATH poisoned by a fake `gh` and MUST show that the shim wins.

**Decisions**: D196

#### Scenario: A poisoned PATH does not win

- **GIVEN** a PATH that lists a fake `gh` first
- **WHEN** a live test runs
- **THEN** the call goes through the shim

### Requirement: A foreign read aborts the live run at startup

Before any live test starts, a read of a foreign repository through the live-guard MUST abort; if it does not, the run SHALL exit 3.

**Decisions**: D196

#### Scenario: The startup negative control

- **GIVEN** a read of a foreign repository
- **WHEN** the live run starts
- **THEN** the guard aborts it before any live test, or the run exits 3

### Requirement: The live-guard uses the agent's token and states its limit

In the Calmer repository the live-guard SHALL use the agent's fine-grained token that lists this repository and the sandbox and has no Administration permission, after the two token reads of `bootstrap:check` pass. A program that calls an absolute `gh`, `curl` or `git push` skips the shim, so Calmer's live tests MUST never do so.

**Decisions**: D472

#### Scenario: A classic token is refused

- **GIVEN** a token read that finds a classic token
- **WHEN** `bootstrap:check` runs
- **THEN** it fails and the live run does not start

### Requirement: Security reviews are recorded gates and not tests

Gate 1 (the plan, before wave 0) and Gate 2 (the full repository, before the tag) SHALL be recorded gates and MUST NOT be implemented as tests.

**Decisions**: D213

#### Scenario: A review leaves a record

- **GIVEN** a completed security review
- **WHEN** the gate is closed
- **THEN** the result is a recorded gate and no test depends on it
