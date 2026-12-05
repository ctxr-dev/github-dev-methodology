## Purpose

The harness scan lets Calmer respect the rules a user already has: at init and in doctor it reads the user's own agent files read-only, finds topics that overlap with Calmer's, and asks who decides, so that Calmer never overrides a rule silently.

## ADDED Requirements

### Requirement: The harness scan reads an allowlist of paths, read-only

The harness scan SHALL read, read-only and only from a path allowlist, `~/.agents/{rules,skills,agents,commands}`, `~/.claude/{CLAUDE.md,rules,skills,commands}`, `~/.omp/agent/{rules,skills,managed-skills,commands}`, `~/.codex/AGENTS.md`, the SKILL.md files the caller names in `skillFiles`, and the repository's AGENTS.md, CLAUDE.md, CONTRIBUTING.md, pull request template, `.agents`, `.claude`, `.omp` and commit-lint files; it SHALL never recurse through a client home and never read credentials.

**Decisions**: D171

#### Scenario: A credential file beside a rule file

- **GIVEN** a client home that holds a rules file and a credentials file
- **WHEN** the scan runs
- **THEN** the rules file is read and the credentials file is not opened

#### Scenario: A client home is not walked

- **GIVEN** a folder in a client home that is not on the allowlist
- **WHEN** the scan runs
- **THEN** it is not read

### Requirement: Plugin skill files are scanned only when the caller names them

The scan SHALL read the SKILL.md of an installed plugin only when its path is in `skillFiles`; no module of Calmer SHALL read a client's plugin registry or plugin cache to find such files, so a normal init or doctor run scans none, and a result of "found none" does not prove that no installed plugin carries a rule.

**Decisions**: D812

#### Scenario: A named plugin skill file

- **GIVEN** the path of a plugin SKILL.md that holds a branch rule is in `skillFiles`
- **WHEN** the scan runs
- **THEN** the file is read and the branch rule is found

#### Scenario: No file is named

- **GIVEN** `skillFiles` is empty
- **WHEN** the scan runs
- **THEN** no plugin file is read

### Requirement: The Calmer answer of a naming topic is explicit

The data file SHALL give the Calmer answer of each naming topic as the built-in template of its kind, the value `answerFor(kind, "calmer")` returns, and never as a bare `template` mode, so that an organization's custom template cannot beat the project's own answer in the layer merge.

**Decisions**: D810

#### Scenario: An organization template and a project answer

- **GIVEN** the organization layer stores a custom branch template
- **WHEN** the user answers "Calmer's pattern" for branch names at the project place
- **THEN** the effective answer for `naming.branch` is Calmer's pattern

### Requirement: Overlap topics come from one data file and five of them yield

The scan SHALL look for the topics branch names, pull request titles and descriptions, commit format, pull request splitting, review, worktrees and merging, using the twelve line patterns of `plugins/calmer/skills/calmer/assets/data/overlap-topics.json`; five topics SHALL yield a registry value when the user's rule decides, and the data file SHALL name the category and the yield of each topic.

**Decisions**: D171, D210

#### Scenario: The five yielding topics

- **GIVEN** the overlap data
- **WHEN** the yields are read
- **THEN** branch names, titles and descriptions give `naming.branch`, `naming.title` and `naming.body` with `mode` set to `own`, pull request splitting gives `splitting.guide` (off), and review gives Q4.1 "automatic checks only"

#### Scenario: A branch-naming rule is found

- **GIVEN** a user rule file that sets a branch name format
- **WHEN** the user answers "your rule" in the Pull requests category
- **THEN** `naming.branch` has `mode` set to `own` at that layer

#### Scenario: Review yields only the requests

- **GIVEN** the user's rule decides review
- **WHEN** the answer is written
- **THEN** Calmer's review requests are off while the AI review handling and the waiting warning keep their own questions

### Requirement: Commit format, worktrees and merging are shown and never asked

Overlaps for commit format, worktrees and merging have no yield value: init SHALL NOT ask about them, Calmer's worktrees, leases and locks SHALL stay as they are, and `doctor` SHALL print the quoted rule read-only.

**Decisions**: D210

#### Scenario: A worktree rule is found

- **GIVEN** a user rule that names worktrees
- **WHEN** init and `doctor` run
- **THEN** init asks nothing about it and `doctor` prints the quoted line

### Requirement: The overlap question is asked only inside a selected category

The question "Your rule already covers this: <path:line, one quoted line>. Who decides: your rule (Calmer stays quiet) / Calmer?" SHALL be asked only inside a category the user selected and only for that category's topics; "your rule" SHALL write the row's yield value in the layer and "Calmer" SHALL write the row's own value, with no `decider` key family and no silent override; the default is the user's rule.

**Decisions**: D171, D202

#### Scenario: Calmer decides

- **GIVEN** an overlap in a selected category
- **WHEN** the user answers "Calmer"
- **THEN** the row's own value is written at this layer

#### Scenario: An overlap in a category that was not selected

- **GIVEN** an overlap in a category the user did not select
- **WHEN** init runs
- **THEN** it asks nothing and `doctor` prints one line for it

### Requirement: The scan names its exclusions and never claims to have found everything

The scan SHALL name every exclusion; when it finds nothing, `doctor` SHALL print "found none in N files; this does not prove you have no rules" and `doctor --all` SHALL print the full table.

**Decisions**: D171, D202

#### Scenario: Nothing found

- **GIVEN** a scan that finds no overlap in 12 files
- **WHEN** `doctor` runs
- **THEN** it prints "found none in 12 files; this does not prove you have no rules"

### Requirement: Doctor says when the repo is not set up here

`doctor` SHALL print the line `not set up here: run calmer init` at level `warn` when the working directory is inside a repository whose repo layer is not `active`. A working directory with no repository, and an active repository, SHALL get no such line.

**Decisions**: D755

#### Scenario: A repository that init never ran in

- **GIVEN** a repository whose repo layer is not `active`
- **WHEN** `doctor` runs there
- **THEN** it prints "not set up here: run calmer init" as a warning

#### Scenario: An active repository or no repository

- **GIVEN** an active repository, or a working directory with no repository
- **WHEN** `doctor` runs
- **THEN** it prints no line about setup
