## MODIFIED Requirements

### Requirement: Development of this repository uses the product layout

The worktrees of this repository SHALL be in the worktrees root of the product layout, which is `~/.calmer/worktrees/…` while the Calmer home of the maintainer records no root, and its evidence, packed copy and snapshots SHALL be in its repo layer, which holds the folders evidence, bootstrap and snapshots in Calmer's own repository only. Those folders are written by the dev and gate tools and never by the product. `~/.calmer-dev` is retired after the conversion.

**Decisions**: D288, D607, D852

#### Scenario: The product never writes the evidence folders
- **GIVEN** a repository other than Calmer's own
- **WHEN** any product command runs
- **THEN** no evidence, bootstrap or snapshots folder appears in its repo layer

### Requirement: Clones, leases and worktrees have their own home folders

Lease chains SHALL be under `leases/<host>/<owner>/<repo>/<key>/<epoch>.json` in the Calmer home and worktrees under `<worktrees root>/<host>/<owner>/<repo>/<folder>/`; `local/<hash>` replaces the three path parts of a repository without origin. The managed clone of the Calmer upstream SHALL be under `clones/<host>/<owner>/<repo>/`, and the bundle, records and preview of one contribution under `contrib/<id>/`.

**Decisions**: D005, D062, D291, D288, D852, D895

#### Scenario: A lease chain sits under its repository
- **GIVEN** a claim for key `ABC-123` in `github.com/acme/app`
- **WHEN** the lease is written
- **THEN** its file is under the leases folder at github.com/acme/app/ABC-123/

## ADDED Requirements

### Requirement: The worktrees root is the recorded folder or the legacy folder

The worktrees root SHALL be the absolute folder recorded as `worktrees.root` in the config file of the Calmer home, and the folder named worktrees inside the Calmer home when that config records none.

**Decisions**: D005, D062, D291, D288, D852, D895

#### Scenario: A recorded root holds the worktrees
- **GIVEN** a Calmer home whose config file records `/Users/dev/Calmer/worktrees` as the worktrees root
- **WHEN** a worktree of `github.com/acme/app` is made
- **THEN** it is under `/Users/dev/Calmer/worktrees/github.com/acme/app/<folder>/`

#### Scenario: A home without a recorded root keeps the legacy folder
- **GIVEN** a Calmer home whose config file records no worktrees root
- **WHEN** a worktree of `github.com/acme/app` is made
- **THEN** it is under the folder named worktrees in the Calmer home, at github.com/acme/app/<folder>/

### Requirement: A new init records a visible worktrees root

A new `calmer init` SHALL record the real path of `Calmer/worktrees` in the account folder, a folder that a file manager shows, as `worktrees.root`, unless the user names another folder at its question.

**Decisions**: D005, D062, D291, D288, D852, D895

#### Scenario: A new init chooses a visible worktrees root
- **GIVEN** a terminal `calmer init` on a machine whose Calmer home config records no worktrees root and whose `<home>/worktrees` folder is empty or absent
- **WHEN** the user presses Enter at the question about the folder for working copies
- **THEN** the home config file records the real path of `Calmer/worktrees` in the account folder as `worktrees.root`
- **AND** a worktree of `github.com/acme/app` is made under that folder at github.com/acme/app/<folder>/

#### Scenario: The user names another folder at the question
- **GIVEN** a terminal `calmer init` on a machine whose Calmer home config records no worktrees root
- **WHEN** the user types an existing folder outside the Calmer home at the question about the folder for working copies
- **THEN** the home config file records that folder as `worktrees.root`

### Requirement: Only the home config sets the worktrees root

The worktrees root SHALL be read from the home config file only: no environment variable, flag or repository setting moves it, and no command run under a client changes or removes it.

**Decisions**: D005, D062, D291, D288, D852, D895

#### Scenario: An agent cannot change the worktrees root
- **GIVEN** a terminal `calmer init` recorded a worktrees root
- **WHEN** a command under any client runs `calmer config set --scope global worktrees.root <folder>` or `calmer config unset --scope global worktrees.root`, or applies a stored preview of that change
- **THEN** it exits with the refusal that asks the user to run the command in their terminal
- **AND** the home config file is unchanged

#### Scenario: The environment cannot move the worktrees root
- **GIVEN** a recorded worktrees root
- **WHEN** `OMP_WORKTREE_DIR` or any Calmer variable names another folder
- **THEN** every command still reads the recorded root

#### Scenario: A flag or a repository setting cannot move the worktrees root
- **GIVEN** a recorded worktrees root
- **WHEN** a command is run with a flag that names another folder, or the repository config names one
- **THEN** every command still reads the recorded root

### Requirement: The worktrees root stays outside the Calmer home

The worktrees root SHALL NOT overlap the Calmer home: `calmer config set` and `calmer init` SHALL refuse a folder that is the Calmer home, lies inside it or holds it, except the folder named worktrees in the home itself, and `calmer doctor` SHALL report a recorded root that overlaps the home as a failed check.

**Decisions**: D005, D062, D291, D288, D852, D895

#### Scenario: A worktrees root that overlaps the Calmer home is refused
- **GIVEN** a terminal and a Calmer home at `/Users/dev/.calmer`
- **WHEN** the user runs `calmer config set --scope global worktrees.root /Users/dev/.calmer/work`, or types that folder at the question of `calmer init`
- **THEN** the command refuses the folder and says that the folder for working copies must be outside the Calmer home
- **AND** the home config file is unchanged

#### Scenario: A recorded root that overlaps the Calmer home fails the doctor
- **GIVEN** a home config that records `/Users/dev/.calmer/work` as the worktrees root
- **WHEN** `calmer doctor` runs in a repository with an origin
- **THEN** the check of the worktrees root fails and names that folder and the Calmer home

### Requirement: Nothing moves an existing worktree

Nothing SHALL move an existing worktree.

**Decisions**: D005, D062, D291, D288, D852, D895

#### Scenario: A legacy folder that holds a worktree is left alone
- **GIVEN** a Calmer home whose config file records no worktrees root and whose folder named worktrees already holds a worktree
- **WHEN** `calmer init` runs
- **THEN** it records no root and asks no question about the folder
- **AND** the worktree stays where it is

### Requirement: The doctor names the worktrees root in use

`calmer doctor` SHALL print one line that names the worktrees root in use and says whether it is the recorded root or the legacy folder.

**Decisions**: D005, D062, D291, D288, D852, D895

#### Scenario: The doctor names the worktrees root in use
- **GIVEN** a home config that records `/Users/dev/Calmer/worktrees`
- **WHEN** `calmer doctor` runs in a repository with an origin
- **THEN** it prints `worktrees live in /Users/dev/Calmer/worktrees (the root recorded in the Calmer home config)`
- **AND** with no recorded root it prints a line that names the folder named worktrees inside the Calmer home and says that no root is recorded
