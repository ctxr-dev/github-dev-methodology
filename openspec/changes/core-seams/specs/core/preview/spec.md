## Purpose

Every mutating bulk command prints a Markdown preview and applies it only through one path. This capability fixes the preview file, the single apply path with its refusal rules, the typed `touches[]` entries and the sentence that the hook builds from them, so that an owner approves a change and not an identifier.

## ADDED Requirements

### Requirement: Every preview has one frozen shape

A mutating bulk command SHALL print a Markdown preview and write one file per preview, frozen as `{v, id, kind, digest, touches[], created_at, expires_at, bound{repo, session, home}}` for every kind. `expires_at` SHALL be 30 minutes after `created_at`, and `id` SHALL be the first 16 hex digits of the digest.

**Decisions**: D583, D235

#### Scenario: A preview expires after 30 minutes

- **GIVEN** a preview created at 10:00
- **WHEN** `--apply` runs at 10:31
- **THEN** it is refused as expired and a new preview is made

### Requirement: bound.home makes an id differ in every home

`bound.home` SHALL be the `realpath` of the Calmer home that wrote the preview and an input of the digest, so that a copy of a preview in another home keeps neither its id nor its binding, and an edit of `bound.home` changes the digest.

**Decisions**: D583

#### Scenario: A copied preview does not apply

- **GIVEN** a preview file copied into another Calmer home
- **WHEN** `--apply` runs there with the id
- **THEN** it is refused and nothing is changed

### Requirement: One apply path serves every kind

`preview.mjs` SHALL be the one apply path: `--apply <preview-id>` SHALL recompute the digest as the hook does and refuse on a difference, an expired id, or another repository, session or home. The hook SHALL check the same facts before it asks and SHALL read previews from its own home only, so an `--apply <id>` that its home does not hold is refused whichever home the CLI would read. The apply SHALL need the native confirmation.

**Decisions**: D235, D249

#### Scenario: A tampered preview is refused

- **GIVEN** a stored preview whose `touches[]` was edited
- **WHEN** `--apply` recomputes the digest
- **THEN** it differs from the id and the apply is refused

#### Scenario: The hook reads its own home only

- **GIVEN** an `--apply` id that exists only in another home
- **WHEN** the hook judges the call
- **THEN** it refuses, whichever home the CLI would read

### Requirement: A preview binds the session where the client gives one

`bound.session` SHALL be the root session id that `ClientAdapter.detect` reads from the environment of the shell that runs the CLI, the same value that the hook sees as `session_id`. Where a client gives none, `session` SHALL be null, the gate SHALL check the repository and the expiry only, and `doctor` SHALL report the binding as off there.

**Decisions**: D072, D583

#### Scenario: A missing session id lowers only the binding

- **GIVEN** a client that gives no session id
- **WHEN** a preview is written and applied
- **THEN** `session` is null, the repository and expiry are checked, and `doctor` reports the binding off

### Requirement: touches entries are typed

`touches[]` SHALL hold typed entries `{type: config|path|remote, ref}`, and a `config` entry SHALL also hold `from` and `to`, the value before and after as the settings file shows it. The digest of every kind SHALL cover `touches[]` with them. The hook SHALL read only the `config` and `path` entries to decide that an apply is an authority change or reaches a protected path.

**Decisions**: D249, D583

#### Scenario: An edited from or to changes the digest

- **GIVEN** a preview with a `config` entry
- **WHEN** its `to` value is edited
- **THEN** the digest differs and the apply is refused

### Requirement: An authority change is a permissions or active config ref

A `config` ref of `permissions.*` or `active` SHALL be an authority change, and a preview SHALL hold `active` only as a lowering. A `remote` entry (a reply, a re-request, a re-run) SHALL never be one.

**Decisions**: D249, D233

#### Scenario: A reply is not an authority change

- **GIVEN** a preview whose only entries are `remote` replies
- **WHEN** the hook classifies the apply
- **THEN** it is not an authority change

#### Scenario: Setting a lock is one

- **GIVEN** a preview with a `config` entry `permissions.merge`
- **WHEN** the hook classifies the apply
- **THEN** it is an authority change and asks

### Requirement: The hook builds the ask sentence from the stored preview

The hook SHALL build the sentence of the ask from the stored preview: each touched key as `<key>: <from> → <to>` and, for a `cleanup` apply, each path and branch that the preview removes, so that the owner approves a change and not an id.

**Decisions**: D249, D119

#### Scenario: The ask names the change

- **GIVEN** a preview that sets `permissions.merge` from `ask` to `scoped`
- **WHEN** the hook asks
- **THEN** the question holds `permissions.merge: ask → scoped` and not the id alone

### Requirement: The pr-round preview kind is frozen

The `pr-round` kind SHALL list the remote steps of a review round as `remote` entries, and its digest SHALL cover the repository, the pull request, the head sha, the thread states, the composed reply texts, the reviewer set, the failed run ids and the ordered steps. A new `pr-round` preview for the same pull request SHALL delete the older ones. Its confirmation SHALL follow `permissions.pr`.

**Decisions**: D235, D436

#### Scenario: A new round replaces the old preview

- **GIVEN** a `pr-round` preview for pull request 7
- **WHEN** a second `pr-round` preview is written for pull request 7
- **THEN** the first file is deleted

#### Scenario: A moved head changes the digest

- **GIVEN** a `pr-round` preview and a new push to the head
- **WHEN** the digest is recomputed
- **THEN** it differs and `--apply` is refused

### Requirement: The contribute-send preview kind is additive

The `contribute-send` kind SHALL be an additive kind whose JSON carries the exact title, body, commits, diff stat, redaction summary and the list of writes.

**Decisions**: D296, D353, D436

#### Scenario: The kind validates

- **GIVEN** a `contribute-send` golden fixture
- **WHEN** it is validated against the preview schema
- **THEN** it passes with every listed field present
