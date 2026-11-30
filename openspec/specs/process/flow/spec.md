# process/flow Specification

## Purpose
How work moves through this repository: every change goes through an OpenSpec change, branches stay inside their change's paths, validation is local, and merges and archives run only through the guarded scripts.

## Requirements

### Requirement: Every change goes through an OpenSpec change

Every edit to this repository SHALL belong to one OpenSpec change in `openspec/changes/<id>/`, and `AGENTS.md` SHALL state this rule together with the archive, regeneration, ledger, merge and local-gate rules of this capability.

**Decisions**: D259, D261

#### Scenario: The rules are where agents read them
- **GIVEN** the repository after the conversion
- **WHEN** an agent reads `AGENTS.md`
- **THEN** it finds the rule that every change goes through an OpenSpec change, that archive runs only through `npm run openspec -- archive <id>` and that `/opsx:sync` is not used

### Requirement: The guards run from one dispatcher

`npm run openspec:check` SHALL run the guards that `tests/tools/openspec/cli.mjs` lists: `delta-lint`, `disjoint`, `fingerprint`, `ledger`, `pin`, `receipts`, `refs` and `validate`. It SHALL fail when a guard reports a finding, when a listed guard has no file in `tests/tools/openspec/guards/` or when a file there is not listed, except `prefix` (it needs a base) and `skills-exclusion` (it needs the network). It SHALL write `{total, failed, skipped}` to the path in `GATE_REPORT` when that is set.

**Decisions**: D261, D268

#### Scenario: A failing guard fails the check
- **GIVEN** a guards folder where one guard returns a finding
- **WHEN** `npm run openspec:check` runs
- **THEN** it exits 1, prints the guard name with the finding and reports one failed test of the total

#### Scenario: An empty guards folder fails
- **GIVEN** a guards folder with no guard file
- **WHEN** the check runs
- **THEN** it exits 1 and never reports a pass

#### Scenario: A listed guard with no file fails
- **GIVEN** a guards folder that lacks the file of one listed guard
- **WHEN** `npm run openspec:check` runs
- **THEN** it exits 1, names the missing file, still runs the other guards and counts the missing one as failed

#### Scenario: A guard file that is not listed fails
- **GIVEN** a guards folder with a file that the list does not name and that is neither `prefix` nor `skills-exclusion`
- **WHEN** `npm run openspec:check` runs
- **THEN** it exits 1, names the file and does not run it

#### Scenario: The list is the real guards folder
- **GIVEN** the committed guards folder
- **WHEN** the unit tests run
- **THEN** a test fails unless the list equals the file names there, without `prefix` and `skills-exclusion`

#### Scenario: A symlinked path runs the same check
- **GIVEN** `tests/tools/openspec/cli.mjs` is started through a symlink
- **WHEN** `npm run openspec:check` runs
- **THEN** it runs the guards as it does from its real path and never exits 0 without having run them

### Requirement: Nothing runs on GitHub for a push or a pull request

The repository SHALL hold no workflow that runs on `push` or `pull_request`; the CI workflow ci.yml SHALL be deleted, and only the tag-triggered `.github/workflows/release.yml` and the dispatch-only publish.yml SHALL exist. No reviewer SHALL be requested on GitHub for this repository's own pull requests.

**Decisions**: D430

#### Scenario: The CI workflow is gone
- **GIVEN** the tree after the conversion pull request
- **WHEN** `.github/workflows/` is listed
- **THEN** it holds no ci.yml and no workflow with a `push` or `pull_request` trigger

### Requirement: The agent merges only through the merge script

The agent SHALL merge a pull request of this repository only with `npm run merge -- <pr>`, one pull request per call, and never with a raw `gh pr merge`. A pull request that touches the owner-merge list of `openspec/ownership/_lists.json` SHALL be merged by the owner.

**Decisions**: D320, D611, D636

#### Scenario: The rule is stated
- **GIVEN** `AGENTS.md` after the conversion
- **WHEN** an agent looks up how to merge
- **THEN** it finds `npm run merge -- <pr>` as the only merge path and the owner as the merger of owner-merge-list pull requests

### Requirement: The work runs in waves after the frozen plan

After the conversion pull request the plan SHALL be frozen, and every edit SHALL go through an OpenSpec change. Wave 0 SHALL start only after the owner merges the conversion and Docker is installed, and it SHALL settle the P3-L-watch item before wave 1. OpenSpec SHALL serve only the development of Calmer in v2.0.0.

**Decisions**: D258, D263, D337, D402, D469, D574

#### Scenario: Wave 0 waits for the merged conversion

- **GIVEN** the conversion pull request is open
- **WHEN** Main plans the next step
- **THEN** no wave-0 change starts until the owner merges it

### Requirement: The conversion data leaves the tree

The conversion data, the plan-units and coverage folders of openspec, SHALL leave the tree in the last commit of the conversion pull request and live on in the tag `openspec-conversion`; so do the coverage script, its test and its data reader.

**Decisions**: D322, D338

#### Scenario: The conversion data is not on the branch

- **GIVEN** the conversion pull request is merged
- **WHEN** the tree of `feat/v2` is listed
- **THEN** it holds neither the plan-units folder nor the coverage folder of openspec nor the coverage script, and the tag `openspec-conversion` holds all three

### Requirement: A change is judged by the four priorities

A proposal SHALL be judged by security, simplicity, long-term support and architecture, in that order when they conflict. A change that adds a mechanism SHALL name in design.md a simpler option, such as a stated limit with the server-side barrier, or say why none is enough. Command-text rules SHALL stay a guard rail and SHALL not gain spelling rules to look complete.

**Decisions**: D272, D423, D424, D565, D566

#### Scenario: A new mechanism names its simpler option

- **GIVEN** a change whose design.md adds a mechanism
- **WHEN** a reviewer reads it
- **THEN** it names the stated limit it considered, or says why the limit is not enough

### Requirement: The barrier against the agent is on the server

The agent SHALL use a fine-grained token limited to this repository and its sandbox, with no Administration, Environments, Deployments, Workflows, Secrets or Variables permission. The README SHALL state that the owner-merge list is protected only by `npm run merge` and the pre-push hook on this machine, and that the credential guarantee reaches the default `gh` folder, the keychain and the environment, and no further.

**Decisions**: D468, D481, D488

#### Scenario: The limit is stated where users read it

- **GIVEN** the README after the release
- **WHEN** a reader looks for the limits of the agent token
- **THEN** it finds the owner-merge sentence and the reach of the credential guarantee
