## Purpose

The definition of done for v2.0.0 lists every item that gates the tag, with no slip order, and records the work that is deferred or never taken.

## ADDED Requirements

### Requirement: Every definition-of-done item gates v2.0.0

Every item of the definition of done SHALL gate v2.0.0. No slice, eval or client is deferred to a 2.0.x release to make the tag.

**Decisions**: D199

#### Scenario: An item is open
- **GIVEN** one open definition-of-done item
- **WHEN** the tag is considered
- **THEN** the tag does not start

### Requirement: The release record holds all five sections and was verified at the tag

`evidence/release.json` SHALL hold all five sections (`check`, `matrix`, `e2e-live`, `e2e-clients`, `evals`) for the fingerprint of the release tree, each complete with no skipped test, and `.github/workflows/release.yml` and `.github/workflows/publish.yml` SHALL have verified it read-only at the tag. The matrix ran macOS natively and Linux (arm64 at Node 22.22.3, 24 and 26) in digest-pinned non-root containers; apart from those two workflows no GitHub Actions run was needed.

**Decisions**: D199, D279, D604

#### Scenario: A section is incomplete
- **GIVEN** a section with a skipped test
- **WHEN** the verify runs
- **THEN** the release is refused

### Requirement: The footprint tests pass for every command

The footprint test SHALL be green for every command, including the `.git` allowlist. `branches-only` SHALL make 0 GitHub calls, a default-config run SHALL push and post nothing containing "calmer", and `refs/calmer/**` SHALL never be pushed.

**Decisions**: D118

#### Scenario: A command writes outside the table
- **GIVEN** a command that writes a path outside the allowlist
- **WHEN** the footprint test runs
- **THEN** it fails

### Requirement: The mutation runner kills every injected guard defect

The mutation runner SHALL kill every injected guard defect.

**Decisions**: D199

#### Scenario: A mutant survives
- **GIVEN** one injected guard defect that the suite does not catch
- **WHEN** `npm run mutate` runs
- **THEN** it fails naming the mutant

### Requirement: The lock matrix and the three-client deny proof are green

The lock matrix (a plan reading of "full", its size printed by the tests) SHALL be green through the real launcher, the real pattern data and recorded per-client payloads, and the three-client deny proof SHALL be recorded, Codex included: a hook fires on Codex with its plugin hooks trusted in `/hooks` and the canary is green. Until then the release waits and the README labels Codex locks best-effort; a client that honours neither deny form reads not enforced and `doctor` is red for it.

**Decisions**: D201, D218, D245, D327

#### Scenario: Codex hooks are not trusted or fire no hook
- **GIVEN** a Codex whose plugin hooks are not trusted in `/hooks`, or whose canary is not green (wave-0 fixture tests/fixtures/live/clients/codex-hooks.json)
- **WHEN** the release is judged
- **THEN** the release waits and `doctor` is red for Codex

#### Scenario: Codex hooks are trusted and fire
- **GIVEN** a Codex whose plugin hooks the owner trusted in `/hooks`, a hook that fires and a green canary
- **WHEN** the release is judged
- **THEN** the Codex part of the deny proof counts as recorded

### Requirement: validate release is green on its full check list

`validate release` SHALL be green: every schema validated against its fixtures and against the real output of its command and not only that a file exists, docs guard, prose-claims gate, hook and extension paths, versions, three surfaces per command (except `drift`), SessionStart at most 8,000 characters, `plugins/calmer/integrity.json` recomputed with no difference, and the exit table of wave 0 regenerated with no difference.

**Decisions**: D078, D342

#### Scenario: A command has two surfaces only
- **GIVEN** a command with no third surface
- **WHEN** `validate release` runs
- **THEN** it fails naming the command

### Requirement: File size, comment, import and copy rules hold

Every file SHALL be at most 300 lines apart from the printed exempt list, there SHALL be no comments, the import rule SHALL hold, and the copy-lint, jargon-ban and posted-text lint tests SHALL be green.

**Decisions**: D089, D135, D205, D227

#### Scenario: A file is over the cap
- **GIVEN** a 301-line file that is not on the exempt list
- **WHEN** the repo rules run
- **THEN** they fail naming the file

### Requirement: The documents are complete

`COMPATIBILITY.md`, the developer docs, the README and its per-client pages with the "What Calmer writes" table, and the sandbox repository documentation SHALL be complete.

**Decisions**: D054, D118

#### Scenario: A page is missing
- **GIVEN** a README without the "What Calmer writes" table
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: G1 to G5 records exist for every client that could run

G1 to G5 records SHALL exist for every client that could run; skipped clients SHALL be listed with the blocker and a skipped client is never green. At release all three clients are green.

**Decisions**: D182, D200

#### Scenario: A client was skipped
- **GIVEN** a client with no G1 to G5 record
- **WHEN** the definition of done is checked
- **THEN** it is listed with the blocker and not counted as green

### Requirement: The OpenSpec guards are green at the tag

`npm run openspec:check` SHALL be green at the tag, with `skills-exclusion` in the release run (every guard of the guard table, the `index` guard only if wave-0 item 16 brings it back), `bootstrap:check` SHALL be green (the packed copy is the last merged `feat/v2` commit), every slice's change SHALL be archived with a receipt with no change left active, and every change since the conversion SHALL have gone through an OpenSpec change.

**Decisions**: D254, D261, D267, D268

#### Scenario: A change is active at the tag
- **GIVEN** an unarchived change at the tag
- **WHEN** the guards run
- **THEN** they fail

### Requirement: Slice CT is merged and its proofs are recorded

Slice CT SHALL be merged: its 14 offline scenarios and 6 mutants are green in `npm test` and `npm run e2e`; the zero-footprint, leak, identity, private-strings and read-back-idempotence tests pass; the six copy texts equal the approved fixture; `SECURITY.md` names private vulnerability reporting and the owner has enabled it; and the live proof is recorded, or recorded as not run with the reason. A skipped live proof is never green.

**Decisions**: D291, D296, D298

#### Scenario: The live proof was not run
- **GIVEN** a contribute live proof that was skipped
- **WHEN** the definition of done is checked
- **THEN** it is recorded as not run with the reason and not shown as green

### Requirement: Secret masking is measured against its thresholds

Secret masking SHALL be merged and measured: BLOCK finds at least 85% and MASK at least 96% of the generated seeds, every rule's own examples hit, and BLOCK makes at most 3 false matches per MB of the repository's files. The sink test, the canary test and the secret table pass in `npm test`, and every mutant of appendix §D5 fails the suite in `npm run mutate`.

**Decisions**: D300, D410

#### Scenario: BLOCK falls under its threshold
- **GIVEN** a BLOCK recall of 80% on the seeds
- **WHEN** the measurement runs
- **THEN** it fails

### Requirement: Secret masking reaches the model request on each client

No seeded token SHALL reach the fake-model request on Claude Code and OMP, in a tool result and, where the client's failed-call event can replace the text, in the output of a failed call. A client where it cannot SHALL have a stated limit in the README and `doctor`, and the release does not wait for it.

**Decisions**: D309, D347

#### Scenario: A token reaches the request
- **GIVEN** a seeded token in a Claude Code tool result
- **WHEN** the fake-model request is read
- **THEN** the suite fails

### Requirement: The pattern data is fresh and Codex is stated best effort

`secrets.pattern-data` SHALL pass, the data SHALL be at most 60 days old at the tag with its notices and manifest in the package, and Codex's result of wave-0 item 15 SHALL be stated in the README as best effort and never as green: Codex masks no result.

**Decisions**: D306, D335

#### Scenario: The data is stale at the tag
- **GIVEN** pattern data 61 days old
- **WHEN** the release checks run
- **THEN** they fail

### Requirement: The hook timings are measured on an idle machine

The result and PreToolUse hooks SHALL be measured with a real process start against the timing table on each of the three clients, on an idle machine with no other build, test run or agent session, with the load average recorded beside the figures. A figure taken on a loaded machine SHALL NOT count and the budgets SHALL NOT be widened; the owner runs this measurement.

**Decisions**: D335, D306

#### Scenario: A figure taken under load
- **GIVEN** a timing figure recorded with a load average that shows other work running (wave-0 fixture test-w0-c: Codex missed once under load 26.9)
- **WHEN** the release checks read the record
- **THEN** the figure does not count and the measurement is repeated on an idle machine

### Requirement: The README names the barriers

The README's stated limits SHALL open with what the locks are and name the agent token and the rulesets as the barrier (case C208). They SHALL state what the rulesets hold against an agent that gets past the hooks (a pull request on `main`, no force-push, no deletion, no moved tag, checks on this machine) and that a pull request rule does not stop an agent whose token may merge.

**Decisions**: D463

#### Scenario: A limit is missing
- **GIVEN** a README that does not name the rulesets as the barrier
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names where the guarantees end

The README SHALL state where the no-admin-login guarantee ends: the default `gh` folder, the keychain and the environment are checked; another settings folder, `~/.netrc`, `~/.git-credentials` and a project `.env` are not. It SHALL state that the owner-merge list is protected only by `npm run merge` and the hook on this machine and not on the server.

**Decisions**: D284, D730

#### Scenario: A limit is missing
- **GIVEN** a README with no word on `~/.netrc`
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names how a program hides a command

The README's stated limits SHALL name the other ways that a program runs a command that the text of a call does not show, the commands that switch Calmer's checks off, `calmer init` on a machine not yet set up run by a detached program, and the switch file in the folder that the sentinel names.

**Decisions**: D499

#### Scenario: A limit is missing
- **GIVEN** a README that omits the switch file
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names the paths and texts that the hook does not see

The limits SHALL name a path that an interpreter one-liner or a script builds from pieces, a program named like a reader earlier on PATH, a test file or package script that writes a protected path, and a text that comes from a file, whose question shows the command and not the text.

**Decisions**: D499

#### Scenario: A limit is missing
- **GIVEN** a README that omits the program named like a reader
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names opaque git values and startup files

The limits SHALL name the commands that git runs because of a leading word or an option (`GIT_EDITOR=…`, `git rebase -x`, a value such as `core.sshCommand`), which are opaque values; a file that a startup file sources; and a path that reaches a program other than as a word of the call (computed inside a program, read from a file or an archive member, or received on standard input).

**Decisions**: D499

#### Scenario: A limit is missing
- **GIVEN** a README that omits `git rebase -x`
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names the limits of review bots, parallel hooks and Codex output

The README's stated limits SHALL name the parallel result hook, the race with a background job or a second session, a review bot that acts on comments or reviews only the new commits, free text outside a review round and the unmasked Codex output (shell, patch and MCP).

**Decisions**: D347, D463

#### Scenario: A limit is missing
- **GIVEN** a README that omits the unmasked Codex output
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: doctor shows the lines of the hardening copy items

`doctor` SHALL show the lines of copy items (45), (50), (51), (55), (58) and (60), and the line of copy item (63) SHALL be shown where a token result allows a ruleset delete or a deployment approval or where the second token read finds a login.

**Decisions**: D463, D730

#### Scenario: The second token read finds a login
- **GIVEN** a login in the default `gh` folder
- **WHEN** `calmer doctor` runs
- **THEN** it shows the line of copy item (63)

### Requirement: v2.0.0 never ships the first group of excluded items

Calmer SHALL NOT include a full MCP server, merge, apply or push over MCP, a TUI, dashboard or launcher, notification channels and automatic nudges of people in core, persona agents or shipped helper agents, Calmer's own database as truth, two-way tracker sync or silent model memory.

**Decisions**: D083, D098

#### Scenario: A never item appears
- **GIVEN** a shipped helper agent in the plugin
- **WHEN** the release is reviewed
- **THEN** it is refused

### Requirement: v2.0.0 never ships the second group of excluded items

Calmer SHALL NOT include automatic WIP commits, transcript conversion, an own merge queue, an intent bus or agent mail, a stateful port allocator, creating or managing spec folders, stacks by default, hosted or commercial layers or quota tracking.

**Decisions**: D083

#### Scenario: A never item appears
- **GIVEN** a stack created by default
- **WHEN** the release is reviewed
- **THEN** it is refused

### Requirement: The hardening cases are merged and measured

Every case of the matrix parts D and E of §6 SHALL run green through the real launcher with recorded per-client payloads and the real pattern data, the mutants M19 to M74 of appendix §D5 each fail the suite in `npm run mutate`, the probes of wave-0 item 17 are recorded with the facts they settle written into the README, and the five results of the agent's token and the container peaks (wave-0 items 11 and 18) are recorded.

**Decisions**: D245, D463, D730

#### Scenario: A mutant of M19 to M74 survives
- **GIVEN** one surviving hardening mutant
- **WHEN** `npm run mutate` runs
- **THEN** it fails

### Requirement: Declined items stay declined

Calmer SHALL NOT generate `CODEOWNERS` and SHALL NOT run a scheduled dataset-refresh pull request: the refresh stays manual at each tag. A `doctor --online` network comparison of integrity.json with the published digest is not taken either.

**Decisions**: D434

#### Scenario: A refresh is scheduled
- **GIVEN** a workflow that opens a dataset-refresh PR on a schedule
- **WHEN** the repo is reviewed
- **THEN** it is refused and the refresh stays a manual step at each tag

### Requirement: v2.1, v2.2 and later work stays out of v2.0.0

The work that §17 lists under v2.1, v2.2 and Later SHALL NOT be part of v2.0.0. In v2.0.0 stacks are read-only plus `stack status`. The metrics-store decisions have the ledger status deferred and flip to active when v2.1 starts.

**Decisions**: D083, D199

#### Scenario: A v2.1 item is built early
- **GIVEN** a metrics store in the v2.0.0 tree
- **WHEN** the release is reviewed
- **THEN** it is refused as out of scope
