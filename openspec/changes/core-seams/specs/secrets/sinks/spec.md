## Purpose

Calmer masks secrets by putting every write and send behind a few seams, so no slice can print or write around the masker. This capability fixes the seams, the sink files that give each file kind its mode, the two modes, the crash handlers and the in-memory exact-value layer. The masker itself and its dataset belong to other capabilities.

## ADDED Requirements

### Requirement: Only three seams write or send

Only three seams SHALL write or send: the output seam, fs-atomic.mjs, and the request layer with its transports, which covers every network, `gh` or `git` call that carries text. exec.mjs SHALL be the only other file that spawns, and it SHALL always pipe a child's output into the output seam, never `inherit`.

**Decisions**: D305, D311, D626

#### Scenario: The sink test finds a stray write

- **GIVEN** a file outside the seams that calls `process.stdout.write`
- **WHEN** the sink test runs
- **THEN** it fails and names the file

#### Scenario: An inherited child is refused

- **GIVEN** a call to exec.mjs that asks for `inherit`
- **WHEN** the exec test runs
- **THEN** it fails, and a piped child passes

### Requirement: The three seams mask through the masker

The output seam, fs-atomic.mjs and the request layer SHALL mask a seeded token through the masker before they write or send.

**Decisions**: D305, D300

#### Scenario: A seeded token is masked at each seam

- **GIVEN** a seeded fake token
- **WHEN** it is printed, written and posted through the three seams
- **THEN** none of the three outputs holds it

### Requirement: A file kind gets its mode from a sink file

fs-atomic.mjs SHALL take its mode, `document` or `machine`, from the sink files `assets/sinks/<slice>.json`, one per slice, read through `loadFolder` and found by name. Each file SHALL map a path pattern, a file kind, to a mode. No caller SHALL pick a mode, a file kind that no file resolves SHALL be refused, and the sink test SHALL fail on any call site whose kind resolves nowhere.

**Decisions**: D311, D646, D432

#### Scenario: An unresolved kind is refused

- **GIVEN** an `fs-atomic` call for a file kind that no sink file maps
- **WHEN** it runs
- **THEN** it is refused, and the sink test fails on the call site

### Requirement: A document is masked at write and again at display

A file of the `document` mode (a handoff note, a bundle, a drift report, a status, anything written for a person) SHALL be masked at write time and again at display time. Display is printing: every line that a command prints passes the masker of the output seam, and every tool result passes the result hook. `fs-atomic.mjs` has no display method of its own.

**Decisions**: D311, D316, D883

#### Scenario: A document written before a masker fix

- **GIVEN** a document written before a pattern was added
- **WHEN** its text is printed through the output seam
- **THEN** the output seam masks what the write pass did not know

### Requirement: A machine file refuses an anchored token in a typed field

A file of the `machine` mode (schema-validated state: config, leases, previews, receipts, evidence) SHALL be checked for anchored tokens by the type of the field. In a field that the schema types as an id, digest, enum, number or path, the write SHALL be refused with a `calmer:` error that names the field and leaves the old file intact.

**Decisions**: D311

#### Scenario: A token in an id field

- **GIVEN** a state write whose id field holds a token-shaped string
- **WHEN** the seam writes it
- **THEN** it exits with a `calmer:` error naming the field, and the old file is intact

### Requirement: A machine file masks a free-text field and never refuses

In a free-text field of a `machine` file (a cached snapshot, a preview text) the seam SHALL mask and never refuse, so that a hostile comment with a token-shaped string cannot make `status` or `pr round` fail again and again.

**Decisions**: D311

#### Scenario: A hostile comment in a cached snapshot

- **GIVEN** a snapshot whose comment text holds a token-shaped string
- **WHEN** the snapshot is cached
- **THEN** the write succeeds with the string masked

### Requirement: Integrity fields are never changed

The `machine` mode SHALL never change a field that its schema flags `integrity: true` (a mac, digest, sha, id or salt), and SHALL leave secrets-allow.json and `secrets.key` alone.

**Decisions**: D311, D368

#### Scenario: A digest keeps its value

- **GIVEN** a preview whose digest field matches a token rule
- **WHEN** the seam writes it
- **THEN** the digest is written as it is

### Requirement: The push and block records are machine file kinds

The push record and the block record SHALL be `machine` file kinds of the secret-controls sink file, each with a `v` field and written by a temporary file and a rename. The `id`, `tips`, `epoch`, `cleared` and `mac` fields of the push record and the `id`, `salt` and `mac` fields of the block record SHALL be `integrity: true`.

**Decisions**: D311, D368

#### Scenario: Both kinds resolve

- **GIVEN** the sink files
- **WHEN** the push-record and block-record kinds are resolved
- **THEN** both resolve to `machine` and the listed fields are flagged

### Requirement: Rollback snapshots keep exact copies and never print them

The rollback snapshots of the release sequence SHALL keep byte-exact restore copies with mode 0600, never printed and kept until the owner closes the release, and diff snapshots of names and hashes only. This is a stated limit: the release sequence is a runbook, `release/legacy-cleanup` and `docs/dev/release.md` carry the rule, and no product code writes or checks a restore copy.

**Decisions**: D311, D884

#### Scenario: A restore copy is exact

- **GIVEN** a file that holds a token-shaped string
- **WHEN** a rollback snapshot is taken and restored
- **THEN** the restored file equals the original byte for byte, and no output printed the copy

### Requirement: fs-atomic refuses a symlink

fs-atomic.mjs SHALL refuse a symlink as the target of a write.

**Decisions**: D305, D311

#### Scenario: A symlink target

- **GIVEN** a write whose target is a symlink
- **WHEN** the seam writes
- **THEN** it refuses and writes nothing

### Requirement: fs-atomic creates a file exactly once

`createExclusive(kind, path, bytes)` SHALL write the raw bytes to a 0600 temporary file and link it to the target, so the file appears complete or not at all. When the target exists it SHALL return `{created: false}` and keep the existing file; the caller reads the winner. It SHALL refuse an unmapped kind and a symlink target.

**Decisions**: D305, D311

#### Scenario: Two first records race

- **GIVEN** a target file that one caller already created
- **WHEN** a second caller creates it with other bytes
- **THEN** it gets `{created: false}` and the file keeps the first bytes with mode 0600

### Requirement: fs-atomic copies a file exactly once without masking

`copyFileKind(kind, source, dest)` SHALL copy the raw bytes and the mode bits of the source to a new dest, unmasked, through the same exclusive create, and return `{status: "copied"}` or `{status: "exists"}` with the dest kept. It SHALL refuse a symlink source or dest and an unmapped kind.

**Decisions**: D305, D311

#### Scenario: A copy-list file is copied once
- **GIVEN** a source file with mode 0640 and bytes that hold a token
- **WHEN** it is copied twice, the second time after the source changed
- **THEN** the dest holds the first bytes unmasked with mode 0640, and the second call returns `exists`

### Requirement: fs-atomic removes an empty folder only

`removeEmptyDirKind(kind, path)` SHALL remove the folder at `path` only when it holds nothing, and return `{removed: true}`, or `{removed: false}` when the folder is missing or not empty. It SHALL refuse a symlink and an unmapped kind, and SHALL never remove a file or a folder that holds files.

**Decisions**: D305, D311

#### Scenario: A moved lease chain leaves no empty folder behind
- **GIVEN** a lease chain folder whose record files were all removed
- **WHEN** it is removed with `removeEmptyDirKind`
- **THEN** it returns `{removed: true}`, and a folder that still holds a file returns `{removed: false}` and keeps the file

### Requirement: Crash handlers print through the masker

The dispatcher SHALL install `uncaughtException` and `unhandledRejection` handlers that print through the masker, so that a thrown value that holds a token never reaches the terminal.

**Decisions**: D311, D305

#### Scenario: A command throws a token

- **GIVEN** a command that throws an error holding a fake token
- **WHEN** the crash handler prints it
- **THEN** the output holds the masked form and not the token

#### Scenario: The crash report cannot be written anywhere

- **GIVEN** a process whose standard output and standard error cannot be written
- **WHEN** a crash handler prints its report and the fixed fallback text also fails to write
- **THEN** the handler still ends the process with its exit code, and no new unhandled rejection is raised

### Requirement: An exact-value layer is built in memory

An exact-value layer built from the environment SHALL mask the live values, held in memory only.

**Decisions**: D305, D369

#### Scenario: An environment value is masked

- **GIVEN** an environment variable holding a secret value
- **WHEN** the value appears in output
- **THEN** it is masked, and no file holds the layer

### Requirement: The sink test names the rules for every slice

The sink test SHALL fail on any file other than the three seams and exec.mjs that touches stdout, stderr, a file, a child process or the network.

**Decisions**: D305, D311

#### Scenario: A slice writes a file directly

- **GIVEN** a slice file that calls `writeFileSync`
- **WHEN** the sink test runs
- **THEN** it fails and names the file
