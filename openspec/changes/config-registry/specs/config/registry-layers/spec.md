## Purpose

Every setting is a row of a registry, and one pure function resolves a key across the layers in two phases. This capability fixes the registry row, the loader, the two phases of resolution, the merge rules with tombstones, the mode for repositories that are not set up, and the generated key catalog.

## ADDED Requirements

### Requirement: A registry row has a fixed shape

A registry key row SHALL be `{id, type, layers, default, requires, since, category, profile_derived, per_reviewer, yield, copy}`. `since` SHALL be a plain stamp (`1`) in v2.0.0, no layer file SHALL carry a `keys_version` and an absent counter SHALL read as 1. The fields `aliases` and `deprecated` SHALL not exist in v2.0.0.

**Decisions**: D429, D311

#### Scenario: A row with a retired field is refused

- **GIVEN** a registry row that holds `deprecated`
- **WHEN** the registry is loaded
- **THEN** the load fails and names the field

### Requirement: The registry loads through one folder loader

The registry loader SHALL read the registry folder through `loadFolder` and SHALL reject a duplicate id. The folder SHALL hold key rows only, so the loader has no skip list.

**Decisions**: D432, D311

#### Scenario: A duplicate id

- **GIVEN** two registry files that define the same key id
- **WHEN** the registry is loaded
- **THEN** the load fails and names both files

### Requirement: Registry files belong to their consuming slice

Topic files `assets/registry/<topic>.json` SHALL belong to the slice that consumes them, and the copy files `assets/registry/copy/<question-group>.json` SHALL belong to the init slice, one file per question group and never one per topic. Only the owning prefixes SHALL be written by hand, in `owners.json`.

**Decisions**: D311, D646

#### Scenario: A copy file per question group

- **GIVEN** the registry copy folder
- **WHEN** its files are listed
- **THEN** each is named for one question group

### Requirement: Resolution is one pure function

`resolve(layers, registry, facts)` SHALL return `{value, source, inert?}` and SHALL be one pure function, frozen in the spec with golden tables in `tests/fixtures/resolution/`. Every command, `init` and the hooks SHALL call it, and the golden rows SHALL cover both phases and the global-only mode.

**Decisions**: D222, D128

#### Scenario: A golden table row

- **GIVEN** a row of a golden table with its layers, registry and facts
- **WHEN** `resolve` runs on it
- **THEN** the result equals the row's value, source and inert flag

### Requirement: Phase 1 resolves the structural keys without a gate

Phase 1, with no `facts`, SHALL resolve only the structural keys `profile`, `tracker.kind`, `provider.github.hosts` and `active`, from the built-in default, global, org and repo layers, with no gate. The composition root SHALL then build the provider, the clients and the capability set: what the provider offers intersected with what the profile uses.

**Decisions**: D222, D204

#### Scenario: Phase 1 needs no facts

- **GIVEN** layers that set `profile` and `tracker.kind`
- **WHEN** phase 1 runs with no facts
- **THEN** it returns both keys and applies no `requires` gate

### Requirement: Phase 2 resolves every other key with facts

Phase 2, with `facts = {profile, capabilities, clients}`, SHALL resolve every other key in this order: the built-in default, the profile's default for `profile_derived` keys, global, org, repo, then the `requires` gate. A key that needs `change-host` or `work-items` SHALL be inert on `branches-only` even when a higher layer sets it, with a reason.

**Decisions**: D222, D169

#### Scenario: A higher layer cannot lift a gate

- **GIVEN** a global `review.enabled` of true and a repository on `branches-only`
- **WHEN** phase 2 resolves `review.enabled`
- **THEN** it is inert with the reason "this profile does not use reviews"

### Requirement: Objects merge by entry and null is a tombstone

Objects SHALL merge by entry, and a `null` entry SHALL be a tombstone that drops an inherited entry, such as one reviewer or one naming field. Scalars and arrays SHALL replace whole. "Inherit again" SHALL delete the entry or the tombstone, one entry at a time.

**Decisions**: D128, D126

#### Scenario: A tombstone drops one reviewer

- **GIVEN** a global layer with reviewers `a` and `b` and a repository layer with `b: null`
- **WHEN** the reviewers resolve in that repository
- **THEN** only `a` remains

#### Scenario: Inheriting again

- **GIVEN** the same repository layer
- **WHEN** the user chooses to inherit `b` again
- **THEN** the tombstone is deleted and `b` returns

### Requirement: A repository that is not set up resolves in global-only mode

For a repository that is not set up, the same function SHALL run over `layers=[global]` with no built-in defaults and no gate. The hook SHALL accept a result only when its `source` is `global` and the key is a lock key, and SHALL read `scoped` as `ask`. The hook path SHALL run phase 1 and this mode only, so it never builds a provider and never touches the network.

**Decisions**: D208, D233, D222

#### Scenario: A default is not a lock there

- **GIVEN** a key with a built-in default and no global entry
- **WHEN** the hook resolves it for a repository that is not set up
- **THEN** the result is not accepted as a lock

### Requirement: Keys that need a missing capability are inert

On a profile without a tracker or without GitHub, a key that requires one SHALL be inert and its question SHALL be skipped. A category with no live question SHALL not be shown.

**Decisions**: D169, D193

#### Scenario: A tracker key on branches-only

- **GIVEN** a key that requires `work-items` and the `branches-only` profile
- **WHEN** the init menu is built
- **THEN** the key is inert and its question is not listed

### Requirement: The key catalog is generated from the registry

The key catalog, a generated reference and not a spec, SHALL be generated from the registry rows (id, type, layers, default, `requires`, category, owning slice) by `keys-catalog.mjs` and SHALL be committed. The generator runner's test SHALL regenerate it and fail on any difference.

**Decisions**: D222, D311

#### Scenario: A new key without a catalog update

- **GIVEN** a registry row added without regenerating the catalog
- **WHEN** the generator test runs
- **THEN** it fails on the difference
