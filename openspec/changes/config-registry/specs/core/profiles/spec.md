## Purpose

A profile is the data that says which levels of work exist and what Calmer reads and writes. The built-in default `branches-only` uses no tracker at all, other profiles are selectable, and custom profiles live in the user's layers. This capability fixes the profiles, the hierarchy rules and the switching rules.

## ADDED Requirements

### Requirement: The default profile is branches-only

The built-in default profile `branches-only`, shown as "Branches and worktrees only", SHALL run worktrees, leases, handoff, safe cleanup, hard locks, naming, the size check on the working diff, `status`, `doctor` and `drift` (git and clients only). It SHALL read and write no issues and no pull requests.

**Decisions**: D169, D193

#### Scenario: No GitHub call on the default profile

- **GIVEN** the `branches-only` profile and the fake `gh`
- **WHEN** a full session of `work`, `status`, `doctor` and `cleanup` runs
- **THEN** the fake `gh` records 0 invocations

### Requirement: Other profiles stay selectable

The profiles `flow`, `scrum`, `initiative-roadmap`, `oss-tracking`, `solo` and `pr-only` SHALL stay selectable. Profile data SHALL be `assets/profiles/<id>.json`: levels, parent-to-child rules, types, sizes, iteration and milestone policy, and default flags. A machine's global layer SHALL pick its own profile.

**Decisions**: D009, D043, D170

#### Scenario: Two machines, two profiles

- **GIVEN** a global layer with `flow` on one machine and one with no tracker on another
- **WHEN** each resolves `profile`
- **THEN** each gets its own value

### Requirement: The profile levels follow the profile data

`flow` SHALL make Epic optional and use Feature or Bug above Task, accepting two or three levels. `scrum` SHALL use Epic, Story and Task with a Projects v2 iteration and an optional release milestone. `oss-tracking` SHALL be checklist-primary with optional sub-issues.

**Decisions**: D043

#### Scenario: A flow tree of two levels

- **GIVEN** the `flow` profile and a Feature with Tasks and no Epic
- **WHEN** the tree is validated
- **THEN** it passes

### Requirement: The Status rules of a profile are profile data

A profile SHALL carry the Status rules of `attention/spec.md` as two optional fields that default to false: `statusFromVerdict`, which makes the issue Status follow the verdict, and `keepMergedInReview`, which keeps a merged row In review until a person finishes the review. `flow`, `solo` and `scrum` SHALL set `statusFromVerdict`, and `scrum` SHALL also set `keepMergedInReview`.

**Decisions**: D843, D225

#### Scenario: Only the named profiles write a Status

- **GIVEN** the seven built-in profiles
- **WHEN** their data is read
- **THEN** `flow`, `solo` and `scrum` carry `statusFromVerdict`, only `scrum` carries `keepMergedInReview`, and a custom profile with `keepMergedInReview` and no `statusFromVerdict` is refused

#### Scenario: A custom profile breaks the Status rules

- **GIVEN** a custom profile that sets `keepMergedInReview` without `statusFromVerdict`, or `statusFromVerdict` without the change host and the work items in `uses`
- **WHEN** the profiles are loaded
- **THEN** it is refused under the same schema check as the built-in profiles

#### Scenario: No kanban profile exists

- **GIVEN** the built-in profiles of v2.0.0
- **WHEN** a Kanban-style Status rule is needed
- **THEN** it is the `statusFromVerdict` of `flow` and `solo`, and no profile named `kanban` exists

### Requirement: pr-only keeps tasks in an external tracker

On `pr-only` the tracker SHALL be `other`: tasks live in an external tracker and GitHub carries the pull requests. Tracker keys SHALL be accepted in `work`.

**Decisions**: D167, D173

#### Scenario: A Jira key on pr-only

- **GIVEN** the `pr-only` profile
- **WHEN** `calmer work PROJ2-9` runs
- **THEN** the key is stored and no issue is read

### Requirement: A GitHub tracker on branches-only is a hint

On `branches-only`, naming `github` as the tracker SHALL be only a hint to the agent: a `#42` key can reach `calmer work`, the branch name and the pull request, but Calmer reads no issue. Another layout lets Calmer manage tasks.

**Decisions**: D209

#### Scenario: A hint does not read issues

- **GIVEN** `branches-only` and `tracker.kind` `github`
- **WHEN** `calmer work #42` runs
- **THEN** the key reaches the lease and the branch name and the fake `gh` records 0 invocations

### Requirement: Hierarchy rules cap the size of a tree

Children SHALL target 10, warn at 25 and fail at 90, counting closed ones. An epic SHALL take at most 6 weeks, a feature 2 weeks, and a task 1 week and one pull request. At 90 children validation SHALL fail and tell the author to link a successor epic with Relates-to; it SHALL NOT write the link. The depth cap SHALL be 4 with an Initiative level and 3 without it, read from `sizes.depthCap` and `sizes.depthCapWithoutInitiative`.

**Decisions**: D010, D768

#### Scenario: The 91st child

- **GIVEN** an epic with 90 children, closed ones counted
- **WHEN** a 91st child is added
- **THEN** validation fails and tells the author to link a successor epic with Relates-to

### Requirement: An org without an Epic type gets the label fallback

An organization without a native Epic type SHALL get the `type:epic` label fallback. Milestones SHALL default to never, with the options for planned releases and whenever needed, and agents SHALL create a milestone only as that option allows.

**Decisions**: D044, D048, D162, D165

#### Scenario: No Epic type

- **GIVEN** an organization with no native Epic type and the default answer
- **WHEN** an epic is created
- **THEN** it carries the label `type:epic`

### Requirement: Switching profile validates only new or touched issues

Switching profile SHALL validate only new or touched issues and SHALL list legacy trees. Moving data SHALL need an explicit command.

**Decisions**: D047

#### Scenario: A profile switch leaves old trees alone

- **GIVEN** a repository with old trees on `flow` that switches to `scrum`
- **WHEN** the next validation runs
- **THEN** only touched issues are validated and the old trees are listed

### Requirement: Iterations grow only by an explicit command

Iterations SHALL grow only through `iterations extend --count N`, with a preview and the owner's confirmation.

**Decisions**: D045

#### Scenario: An extension needs a preview

- **GIVEN** a request to extend iterations by 4
- **WHEN** the command runs
- **THEN** it prints a preview and changes nothing until the owner confirms it

### Requirement: Custom profiles live in the user's layers

Custom profiles SHALL live in `profiles/*.json` at the global or organization layer under the same schema validation. Built-in profile ids SHALL be reserved: a custom profile that reuses one SHALL be rejected with a message naming the id, so live inheritance cannot change a built-in silently. `doctor` SHALL list the repositories that use each custom profile, and SHALL name a layer it cannot read.

**Decisions**: D049, D128, D844

#### Scenario: A custom profile reuses a built-in id

- **GIVEN** a custom profile file with the id `flow`
- **WHEN** the profiles are loaded
- **THEN** it is rejected with a message naming `flow`

#### Scenario: A custom profile is chosen in the global layer

- **GIVEN** a global `profile` of a custom profile and two activated repositories with no `profile` of their own
- **WHEN** `doctor` lists the repositories that use each custom profile
- **THEN** both repositories are listed for that profile, because a repository uses the profile that its own layer, its organization layer or the global layer chooses, in that order, and only an activated repository counts

#### Scenario: A repository layer cannot be read

- **GIVEN** a custom profile and a repository layer that is not valid JSON
- **WHEN** `doctor` lists the repositories that use each custom profile
- **THEN** a warning names that layer and says it could not be read
