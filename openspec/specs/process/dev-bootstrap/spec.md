# process/dev-bootstrap Specification

## Purpose
The dev bootstrap is the owner's one-time terminal step that records which Node and which tools the gate and the launchers use, and `bootstrap:check` is the test that a clone is set up and that no `gh` token within the agent's reach is too strong; the first never runs under a client, and neither installs anything silently.

## Requirements

### Requirement: Dev bootstrap refuses to run under a client

`dev:bootstrap` SHALL walk the parent processes with `ps -o ppid=,comm=`, refuse with exit 4 when `claude`, `codex` or `omp` is an ancestor or the ancestry cannot be read, and print `npm run dev:bootstrap`, the command for the owner's terminal, without writing any file. The walk matches only those three basenames.

**Decisions**: D495, D545

#### Scenario: A client ancestor is refused

- **GIVEN** `claude` is an ancestor of the process
- **WHEN** `dev:bootstrap` runs
- **THEN** it exits 4, prints `npm run dev:bootstrap` as the command for the owner's terminal and writes nothing

#### Scenario: An unreadable ancestry is refused

- **GIVEN** `ps` fails or prints a row that cannot be read
- **WHEN** `dev:bootstrap` runs
- **THEN** it exits 4 and says that a client cannot be ruled out

### Requirement: Dev bootstrap refuses without a terminal on standard input

After the ancestor walk, `dev:bootstrap` SHALL refuse with exit 4, print the same command and write no file unless `process.stdin.isTTY === true`, and `bootstrap:check` SHALL need no terminal. A client that was reparented to pid 1 or renamed passes the walk, so only this check covers it: that is a stated limit.

**Decisions**: D495, D545

#### Scenario: A detached process is refused

- **GIVEN** no client is an ancestor of the process and standard input is not a terminal
- **WHEN** `dev:bootstrap` runs
- **THEN** it exits 4, prints `npm run dev:bootstrap` as the command for the owner's terminal and writes nothing

#### Scenario: The client ancestor is named first

- **GIVEN** `claude` is an ancestor of the process and standard input is not a terminal
- **WHEN** `dev:bootstrap` runs
- **THEN** it exits 4 and says that it runs under `claude`

#### Scenario: The check needs no terminal

- **GIVEN** standard input is not a terminal and nothing is missing
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 0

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

`bootstrap:check` (`tests/tools/dev/bootstrap.mjs --check`) SHALL exit 1 and print one line per problem when `core.hooksPath` is not `.githooks`, `.githooks/pre-push` is not executable, Node is below 22.22.3, or a tool under `tests/tools/<tool>/` has no binary in `<state>/tools/<tool>/` or no installed lockfile equal to its lock byte for byte, and SHALL print the `npm ci --ignore-scripts` command rather than run it.

**Decisions**: D277, D456, D609

#### Scenario: A set-up clone is quiet

- **GIVEN** the hook path, the hook mode, Node and both tool copies are in place and both token reads pass
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 0 and prints nothing

#### Scenario: A clone without the hook path fails

- **GIVEN** `core.hooksPath` is unset
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 1 and says that `core.hooksPath` is not `.githooks`

#### Scenario: A missing tool copy prints its install command

- **GIVEN** `<state>/tools/openspec/` holds no binary
- **WHEN** `bootstrap:check` runs
- **THEN** the output holds the `npm ci --ignore-scripts` command for that folder and nothing is installed

#### Scenario: A lock that differs by one byte prints the install command

- **GIVEN** `<state>/tools/openspec/` holds the binary and a lockfile that differs by one byte from `tests/tools/openspec/package-lock.json`
- **WHEN** `bootstrap:check` runs
- **THEN** the output holds the same `npm ci --ignore-scripts` command and nothing is installed

#### Scenario: A missing installed lock prints the install command

- **GIVEN** `<state>/tools/openspec/` holds the binary and no lockfile
- **WHEN** `bootstrap:check` runs
- **THEN** the output holds the same `npm ci --ignore-scripts` command and nothing is installed

### Requirement: Bootstrap check reads the token class twice

Outside a contributor's clone, `bootstrap:check` SHALL read the `gh` token class twice, by the prefix of `gh auth token`: as the environment is set, then without `GH_CONFIG_DIR`, `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN` and `GITHUB_ENTERPRISE_TOKEN`. It SHALL exit 1 unless each read finds a fine-grained token (`github_pat_`) refused the deploy keys list of the origin repository (HTTP 403) or, in the second read only, no login. A classic or login token fails a read; no token is printed.

**Decisions**: D468, D472, D730

#### Scenario: A fine-grained token that is refused the Administration call passes

- **GIVEN** both reads find a `github_pat_` token and the deploy keys list of the origin repository answers HTTP 403
- **WHEN** `bootstrap:check` runs
- **THEN** it reports no token problem

#### Scenario: A classic token fails

- **GIVEN** the first read finds a `ghp_` token
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 1, names the first read and the class, makes no Administration call for it and prints no token

#### Scenario: A second read that finds no login passes

- **GIVEN** the first read finds a refused fine-grained token and `gh` without `GH_CONFIG_DIR` has no login
- **WHEN** `bootstrap:check` runs
- **THEN** it reports no token problem

#### Scenario: A login token in the second read fails

- **GIVEN** the first read passes and `gh` without `GH_CONFIG_DIR` finds a `gho_` token
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 1 and prints the owner step `gh auth logout --hostname github.com`

#### Scenario: A token that is allowed the Administration call fails

- **GIVEN** a read finds a fine-grained token and the deploy keys list answers HTTP 200
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 1 and says that the token has the Administration permission

#### Scenario: An answer that is not a refusal fails

- **GIVEN** a read finds a fine-grained token and the deploy keys list answers HTTP 404, a rate limit or no status
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 1 and says that the token was not shown to lack the Administration permission

### Requirement: A contributor's clone makes no token read

In a contributor's clone `bootstrap:check` SHALL make neither token read. A contributor's clone is a clone below `<calmer home>/clones/` or a worktree whose git common directory is such a clone; every other clone and worktree is the maintainer's. The exemption is a path-based guard rail that an agent can spoof, not a barrier. `GATE_ACCOUNT_HOME` SHALL be absolute, and `GIT_DIR`, `GIT_COMMON_DIR` and `GIT_WORK_TREE` SHALL NOT count.

**Decisions**: D296, D472

#### Scenario: A managed clone makes no read

- **GIVEN** a clone below `<calmer home>/clones/`
- **WHEN** `bootstrap:check` runs
- **THEN** `gh` is never called, whatever token class it holds

#### Scenario: A worktree of a managed clone makes no read

- **GIVEN** a worktree whose git common directory is a clone below `<calmer home>/clones/`
- **WHEN** `bootstrap:check` runs
- **THEN** `gh` is never called

#### Scenario: A relative account home is refused

- **GIVEN** `GATE_ACCOUNT_HOME` is empty or relative
- **WHEN** a gate or bootstrap command reads the account folder
- **THEN** it fails with `GATE_ACCOUNT_HOME must be an absolute folder`

#### Scenario: Git location variables do not make a clone a contributor's

- **GIVEN** `GIT_DIR` or `GIT_COMMON_DIR` names a clone below `<calmer home>/clones/` while the working directory is the maintainer's checkout
- **WHEN** `bootstrap:check` runs
- **THEN** both token reads are made

#### Scenario: The maintainer's checkout makes both reads

- **GIVEN** a worktree of a checkout outside `<calmer home>/clones/`, or a clone below a folder that only starts with `clones`
- **WHEN** `bootstrap:check` runs
- **THEN** both token reads are made

### Requirement: Dev tools are pinned by lock folders

`tests/tools/openspec/` and `tests/tools/skills/` SHALL each hold a `package.json` with no scripts that pins one tool at the version of `openspec/pin.json`, and a package-lock.json whose packages resolve from the npm registry with an integrity hash; the gate scripts SHALL run the binary of `<state>/tools/<tool>/` and never one that `PATH` finds.

**Decisions**: D609, D611

#### Scenario: The locks match the pin

- **GIVEN** `openspec/pin.json` lists `openspec` 1.14.1 and `skills` 1.9.0
- **WHEN** the two lock folders are read
- **THEN** each pins exactly that version and its lock has the integrity of the package

#### Scenario: Every locked package has an integrity hash

- **GIVEN** a package-lock.json of a lock folder
- **WHEN** its packages are listed
- **THEN** each has a `resolved` URL on the npm registry and a `sha512` integrity
