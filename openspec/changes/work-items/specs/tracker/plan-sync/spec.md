## Purpose

Plan sync turns an approved plan manifest into GitHub issues with their hierarchy, dependencies, fields and iterations, in a way that a second run never creates a duplicate and that a mismatch is never hidden.

## ADDED Requirements

### Requirement: Plan sync: it runs only on the GitHub tracker and can be previewed

`calmer plan sync <manifest> [--dry-run]` SHALL run only when the tracker is `github`, and `--dry-run` SHALL write nothing.

**Decisions**: D169

#### Scenario: A dry run writes nothing

- **GIVEN** a manifest and tracker `github`
- **WHEN** `calmer plan sync <manifest> --dry-run` runs
- **THEN** no issue is created and the planned actions are printed

### Requirement: Plan sync: the plan flow asks at most five questions first

The `plan` flow SHALL first run a short grill of at most 5 questions, and the answers SHALL become decision lines under the epic's `## Decision log`.

**Decisions**: D095

#### Scenario: A sixth question is not asked

- **GIVEN** a plan that raises six open points
- **WHEN** the grill runs
- **THEN** at most five questions are asked

### Requirement: Plan sync: the ledger is primary and plan keys stay stable

The ledger in the `plan-ledger` folder of the repository layer, `repos/<host>/<owner>/<repo>/plan-ledger/<plan>.json`, SHALL be the primary record of what was created, and plan keys SHALL stay stable and never be renumbered.

**Decisions**: D061, D992

#### Scenario: A second run creates nothing

- **GIVEN** a manifest that was synced once
- **WHEN** it is synced again
- **THEN** no issue is created and the ledger is unchanged

### Requirement: Plan sync: the body marker carries no Calmer name

Each created issue SHALL carry the marker `<!-- plan=<plan_id>:<key> -->`, which SHALL NOT contain the name of Calmer, because a remote shows issue bodies.

**Decisions**: D061

#### Scenario: The marker has the plan id and key only

- **GIVEN** an issue created for key `T3` of plan `p1`
- **WHEN** its body is read
- **THEN** it holds `plan=p1:T3` and no product name

### Requirement: Plan sync: issue types and fields are checked first by owner type

Before it creates anything, plan sync SHALL check the available issue types and fields for the owner type (organization or user), and where the type Epic is missing it SHALL fall back to the `type:epic` label.

**Decisions**: D044

#### Scenario: An owner without the Epic type

- **GIVEN** an owner whose organization has no Epic issue type
- **WHEN** plan sync runs its preflight
- **THEN** epics are created with the `type:epic` label

### Requirement: Plan sync: issues are created by GraphQL createIssue

Plan sync SHALL create each issue with the GraphQL `createIssue` mutation, with its type, parent, labels, fields and project. When the manifest names a project with `project_url`, plan sync SHALL read that project before any write and SHALL refuse the whole run when the project cannot be read, when a name in `project_fields` is not a field of the project, or when a value is not an option, an iteration title, a number or a date that the field accepts.

**Decisions**: D081

#### Scenario: One call carries the metadata

- **GIVEN** a manifest item with a parent, a label and a project
- **WHEN** it is created
- **THEN** one `createIssue` call carries the type, parent, labels, fields and project

#### Scenario: A project the run cannot use refuses it

- **GIVEN** a manifest whose `project_fields` names an iteration that the project does not have
- **WHEN** plan sync runs its preflight
- **THEN** it exits 1, names the item and the iterations that exist, and creates no issue

### Requirement: Plan sync: blockers and iterations follow the create

After the creates, plan sync SHALL add blockers with `addBlockedBy`. When the manifest names a project, plan sync SHALL add each issue that is not yet an item of that project with `addProjectV2ItemById`, and SHALL write each project field of an item, an iteration by its title, through `updateProjectV2ItemFieldValue`, only where the item does not already hold the value. Adding an item is paced like a creation.

**Decisions**: D081

#### Scenario: A blocker edge is added

- **GIVEN** two created issues where one blocks the other
- **WHEN** the edges are written
- **THEN** `addBlockedBy` links them

#### Scenario: An iteration is set after the create

- **GIVEN** a manifest with a project whose item names the iteration "Sprint 2"
- **WHEN** the plan is synced
- **THEN** the created issue is an item of the project and its Iteration field holds "Sprint 2"

#### Scenario: An issue from an earlier run joins the project

- **GIVEN** an issue that an earlier run created before the manifest named a project
- **WHEN** the plan is synced again
- **THEN** the issue is added with `addProjectV2ItemById` and its project fields are set

#### Scenario: A second run writes nothing to the project

- **GIVEN** a plan whose items already hold every project field value
- **WHEN** the plan is synced again
- **THEN** no project write is sent

### Requirement: Plan sync: every write is read back and a mismatch exits 1

Plan sync SHALL read back what it wrote, project fields included, and SHALL exit 1 on a mismatch.

**Decisions**: D081

#### Scenario: A dropped field fails the run

- **GIVEN** a field write that GitHub accepted but did not store
- **WHEN** the read-back runs
- **THEN** plan sync exits 1 and names the field

#### Scenario: A dropped project field fails the run

- **GIVEN** a project field write that GitHub accepted but did not store
- **WHEN** the read-back runs
- **THEN** plan sync exits 1 and names the item and the project field

### Requirement: Plan sync: an unknown-outcome create is resolved by one listing

When a create ends with an unknown outcome, plan sync SHALL resolve it by one paginated listing of the issues that the user's login created since the run started, read from the REST issue listing and not from the search index, matched client-side; a marker from another author SHALL be ignored.

**Decisions**: D061, D935

#### Scenario: A foreign marker is not adopted

- **GIVEN** an issue by another author that holds the marker of the pending key
- **WHEN** the listing is matched
- **THEN** that issue is ignored and the create is treated as not done

#### Scenario: A search index that lags does not hide the stored issue

- **GIVEN** a create that GitHub stored and answered with a 502, and a search index that does not list the issue yet
- **WHEN** plan sync resolves the outcome
- **THEN** the issue is adopted and no second issue is created

### Requirement: Plan sync: a key with a pending record is listed before it is created

Plan sync SHALL record a pending key with the time of its first attempt before the create, and on a rerun it SHALL list the issues that the user's login created since the earliest pending time, from the REST issue listing, and adopt a match before it creates any key. It SHALL NOT create a key that has a pending record while that listing has not run, and a listing that fails SHALL end the run without a create. A pending record without a valid time SHALL make the ledger damaged.

**Decisions**: D935

#### Scenario: A rerun adopts an issue that an unknown outcome left behind

- **GIVEN** a ledger with a pending key, an issue that carries its marker and was created by the user, and a search index that does not list it yet
- **WHEN** plan sync runs again
- **THEN** the issue is adopted and no create call is sent

### Requirement: Plan sync: a body file stays inside the manifest folder

A `body_file` SHALL resolve inside the folder of the manifest.

**Decisions**: D061

#### Scenario: A path outside the folder is refused

- **GIVEN** a `body_file` of `../secret.md`
- **WHEN** plan sync reads the manifest
- **THEN** it is refused and nothing is created

### Requirement: Plan sync: creations stay near 400 per hour

Plan sync SHALL keep to about 400 creations per hour, through the write pacer.

**Decisions**: D034, D079

#### Scenario: A large plan is spread over time

- **GIVEN** a manifest of 500 items
- **WHEN** plan sync runs
- **THEN** no hour holds more than about 400 creations

### Requirement: Plan sync: a milestone is created only as the init answer allows

Plan sync SHALL create a milestone only as the init answer allows: `never`, `planned` (when the plan names a release) or `any`.

**Decisions**: D048

#### Scenario: The answer is never

- **GIVEN** the answer "never" and a plan that names a release
- **WHEN** plan sync runs
- **THEN** no milestone is created

### Requirement: Plan sync: epics follow the epic marker setting

Plan sync SHALL read `plan.epic_marker`, `label` (the default) or `type`. With `label` an Epic item gets the label `type:epic` when the owner has no Epic type. With `type` it is refused before any create when the owner has no Epic type, even if the label exists. Other types keep the label fallback.

**Decisions**: D165

#### Scenario: The marker is type and the owner has no Epic type

- **GIVEN** the setting `type`, an owner without the Epic type and a repository that has the label `type:epic`
- **WHEN** plan sync runs a plan with an Epic item
- **THEN** it exits 1 with a refusal that names the setting and creates nothing

#### Scenario: The marker is label

- **GIVEN** no setting or the setting `label`, and an owner without the Epic type
- **WHEN** plan sync runs a plan with an Epic item
- **THEN** the epic is created with the label `type:epic` and no type

### Requirement: Plan sync: only the user's own marked issues are adopted

Plan sync SHALL adopt an issue that carries a plan marker only when the user's login created it or the ledger lists it. A marker that another author planted in an issue body SHALL be ignored and listed as foreign.

**Decisions**: D452

#### Scenario: A planted marker is foreign

- **GIVEN** an issue by another login whose body carries a plan marker that the ledger does not list
- **WHEN** plan sync runs
- **THEN** the issue is not adopted and is listed as foreign
