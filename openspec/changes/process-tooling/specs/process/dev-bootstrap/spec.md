## Purpose

The dev bootstrap is the owner's one-time terminal step that records which Node and which tools the gate and the launchers use, and `bootstrap:check` is the cheap test that a clone is set up; the first never runs under a client, and neither installs anything silently.

## ADDED Requirements

### Requirement: Dev bootstrap refuses to run under a client

`dev:bootstrap` SHALL walk the parent processes with `ps -o ppid=,comm=`, refuse with exit 4 when `claude`, `codex` or `omp` is an ancestor or the ancestry cannot be read, and print `npm run dev:bootstrap`, the command for the owner's terminal, without writing any file.

**Decisions**: D495, D545

#### Scenario: A client ancestor is refused

- **GIVEN** `claude` is an ancestor of the process
- **WHEN** `dev:bootstrap` runs
- **THEN** it exits 4, prints `npm run dev:bootstrap` as the command for the owner's terminal and writes nothing

#### Scenario: An unreadable ancestry is refused

- **GIVEN** `ps` fails or prints a row that cannot be read
- **WHEN** `dev:bootstrap` runs
- **THEN** it exits 4 and says that a client cannot be ruled out

### Requirement: Ps comes from the first fixed location that exists

`dev:bootstrap` SHALL take `ps` from the first of `/bin/ps` and `/usr/bin/ps` that is executable, so that a `ps` earlier on `PATH` never decides whether a client is running, and SHALL refuse when neither exists.

**Decisions**: D545, D556

#### Scenario: The first executable candidate wins

- **GIVEN** both `/bin/ps` and `/usr/bin/ps` are executable
- **WHEN** the first-record test runs
- **THEN** `/bin/ps` is used

#### Scenario: No ps is a refusal

- **GIVEN** neither location is executable
- **WHEN** `dev:bootstrap` runs
- **THEN** it exits 1 and names both locations

### Requirement: Missing records are written and entries are never replaced

Outside a client, `dev:bootstrap` SHALL write `<calmer home>/state/node-path` (the real path of the running Node) and `<calmer home>/state/tool-paths` (JSON with the real paths of `git`, `gh` and `ps`) only where they are missing, add only missing keys to an existing `tool-paths`, and write nothing when `git` or `gh` is not on `PATH`.

**Decisions**: D495, D556

#### Scenario: The first run writes both records

- **GIVEN** no `node-path` and no `tool-paths`
- **WHEN** `dev:bootstrap` runs in the owner's terminal
- **THEN** both files exist and name real paths

#### Scenario: A second run keeps them

- **GIVEN** both records exist
- **WHEN** `dev:bootstrap` runs again
- **THEN** both files are byte-identical and the output says `kept`

#### Scenario: An existing entry is kept

- **GIVEN** `tool-paths` names `/custom/git` and no `gh`
- **WHEN** `dev:bootstrap` runs
- **THEN** `git` stays `/custom/git` and `gh` and `ps` are added

### Requirement: Bootstrap check names each missing piece and prints the install command

`bootstrap:check` (`tests/tools/dev/bootstrap.mjs --check`) SHALL exit 1 and print one line per problem when `core.hooksPath` is not `.githooks`, `.githooks/pre-push` is not executable, Node is below 22.22.3, or a tool under `tests/tools/<tool>/` is not installed from its lockfile into `<state>/tools/<tool>/`, and SHALL print the `npm ci --ignore-scripts` command rather than run it.

**Decisions**: D609, D277

#### Scenario: A set-up clone is quiet

- **GIVEN** the hook path, the hook mode, Node and both tool copies are in place
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 0 and prints nothing

#### Scenario: A clone without the hook path fails

- **GIVEN** `core.hooksPath` is unset
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 1 and says that `core.hooksPath` is not `.githooks`

#### Scenario: A missing tool copy prints its install command

- **GIVEN** `<state>/tools/openspec/` holds no binary
- **WHEN** `bootstrap:check` runs
- **THEN** the output holds the `npm ci --ignore-scripts --prefix` command for that folder and nothing is installed

### Requirement: Dev tools are pinned by lock folders

`tests/tools/openspec/` and `tests/tools/skills/` SHALL each hold a `package.json` with no scripts that pins one tool at the version of `openspec/pin.json`, and a `package-lock.json` whose packages resolve from the npm registry with an integrity hash; the gate scripts SHALL run the binary of `<state>/tools/<tool>/` and never one that `PATH` finds.

**Decisions**: D609, D611

#### Scenario: The locks match the pin

- **GIVEN** `openspec/pin.json` lists `openspec` 1.14.1 and `skills` 1.9.0
- **WHEN** the two lock folders are read
- **THEN** each pins exactly that version and its lock has the integrity of the package

#### Scenario: Every locked package has an integrity hash

- **GIVEN** a `package-lock.json` of a lock folder
- **WHEN** its packages are listed
- **THEN** each has a `resolved` URL on the npm registry and a `sha512` integrity
