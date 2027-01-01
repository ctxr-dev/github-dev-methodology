## Purpose

Calmer config is layered and inherited live: built-in defaults, then a global, an organization and a repository layer, each storing only its own overrides. This capability fixes the layer files, activation per repository, the locks that reach repositories that are not set up, and the writes that change a layer.

## ADDED Requirements

### Requirement: Config lives in the user's home in four layers

Config SHALL live only in the user's Calmer home and SHALL resolve through built-in defaults, then the global layer config.json, the organization layer `orgs/<host>/<owner>/config.json` and the repository layer `repos/<host>/<owner>/<repo>/config.json`. No config file SHALL live in a repository.

**Decisions**: D001, D123

#### Scenario: A repository holds no config

- **GIVEN** a configured repository
- **WHEN** its working tree is searched for Calmer config files
- **THEN** none is found, and its layer is under the Calmer home

### Requirement: A layer file has a fixed shape and a stamped scope

Each layer file SHALL be `{v, scope, set:{key:value}}`, and the repository file SHALL add `active`. The scope stamp SHALL match the file's path, and a mismatch SHALL be a hard error. Each registry key lists the layers it may live on, and a key on a wrong layer SHALL be an error. A key that the registry does not list SHALL be warned about and ignored on read, SHALL stay in the file when another key is written or unset, and SHALL be refused on write.

**Decisions**: D128, D432, D887

#### Scenario: A stamp that does not match its path

- **GIVEN** an organization file whose scope names another owner
- **WHEN** it is read
- **THEN** the read fails with a hard error that names the path and the stamp

#### Scenario: A key on a wrong layer

- **GIVEN** a registry key that may live only on the global layer
- **WHEN** `config set --scope repo` writes it
- **THEN** the write is refused

#### Scenario: A key the registry does not list
- **GIVEN** a layer file that holds `nope.key` and `size.limit`
- **WHEN** it is read, then `size.limit` is written
- **THEN** the read returns `size.limit` and names `nope.key` as ignored, `config explain` and `doctor` warn about it, `config set nope.key` is refused, and the file still holds `nope.key` after the write

### Requirement: Each layer stores only its own overrides

A layer SHALL store only its own overrides. The effective value SHALL be resolved on every run, nothing SHALL be copied down, and no per-key `source` SHALL be stored. `config explain <key>` SHALL compute the effective value and its source.

**Decisions**: D128, D123

#### Scenario: A change above is seen below

- **GIVEN** a repository layer with no override of a key
- **WHEN** the global value of the key changes
- **THEN** the next run resolves the new value for that repository

#### Scenario: Explain names the source

- **GIVEN** a key set in the organization layer
- **WHEN** `config explain <key>` runs in a repository of that organization
- **THEN** it prints the effective value and the source `org`

### Requirement: Explain shows the profile-derived flags

`config explain` SHALL show the v2 feature-flag set among the effective values: the rows with `profile_derived: true`. Feature flags SHALL be computed from the profile and the answers whenever config is resolved, and SHALL never be stored.

**Decisions**: D037, D046

#### Scenario: Flags are computed, not stored

- **GIVEN** a repository layer on the `flow` profile
- **WHEN** its file is read and `config explain` runs
- **THEN** the file holds no flag and the explain output lists them

### Requirement: A repository is activated by init at its own layer

A repository SHALL be activated by `calmer init` at the repository layer, and an empty selection SHALL be enough. Global and organization layers SHALL hold settings only. Until activation Calmer SHALL be silent in the repository: no context and no side effects, and `doctor` says "not set up here".

**Decisions**: D129, D001

#### Scenario: A silent repository

- **GIVEN** a repository with no repository layer
- **WHEN** a session starts there
- **THEN** Calmer injects no context and `doctor` says "not set up here"

### Requirement: Locks the user wrote reach repositories that are not set up

The merge, auto-merge, push-to-default-branch and pull-request locks that the user wrote in the global layer (`permissions.merge`, `permissions.auto_merge`, `permissions.push`, `permissions.pr`) SHALL be enforced by the hooks in a repository that is not set up. A key with no entry in the global file SHALL not count, and a `scoped` entry SHALL count as `ask`. Built-in defaults and the organization layer SHALL never reach such a repository.

**Decisions**: D208, D233, D229, D946

#### Scenario: No global entry means silence

- **GIVEN** no global file and a repository that is not set up
- **WHEN** `gh pr merge` runs there
- **THEN** it is allowed silently

#### Scenario: A scoped entry asks

- **GIVEN** a global `permissions.merge` of `scoped` and a repository that is not set up
- **WHEN** `gh pr merge` runs there
- **THEN** the hook asks

#### Scenario: Explain shows what the hook enforces

- **GIVEN** a repository that is not set up, an organization `permissions.push` of `never` and no global entry
- **WHEN** `config explain permissions.push` runs
- **THEN** it says there is no lock, and it shows the global entry with `scoped` read as `ask` when the global file holds one

### Requirement: Explain shows only what the hooks enforce in a repository that is not set up

`config explain` of a lock key in a repository that is not set up SHALL show what the hooks enforce there and nothing else: the global entry, with `scoped` shown as `ask`, or no lock. `permissions.commit` SHALL show no lock there, because the hooks enforce none.

**Decisions**: D208, D233, D229, D946

#### Scenario: A commit lock is never shown

- **GIVEN** a repository that is not set up and a global `permissions.commit` of `ask`
- **WHEN** `config explain permissions.commit` runs
- **THEN** it says there is no lock

### Requirement: Declining or deactivating a repository is an authority change

`init --decline` SHALL write `active: false` and keep the same rule. In an activated repository it lowers every repository lock, so the CLI SHALL write a preview whose `touches[]` holds `{type: config, ref: active}` and no settings file, and `--apply <id>` SHALL ask with the native confirmation. `config set --scope repo active false` and any other write that moves a repository from activated to not set up SHALL follow the same path; activating SHALL need no preview.

**Decisions**: D249, D129

#### Scenario: Declining an activated repository

- **GIVEN** an activated repository
- **WHEN** `init --decline` runs
- **THEN** it writes a preview with a `config` entry `active`, changes no file and exits 4

### Requirement: A config write changes one key atomically

`calmer config set --scope global|org|repo <key> <value>` SHALL change one key atomically. A global or organization write SHALL print a preview of the affected repositories and SHALL apply only with `--apply <preview-id>` after the agent asks the user. `--scope org` in a repository with no origin SHALL be refused before any preview is written, because that repository has no organization layer.

**Decisions**: D004, D085, D128, D844, D945, D947

#### Scenario: A global write lists the repositories

- **GIVEN** a global key that one repository overrides
- **WHEN** `config set --scope global` runs
- **THEN** the preview lists the changed repositories and the overriding one as unaffected, and nothing is written until `--apply`

#### Scenario: A repository layer cannot be read

- **GIVEN** a global key and a repository layer that is not valid JSON
- **WHEN** `config set --scope global` runs
- **THEN** the preview names that repository as not listed and counts it neither as changed nor as unaffected

#### Scenario: A partial override still inherits the new entry

- **GIVEN** a repository whose layer overrides one entry of an object key
- **WHEN** `config set --scope global` writes a new entry of that key
- **THEN** the preview lists that repository as changed

#### Scenario: An organization write without an origin

- **GIVEN** a repository with no origin
- **WHEN** `config set --scope org` runs there
- **THEN** it is refused with exit 2 and no preview is written

### Requirement: A config write preview compares effective values

For each repository the preview SHALL compare the effective value before and after the write, with every layer that reaches the repository merged as `config explain` merges them, and SHALL list the repository as unaffected only when that value does not change. An object-valued key merges entry by entry. An organization write SHALL list only repositories that are set up. A repository whose layer cannot be read SHALL be named in the preview as not listed.

**Decisions**: D004, D085, D128, D844, D945, D947

#### Scenario: An organization write lists only set-up repositories

- **GIVEN** a repository that is not set up
- **WHEN** `config set --scope org` runs
- **THEN** the preview does not list that repository

### Requirement: Inheriting again is config unset

`calmer config unset --scope global|org|repo <key> [<entry>]` SHALL delete the key, or one entry of an object key, from that layer, so that the value is inherited again. It SHALL refuse `active`, which is set to true or false, and every `permissions.*` key, which a person changes with `config set` and its question.

**Decisions**: D128, D126

#### Scenario: Inheriting one reviewer again

- **GIVEN** a repository layer with the tombstone `b: null` in its reviewers
- **WHEN** `config unset --scope repo reviewers b` runs
- **THEN** the tombstone is deleted and the inherited `b` returns

#### Scenario: A lock is not unset

- **GIVEN** a repository layer that sets `permissions.merge`
- **WHEN** `config unset --scope repo permissions.merge` runs
- **THEN** it is refused and the layer is unchanged

### Requirement: A permissions write never applies directly

A write that touches a `permissions.*` key, through `config set` or `init --answers` (a card included), SHALL never apply directly. It SHALL print a preview and exit 4, and `--apply <preview-id>` SHALL be the authority change behind the native confirmation.

**Decisions**: D249, D231

#### Scenario: A lock is set by preview

- **GIVEN** a request to set `permissions.merge`
- **WHEN** `config set` runs
- **THEN** it prints a preview, exits 4 and changes nothing until `--apply` is confirmed

### Requirement: The guard switch is written from a terminal only

`calmer config guard off [--for <length>]` SHALL switch the locks off by writing `<home>/state/switch.json` through the switch writer of the core seams, for 1 hour by default and at most 24 hours. It SHALL run only in a terminal and SHALL change nothing under a client ancestor. `calmer config guard on` SHALL remove the guard entry and the secrets entry, which ends both switches, and SHALL work everywhere.

**Decisions**: D547, D536, D739, D1054

#### Scenario: Off for the default hour

- **GIVEN** a terminal and no client ancestor
- **WHEN** `config guard off` runs
- **THEN** the guard entry ends one hour ahead and the output is copy item 75

#### Scenario: Off under a client, with no terminal or with an unreadable process table

- **GIVEN** a client ancestor, no terminal, or a process table that cannot be read
- **WHEN** `config guard off` runs
- **THEN** copy item 36 is printed, the exit is 1 and no file is written

#### Scenario: A length outside 1m to 24h

- **GIVEN** a terminal
- **WHEN** `config guard off --for 25h` runs
- **THEN** copy item 76 is printed and nothing is changed

#### Scenario: On under a client

- **GIVEN** a guard entry, a secrets entry and a client ancestor
- **WHEN** `config guard on` runs
- **THEN** both entries are removed, the secret checks are back at once and the line is "Calmer's locks and secret checks are on." (copy item RV-960)

### Requirement: A session-context key writes through the preview

A registry key that reaches the SessionStart banner or the context pack (`tracker.hint` first) SHALL be marked `sessionContext`. A write to it SHALL go through the preview and the native question like a `permissions.*` key, be rendered through the text filter and cut at 200 characters, and the question SHALL show that filtered value.

**Decisions**: D222

#### Scenario: A long hint is filtered

- **GIVEN** a `tracker.hint` of 5,000 characters with markup and an instruction
- **WHEN** it is written
- **THEN** the question shows at most 200 filtered characters

### Requirement: The session text filter returns a text that passes its own checks

The filter SHALL return a text in which no class check finds a refused code point, a joiner that stands alone SHALL be written as an escape, and the cut SHALL count UTF-16 units, so that the value always meets the 200-unit limit of its row. A character that would cross the limit SHALL be dropped whole.

**Decisions**: D1228

#### Scenario: A hint of joined emoji

- **GIVEN** a `tracker.hint` of 70 joined family emoji
- **WHEN** it is filtered
- **THEN** the result has no refused code point and the preview of the write can be applied

#### Scenario: A hint of 300 characters outside the basic plane

- **GIVEN** a `tracker.hint` of 300 letters outside the basic plane
- **WHEN** it is filtered
- **THEN** the result has 200 units and no lone surrogate

### Requirement: config move follows a repository rename

`calmer config move <old> <new> --apply <preview-id>` SHALL move the repository layer, the stored fingerprint of the rules, the leases and the worktree paths after a repository rename. `doctor` SHALL find the rename through the GitHub node id in `<layer>/fingerprint.json` and offer this command.

**Decisions**: D222

#### Scenario: A renamed repository keeps its settings

- **GIVEN** a repository layer under the old name, a renamed repository and a preview of the move
- **WHEN** `config move --apply` runs with the id of the preview
- **THEN** the layer, leases and worktree paths are under the new name and the preview file is gone

#### Scenario: A held lease keeps its locked worktree
- **GIVEN** a held work item whose worktree carries the Calmer lock, a renamed repository and a preview of the move
- **WHEN** `config move --apply` runs
- **THEN** it exits 0, the worktree and the lease chain are under the new name and the worktree is still locked with the same reason

#### Scenario: A worktree locked by someone else is never moved
- **GIVEN** a worktree under the old name locked with another reason and a preview of the move
- **WHEN** `config move --apply` runs
- **THEN** it exits 5, the layer, the leases and the worktrees stay under the old name, and the preview is kept so that the same apply can finish later

### Requirement: config move writes a preview and moves nothing

`calmer config move <old> <new>` SHALL write a preview of the move, print the settings that the old name would lose and the command that applies it, and exit 0. It SHALL change no layer, lease, worktree or stored fingerprint. The apply is the authority change behind the native confirmation, because the old name loses its locks.

**Decisions**: D249, D451

#### Scenario: A plan moves nothing

- **GIVEN** a repository layer under the old name that sets `permissions.merge`
- **WHEN** `config move <old> <new>` runs
- **THEN** it exits 0, prints the settings that the old name would lose and the apply command, and changes only the stored preview

#### Scenario: A plan that cannot be applied writes no preview
- **GIVEN** no layer under the old name, the same name twice, a name that is not host/owner/repo, or a layer that the new name already has
- **WHEN** `config move <old> <new>` runs
- **THEN** it exits 2, 2, 2 or 5 in that order and writes no preview

### Requirement: config move applies only its own current preview

`config move --apply <preview-id>` SHALL refuse a preview of another kind, a preview for other names, a layer whose settings changed since the preview, and an expired preview or one of another session or repository. A preview that a newer calmer wrote SHALL give exit 6 and stay on disk, and the preview file SHALL go only after the move is complete. A layer is unchanged only while a digest of the whole layer document equals the digest that the preview stored.

**Decisions**: D249, D451, D888

#### Scenario: Only the preview of this move applies
- **GIVEN** an unknown id, a preview of another kind, a preview for other names, an expired preview, or a preview of another session or repository
- **WHEN** `config move --apply` runs with it
- **THEN** it exits 1 and nothing is moved

#### Scenario: A preview that a newer calmer wrote is kept
- **GIVEN** a stored preview in a format that is newer than this calmer reads
- **WHEN** `config move --apply` runs with it
- **THEN** it exits 6, says to update calmer and keeps the file byte for byte

#### Scenario: The layers changed after the plan
- **GIVEN** a preview of the move, and then a layer under the new name, a different set of settings under the old name or no layer under the old name
- **WHEN** `config move --apply` runs
- **THEN** it exits 5 for the layer under the new name, 1 for the different settings (a changed value counts) and 2 for the missing layer, and nothing is moved


### Requirement: A move that stopped halfway finishes on the same preview

A move that stopped after the layer under the new name was written SHALL finish when the same preview is applied again, as long as that layer equals the old layer under the new scope stamp, and the layer under the old name SHALL be removed last.

**Decisions**: D888

#### Scenario: A move that stopped halfway finishes
- **GIVEN** a move that wrote the layer under the new name and stopped before it removed the old layer
- **WHEN** `config move --apply` runs again with the same preview
- **THEN** it exits 0, the old layer is gone and the layer under the new name is unchanged

### Requirement: config move carries the stored fingerprint of the rules

`config move` SHALL copy `<layer>/fingerprint.json` from the old repository layer folder to the new one byte for byte, so that the keys other changes keep in the file stay, and SHALL remove the old file only after the new one is written. A fingerprint that the new name already has SHALL stay as it is, and a file that cannot be read SHALL not be carried.

**Decisions**: D222

#### Scenario: The stored fingerprint follows the layer
- **GIVEN** a repository layer and a `<layer>/fingerprint.json` under the old name, and a renamed repository
- **WHEN** the move is applied
- **THEN** the new name holds a `<layer>/fingerprint.json` with the same bytes, the old one is gone, and the output says that the stored fingerprint moved

#### Scenario: No stored fingerprint is not invented
- **GIVEN** a repository layer under the old name and no `<layer>/fingerprint.json`
- **WHEN** the move is applied
- **THEN** the new name has no `<layer>/fingerprint.json` and the output does not mention one

#### Scenario: A fingerprint at the new name is kept
- **GIVEN** a `<layer>/fingerprint.json` under both names
- **WHEN** the move is applied
- **THEN** both files keep their bytes and the output does not say that a fingerprint moved

#### Scenario: A damaged fingerprint is not carried
- **GIVEN** a `<layer>/fingerprint.json` under the old name that is not a record
- **WHEN** the move is applied
- **THEN** it exits 0, the layer is under the new name and the new name has no `<layer>/fingerprint.json`

### Requirement: The identity feed gives one identity per clone

The repository identity SHALL be host, owner and repo from the common git config. A repository with no origin SHALL get `local/<hash>`, and a host without a provider SHALL get no GitHub features.

**Decisions**: D002, D140

#### Scenario: A linked worktree shares its clone's layer

- **GIVEN** a main checkout and a linked worktree of one clone
- **WHEN** each resolves the repository layer
- **THEN** both resolve the same layer

### Requirement: config move checks the stored fingerprint files before anything moves

`config move` SHALL read the stored fingerprint files of both names before it changes anything. A file that is valid JSON but not a record of the current version SHALL not be carried and SHALL stay where it is, with exit 0. A file that a newer calmer wrote, at either name, SHALL stop the move with exit 6 and leave every layer, lease, worktree and file where it was.

**Decisions**: D1355

#### Scenario: A fingerprint file that is not a record
- **GIVEN** a `<layer>/fingerprint.json` under the old name that holds `[1,2,3]`
- **WHEN** the move is applied
- **THEN** the exit is 0, the layer is under the new name, the file stays under the old name and nothing is carried

#### Scenario: A fingerprint file of a newer version at the new name
- **GIVEN** a stored fingerprint under the old name and a file with `"v": 3` under the new name
- **WHEN** the move is applied
- **THEN** the exit is 6 and the layer, the leases, the worktrees and both files are where they were

### Requirement: config move refuses a symlinked layer or fingerprint file

`config move` SHALL look at the layer file and the fingerprint file of both names, without following links, before it changes anything. A symlink at any of the four, dangling or not, SHALL stop the move with exit 5 and a message that names it, and no layer, lease, worktree or file SHALL change.

**Decisions**: D1355

#### Scenario: A symlinked fingerprint file at the old name
- **GIVEN** a leased worktree and an old `fingerprint.json` that is a symlink to a valid record
- **WHEN** the move is applied
- **THEN** the exit is 5, the message names the link, and the layer, the lease, the worktree and the link are where they were

#### Scenario: A dangling symlink at the new name
- **GIVEN** a dangling symlink at the `config.json` or the `fingerprint.json` of the new name
- **WHEN** the move is applied
- **THEN** the exit is 5 and nothing has moved
