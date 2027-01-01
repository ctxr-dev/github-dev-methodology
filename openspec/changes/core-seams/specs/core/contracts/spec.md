## Purpose

The cross-slice contracts that Main freezes in wave 1: the on-disk format and its migration rule, the exit codes, the version counters, the launcher exit table, the folder loader, the one runner of local processes and the generator runner. Every later slice codes against these, so they are frozen before any slice starts.

## ADDED Requirements

### Requirement: Every JSON file carries the on-disk version

Every JSON file SHALL carry `"v": 2`. A higher `v` SHALL be refused with a message that names the calmer version needed, and never rewritten. Unknown keys in a known block SHALL be warned about and ignored, and missing keys SHALL take the registry default.

**Decisions**: D432

#### Scenario: A newer file is refused and kept

- **GIVEN** a config layer with `"v": 3`
- **WHEN** any command reads it
- **THEN** the command exits 6 naming the version needed, and the file is unchanged

#### Scenario: An unknown key is ignored

- **GIVEN** a layer with a key that its block does not know
- **WHEN** the layer is read
- **THEN** a warning names the key and the read succeeds

### Requirement: Writes are atomic and malformed files are kept

A write SHALL go to a temporary file in the same directory, `fsync`, `rename`, then `fsync` of the directory. A malformed file SHALL be moved aside to `*.corrupt-<ts>` and reported, never deleted. The entry point SHALL set `umask 077`.

**Decisions**: D432, D346

#### Scenario: A malformed file is moved aside

- **GIVEN** a state file that is not valid JSON
- **WHEN** a command reads it
- **THEN** the file is renamed to `*.corrupt-<ts>`, the problem is reported and nothing is deleted

### Requirement: The sentinel is the one file that is not JSON

The sentinel `~/.calmer.configured` SHALL be one plain line, the `realpath` of the Calmer home, which the `sh` launcher reads as the home, with no `v` and no generation marker. A sentinel from an earlier release (the line `configured 2`) SHALL be migrated only by the first `calmer init` that runs in a terminal, which writes the `realpath` of the default `~/.calmer` whatever `CALMER_HOME` holds; `config set` and `doctor` only say so.

**Decisions**: D214, D738

#### Scenario: An old sentinel is migrated by init only

- **GIVEN** a sentinel holding `configured 2` and `CALMER_HOME` set to another folder
- **WHEN** `calmer init` runs in a terminal
- **THEN** the sentinel holds the `realpath` of `~/.calmer` and of no other folder

#### Scenario: Until then the safe side answers

- **GIVEN** the old sentinel and no `init` yet
- **WHEN** a locked call arrives
- **THEN** the vanished-settings rule answers, because the line names no folder

### Requirement: A version bump ships a one-way migration

A release that bumps the `v` of a state or config file SHALL ship a one-way migration that `calmer migrate` runs after a backup, through a preview and `--apply <preview-id>`, while `doctor` stays read-only and only points to it. Version 2.0.0 SHALL ship the rule and a forever fixture, a complete v2 home, which every later release must still load, through its migration when `v` changed.

**Decisions**: D432, D678

#### Scenario: The forever fixture still loads

- **GIVEN** the complete v2 home fixture
- **WHEN** the unit tests load it with the current code
- **THEN** every file loads, through its migration where `v` changed

### Requirement: Commands end with one of eight exit codes

Every command SHALL end with one of eight exit codes, 0 to 7, frozen in COMPATIBILITY.md and checked by the exit-table rule: ok, error, usage or no repo, not ready or blocked by a gate, needs the user, state conflict, incompatible on-disk format, and store unavailable for writes.

**Decisions**: D080, D663

#### Scenario: Each condition has its code

- **GIVEN** the eight conditions
- **WHEN** the exit-table rule reads the code table
- **THEN** it holds 0 ok, 1 error, 2 usage or no repo, 3 not ready or blocked, 4 needs the user, 5 state conflict, 6 incompatible format and 7 store unavailable

#### Scenario: A bounded watch ends with 3

- **GIVEN** `pr watch --bounded` and a pull request that is not ready
- **WHEN** the bound ends
- **THEN** the command exits 3 and says to call again

### Requirement: A thrown error that a class defines as user-facing prints as one line

The dispatcher SHALL print an error that escapes a command as the single line `calmer: <message>`, with no stack and the exit code of its class, when its class is in the user-facing table of `plugins/calmer/skills/calmer/scripts/core/output.mjs`. Every other error SHALL keep `calmer: unexpected error:` with the stack and exit 1. A repo-rule test SHALL fail when an error class of the scripts is in neither the table nor the named internal list.

**Decisions**: D080, D663

#### Scenario: A corrupt layer reaches the dispatcher

- **GIVEN** a repository layer that is not valid JSON
- **WHEN** a command that reads it throws `ConfigError` through the real dispatcher
- **THEN** stderr holds one `calmer:` line that names the file and the exit is 1, with no `unexpected error` and no stack

#### Scenario: A real defect

- **GIVEN** a command that throws a plain `Error`
- **WHEN** the dispatcher catches it
- **THEN** stderr starts with `calmer: unexpected error:` and holds the stack, and the exit is 1

### Requirement: The launcher exit table is one contract file

launcher-contract.mjs SHALL hold the launcher's exit codes (0, 2 with the `calmer:` line, 70, and every other code as broken), the protocol tokens (`END`, the keys `d`, `r` and `k`, the values `allow`, `deny`, `ask` and `doctor`) and `REASON_MAX` of 400. The node answer writer SHALL import it, the hook-wiring generator SHALL build the wrapper from it, and the compatibility generator SHALL print it as the "launcher" table.

**Decisions**: D663, D321, D703

#### Scenario: A fixed text that is too long fails

- **GIVEN** a fixed reason text longer than `REASON_MAX`
- **WHEN** the contract test runs
- **THEN** it fails and names the text

### Requirement: Two version counters stay apart

Two counters SHALL be named in COMPATIBILITY.md: `proto` on the envelope and the event line, and the on-disk `"v": 2`. The same table SHALL list what a consumer must ignore: unknown events, reasons, keys and columns. A removal SHALL need one minor release of warnings first.

**Decisions**: D432

#### Scenario: A consumer ignores an unknown column

- **GIVEN** a status row with a column that the reader does not know
- **WHEN** the reader parses it
- **THEN** it ignores the column and reads the rest

### Requirement: COMPATIBILITY.md is generated

COMPATIBILITY.md SHALL be generated, and it SHALL freeze the CLI flags, the exit codes, the JSON schemas and the on-disk format and print the launcher's exit table and protocol tokens.

**Decisions**: D663, D222

#### Scenario: A stale document fails

- **GIVEN** a committed COMPATIBILITY.md that differs from its generator's output
- **WHEN** the generator test runs
- **THEN** it fails on the difference

### Requirement: Review contracts are frozen in wave 1

The review contracts SHALL be frozen in wave 1 with the events schema, each with golden fixtures: the snapshot additions, the neutral enums with `Person`, the `reason` enum (23 values, additive), the `attention` input and output, the `planRerequests` signature and the `Upstream` stub. The outcomes slice SHALL be the only producer of the event tuple; the other slices SHALL read events and rows.

**Decisions**: D222, D331

#### Scenario: Slices code against fixtures

- **GIVEN** the frozen fixtures and no outcomes code
- **WHEN** the reviewer slice runs its cases
- **THEN** it passes against the fixtures and waits for no other slice

### Requirement: The store contract and a filesystem probe are frozen

The request-layer store contract (BUSY versus corrupt, rename-aside recovery, gate bounds) SHALL be frozen, and a filesystem probe SHALL make `doctor` warn and refuse lease writes on `nfs`, `smbfs`, iCloud and Dropbox paths.

**Decisions**: D391, D080

#### Scenario: A lease on a cloud folder is refused

- **GIVEN** a Calmer home on an iCloud path
- **WHEN** a lease write is attempted
- **THEN** it is refused and `doctor` warns

### Requirement: One folder loader reads every data folder

`loadFolder(dir, {schema})` in data.mjs SHALL read every `*.json` and `*.jsonl` file under `dir` in path order, check a `.json` file as a whole and a `.jsonl` file line by line against `schema`, and return `{entries, digest}`, the entries and a digest over the bytes read. A file or line that does not match SHALL be an error naming the file and line. The sinks, registry, posted-text and secrets-dataset loaders of the product SHALL call it and add only their own rules.

**Decisions**: D432, D421

#### Scenario: The digest follows the bytes read

- **GIVEN** a reader that returns other bytes than the file holds
- **WHEN** a folder is loaded through it
- **THEN** the digest follows the bytes returned

#### Scenario: A bad line is named

- **GIVEN** a `.jsonl` file whose third line breaks the schema
- **WHEN** the folder is loaded
- **THEN** the error names the file and line 3

### Requirement: The gate keeps its own ownership loader

The OpenSpec gate SHALL keep its ownership loader, `tests/tools/openspec/lib/ownership.mjs`, as a parser of its own. The gate tooling runs from a copy of the base tip that holds only the prefixes of `process-tooling`, so no file of the gate tooling SHALL import product code, and the ownership loader SHALL NOT call `loadFolder`.

**Decisions**: D432, D421

#### Scenario: The gate tooling imports no product code

- **GIVEN** the tool files under the `tests/tools` prefixes of `process-tooling`
- **WHEN** the import rule reads their relative imports
- **THEN** none of them reaches a file outside those prefixes

#### Scenario: The ownership loader does not call loadFolder

- **GIVEN** the source of `tests/tools/openspec/lib/ownership.mjs`
- **WHEN** the import rule reads it
- **THEN** it holds no import of `plugins/calmer/skills/calmer/scripts/core/data.mjs`

### Requirement: exec.mjs is the one runner of local processes

exec.mjs SHALL run the `git`, `gh` and `ps` binaries recorded in the tool-path record and SHALL drop relative PATH entries and entries below the repo, a worktree or the temp folder. It SHALL also run `claude`, `codex` and `omp` by name on that PATH, only with an argument list that `core/drift/allowlist.mjs` names. A missing or non-executable entry, another argument list or another program SHALL make the seam refuse. It SHALL always pipe a child's output into the output seam and never inherit it.

**Decisions**: D626, D536, D321, D1351

#### Scenario: A planted binary is never run

- **GIVEN** a `git` planted in a bin folder below the repo
- **WHEN** a command spawns `git`
- **THEN** the recorded `git` runs and the planted one does not

#### Scenario: A missing record refuses

- **GIVEN** no recorded `gh`
- **WHEN** a command spawns `gh`
- **THEN** the seam refuses and the caller's failure path applies

#### Scenario: A client runs only its read-only forms

- **GIVEN** `claude` on the PATH
- **WHEN** a command spawns `claude --version` and then `claude -p hello`
- **THEN** the first runs and the second is refused with no process started

### Requirement: exec checks the syntax of a shell script and never runs it

`exec` SHALL offer `shellSyntax(path)`, which the doctor uses on the launcher. It SHALL spawn exactly `/bin/sh -n <path>` with no shell, a closed stdin, piped output, a timeout and an environment that holds `PATH` only, and SHALL return `{ok, message}`, where `message` is empty on success and holds the shell's own words on a syntax error, a timeout or a spawn failure. It SHALL refuse with `ExecRefused` a path that is not absolute or not a file. It SHALL NOT widen the programs that `run` accepts.

**Decisions**: D626, D536

#### Scenario: A script is parsed and never run

- **GIVEN** a script that writes a marker file, once with a syntax error and once without
- **WHEN** `shellSyntax` checks each
- **THEN** the first answers `ok` false with the message of the shell, the second answers `ok` true, and neither marker file exists

#### Scenario: A relative or missing path is refused

- **GIVEN** a relative path, a missing path and a folder
- **WHEN** `shellSyntax` is called with each
- **THEN** it throws `ExecRefused` and no process starts

### Requirement: exec runs the tests of a proof folder and nothing else

`exec` SHALL offer `nodeTest(dir)` for the contribute proof. It SHALL spawn exactly `[process.execPath, "--test"]` in the real path of `dir`, with no shell, a closed stdin, piped output, a timeout, an output cap and an environment of `PATH` and a throwaway `HOME` only, and SHALL return `{ok, code, output}`. It SHALL refuse with `ExecRefused` a `dir` that is not absolute, not a folder or not strictly inside `<home>/contrib/` by real path, and SHALL NOT widen `run`.

**Decisions**: D626, D536

#### Scenario: A folder's tests are run from inside contrib only

- **GIVEN** a folder under `<home>/contrib/proof/` with a passing test file, one with a failing test file, a folder outside `<home>/contrib/` and a symlink in `contrib` that leads outside
- **WHEN** `nodeTest` runs each
- **THEN** the first answers `ok` true with code 0, the second answers `ok` false with a non-zero code, and the last two throw `ExecRefused` with no process started

#### Scenario: A timeout or a spawn failure is an answer

- **GIVEN** a run that times out, overflows its output cap or cannot start
- **WHEN** `nodeTest` returns
- **THEN** it answers `ok` false with the message in `output` and does not throw

### Requirement: fs-atomic removes a proof tree and nothing else

`plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs` SHALL export `removeProofTree(home, path)`, which removes a folder tree only when `path` is clean, absolute, strictly inside `<home>/contrib/proof/` and reached through no symlink. It SHALL refuse with `SinkError` the proof folder itself, a path outside it, a symlink and a non-folder, SHALL answer `{removed: false}` for a missing path, and SHALL unlink a symlink inside the tree without following it.

**Decisions**: D626, D536

#### Scenario: The proof tree is removed and nothing else

- **GIVEN** a tree under `<home>/contrib/proof/` that holds a symlink to a folder outside, the proof folder itself, a lookalike sibling and a symlinked proof folder
- **WHEN** `removeProofTree` is called with each
- **THEN** the tree is gone and the folder behind the inner symlink is intact, and the other three calls throw `SinkError` and leave everything in place

### Requirement: execStream hands output over in chunks

`execStream(command, args, {onChunk, signal, env})` SHALL hand the child's output to `onChunk` chunk by chunk, kill the child when the caller aborts `signal`, and always resolve with `{status, stopped}`, where `stopped` is true only when the caller aborted.

**Decisions**: D421, D626

#### Scenario: The caller stops a large output

- **GIVEN** a child that prints 50 MB and a caller that aborts after the first chunk past its limit
- **WHEN** the call resolves
- **THEN** it resolves with `stopped: true`, and a child that exits 1 resolves with `status: 1` and `stopped: false`

### Requirement: clientAncestor finds a client above the process

`clientAncestor()` SHALL walk the ancestors of the running process with the recorded `ps` (`ps -o ppid=,comm=`) and return the first of `claude`, `codex` and `omp` that it meets, or none, and SHALL accept a starting process. A record that is missing, unreadable or not executable SHALL count as a client above.

**Decisions**: D733, D536

#### Scenario: A failed ps is the safe side

- **GIVEN** no executable `ps` record
- **WHEN** `clientAncestor()` runs
- **THEN** it reports a client above and the terminal-only command refuses

### Requirement: clientAncestor reads a row from the process table when ps gives none

When the recorded `ps` runs but gives no row for a process, as BusyBox `ps` does because it rejects `-p`, `clientAncestor()` SHALL read that row (the parent and the program name) from the process table of the kernel, `/proc/<pid>/stat`. A `ps` that gives a row SHALL be believed and the table not asked, a missing or unusable `ps` record SHALL still count as a client above, and a process that neither gives a row for SHALL count as a client above.

**Decisions**: D1170

#### Scenario: A ps that cannot answer is replaced by the process table

- **GIVEN** a recorded `ps` that exits 1 when it is given `-p` and a process table that shows a client above
- **WHEN** `clientAncestor()` runs
- **THEN** it reports that client, and with no client in the table it reports none, and with no readable table it reports a client above

### Requirement: clientAncestor counts a walk that reaches its depth cap as a client above

`clientAncestor()` SHALL read at most 64 processes. A walk that stops at that cap before it reaches the first process SHALL count as a client above, because the processes that it did not read could hold a client. A walk that reaches the first process with no client SHALL report none.

**Decisions**: D1291

#### Scenario: A chain longer than the cap counts as a client above

- **GIVEN** a process table with a chain of 65 shells that reaches the first process, and a chain of 64 shells that reaches it, none holding a client
- **WHEN** `clientAncestor()` runs on each
- **THEN** the chain of 65 reports a client above, and the chain of 64 reports none

### Requirement: The dispatcher finds commands by file name

The dispatcher calmer.mjs SHALL find each command by its file name under the commands folder and read its `meta` from the command file, with no commands registry to edit.

**Decisions**: D222

#### Scenario: A new command needs no registry edit

- **GIVEN** a new command file with a `meta`
- **WHEN** it is invoked by name
- **THEN** the dispatcher runs it and no list was edited

### Requirement: One runner regenerates every generated file

Each generator `tests/tools/gen/<name>.mjs` SHALL export `outputs[]`, and one runner SHALL find the generators by file name. One test SHALL run every generator into a temporary folder, diff the outputs against the committed files and check that every file written is named in `outputs[]`. The owner of an output SHALL be the owner of its generator.

**Decisions**: D222, D311

#### Scenario: A stray output fails the test

- **GIVEN** a generator that writes a file not named in its `outputs[]`
- **WHEN** the runner test runs
- **THEN** it fails and names the file

### Requirement: The approved copy is one frozen fixture

The approved copy SHALL be committed as `tests/fixtures/copy/approved.md`: the init copy with the changes of the additions file applied, the six `contribute` texts, the secret-masking texts and the three frames with their slot sentences.

**Decisions**: D207, D299

#### Scenario: A text is changed outside the fixture

- **GIVEN** a registry copy text that differs from the approved fixture
- **WHEN** the copy test runs
- **THEN** it fails

### Requirement: paths.mjs is the one reader of the worktrees root

`core/paths.mjs` SHALL give every command the same worktrees root: the absolute folder recorded as `worktrees.root` in the `config.json` of the Calmer home, else `worktrees/` inside the home. No environment variable, flag or repository setting SHALL move it. The roots that can hold a worktree SHALL be the root in use and the `worktrees/` folder of the home, each once. The default of a new `calmer init` SHALL be `Calmer/worktrees` in the account folder.

**Decisions**: D852, D895

#### Scenario: The recorded root wins and the environment does not move it
- **GIVEN** a home config that records `/Users/u/Calmer/worktrees` and an environment that names another folder
- **WHEN** the worktrees root is read
- **THEN** it is `/Users/u/Calmer/worktrees`

#### Scenario: A home without a recorded root uses its worktrees folder
- **GIVEN** a home config that records no worktrees root, or a relative one
- **WHEN** the worktrees root and the list of roots are read
- **THEN** the root is `worktrees/` inside the home and the list holds it once

### Requirement: paths.mjs names a worktrees root that overlaps the Calmer home

`worktreesRootOverlap` SHALL compare real paths and name a folder that is the Calmer home, lies inside it or holds it, and SHALL accept the `worktrees/` folder of the home and a folder beside it. The `worktrees` entry of the home tree SHALL list that folder only while it is the root in use, so that no reader takes it for the root when another is recorded.

**Decisions**: D852, D895

#### Scenario: Overlap is judged on real paths
- **GIVEN** a folder that is the Calmer home, one inside it, one that holds it, a link into the home, the `worktrees/` folder of the home and a folder beside the home
- **WHEN** `worktreesRootOverlap` reads each
- **THEN** the first four are named as overlapping and the last two are not

#### Scenario: The home tree names the worktrees folder only while it is the root
- **GIVEN** a home config that records a worktrees root elsewhere
- **WHEN** the home tree is read
- **THEN** it has no `worktrees` entry
