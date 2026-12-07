## Purpose

The allowlist lets a person, and only a person, let one specific value through, and the scan records let a refused push be checked and cleared later. This capability holds the YES flow of `calmer secrets allow`, the salted-HMAC entries, the key file, the block and push records, the scan epoch, `calmer secrets scan <id>`, the `secrets off` switch command and the Secrets line of `doctor`.

## ADDED Requirements

### Requirement: Allow needs a terminal, the word YES and a recorded block id

`calmer secrets allow <id>` SHALL need a terminal on standard input and output, the typed word YES and an id from a block record that node wrote before it printed its answer; the id of a push record SHALL fail with "unknown id". The only bypass SHALL be an explicit YES for a specific value, never implicit and never by the agent alone.

**Decisions**: D302, D305, D376

#### Scenario: No terminal

- **GIVEN** a standard input that is not a terminal
- **WHEN** `secrets allow <id>` runs
- **THEN** it refuses and adds no entry

#### Scenario: A push-record id

- **GIVEN** the id of a push record
- **WHEN** `secrets allow <id>` runs
- **THEN** it fails with "unknown id"

### Requirement: Allow refuses under a client ancestor

`secrets allow` SHALL refuse when `clientAncestor()` of `plugins/calmer/skills/calmer/scripts/core/exec.mjs` finds `claude`, `codex` or `omp` among the process's ancestors; this is a hint and not a barrier, because a daemonised child escapes it, and the README SHALL say so.

**Decisions**: D305, D547

#### Scenario: Run under a client

- **GIVEN** a client binary among the ancestors
- **WHEN** `secrets allow <id>` runs
- **THEN** it prints the refusal text of copy.json and adds nothing

### Requirement: An entry is a salted HMAC and never holds the value

An entry SHALL be `{id, salt, mac, rule, repo, file, createdAt, expiresAt}` with `mac = HMAC-SHA256(key, salt || rule || 0x00 || value)`, copied from the block record so that `allow` never sees the value; it SHALL last 30 days by default and 365 at most, in secrets-allow.json with mode 0600 and `entries` only.

**Decisions**: D305, D308

#### Scenario: Expiry bounds

- **GIVEN** a request for 400 days
- **WHEN** the entry is made
- **THEN** it lasts 365 days at most, and no file holds the plain value

### Requirement: An entry covers one value in one file of one repository

An entry SHALL cover one value in one file of one repository: a push that adds the value to that file SHALL pass while the entry holds, and any other send class, posted text included, SHALL treat the value as a hit.

**Decisions**: D305

#### Scenario: Allowed in a file, sent in a comment

- **GIVEN** an allowlisted value for docker-compose.dev.yml
- **WHEN** the value appears in a `gh pr comment` body
- **THEN** the send is denied

### Requirement: The push scan and secrets scan apply the allowlist of the home

The push scan of the hook and `calmer secrets scan <id>` SHALL read `<home>/secrets-allow.json` and `<home>/secrets.key` on every run and let a hit pass only when an unexpired entry covers its rule, value, repository and file. An allowlist that cannot be read (a missing key, a file that is missing, damaged or of another version) and an entry with a wrong MAC SHALL allow nothing.

**Decisions**: D305, D383

#### Scenario: A refused push passes in its own file only

- **GIVEN** a push that was denied for a value in `<repo>/config/dev.env` and an entry made from its block record
- **WHEN** the same push is judged again, and then the value is pushed in `<repo>/docs/notes.md`
- **THEN** the first passes and the second is denied

#### Scenario: An unreadable allowlist allows nothing

- **GIVEN** an entry whose file is then damaged, whose MAC is wrong, or whose key is gone
- **WHEN** the push is judged
- **THEN** it is denied

### Requirement: The key is made at the first record the hook writes

`secrets.key` (32 random bytes, mode 0600) SHALL be created at the first record that the hook writes, a block record or a push record, whichever comes first, by writing a temporary file and `link()`ing it into place so that a process that gets EEXIST reads the winner's finished file; it SHALL NOT be created at install or init, and a hook that only reads SHALL NOT create it. Without the key every entry is inert and `doctor` says so.

**Decisions**: D368, D383, D629

#### Scenario: Two creators

- **GIVEN** two hooks that create the key at once
- **WHEN** the second gets EEXIST
- **THEN** it reads the finished file and never an empty one

### Requirement: The agent can add nothing to the allowlist

The hook SHALL never write secrets-allow.json; an agent command that runs `secrets allow` in any form and any write to `secrets.key` or secrets-allow.json SHALL be an always-deny row of the authority table, and a file that the agent writes into another folder SHALL be read by no check that applies a send.

**Decisions**: D305, D311

#### Scenario: An agent runs allow

- **GIVEN** an agent call `calmer secrets allow 7f3a`
- **WHEN** the hook judges it
- **THEN** the call is denied with the terminal instruction

### Requirement: A denied hit writes a block record before the answer

A denied hit SHALL write `state/scan/block/<id>.json` with `{v, id, rule, repo, file, salt, mac, preview, at}` by a temporary file and a rename before the hook answers, so that the id in the reason exists; a failed write SHALL keep the deny and the reason SHALL name `calmer doctor` in place of `calmer secrets allow <id>`; records SHALL be deleted after 30 days.

**Decisions**: D438, D714

#### Scenario: A read-only state folder

- **GIVEN** a state folder that cannot be written
- **WHEN** a hit is denied
- **THEN** the deny stands, no half file is left and the reason names `calmer doctor`

### Requirement: A push record is one file with a content-addressed id

A push record SHALL be `state/scan/push/<id>.json` with `{v, id, repo, tips, remote, epoch, cleared, at, mac}`, written by a temporary file and a rename with `cleared: false`; it stores commit ids and the remote name, and no ref name and no URL. The `id` SHALL be the first 16 hex characters of the SHA-256 of the repository identity, the sorted tips, the remote name, the push URL identity, the sorted tips of `refs/remotes/<target>/*` and the epoch.

**Decisions**: D376, D389, D705, D719

#### Scenario: The same push refused twice

- **GIVEN** a refused push and the same push again
- **WHEN** the record is written
- **THEN** both get the same id, and a changed tip, remote, repository or epoch gives another

### Requirement: The record MAC covers its fields and the hook compares them

The `mac` SHALL be the HMAC under `secrets.key` over `id`, `repo`, `tips`, `remote`, `epoch` and `cleared`, and not over `at` or `v`; the hook SHALL recompute the id from its own resolved push and compare `repo`, `tips`, `remote` and `epoch` with the record's, so that a record copied under another name is not read. Records over 30 days old SHALL be deleted when a new one is written.

**Decisions**: D425, D438

#### Scenario: A record under another push's name

- **GIVEN** a cleared record copied to another push's file name
- **WHEN** the hook looks for a cleared record
- **THEN** the fields do not hash to the id and the record is not read

### Requirement: The scan epoch says which scan a record vouches for

The `scanEpoch` SHALL be the plugin version, a digest of the bytes of every file under `core/secrets` taken in path order with no path text, time, exempt list or import walk, the dataset digest that the loader took, the exact-layer HMAC, the active-allowlist digest and the engine set; the version SHALL never be typed.

**Decisions**: D410, D425, D400

#### Scenario: A masker file is edited

- **GIVEN** a copy of the tree with an edit in a file at the top of `core/secrets`, in a subfolder or in a dataset shard
- **WHEN** the epoch is computed
- **THEN** each gives another epoch, and a copy of the plugin in another folder gives the same one

### Requirement: The active-allowlist digest covers ids and expiry times in any order

The active-allowlist digest SHALL cover the ids and expiry times of the entries that have not expired, sorted, so that an expiry or an unrelated allow changes the epoch once and the push is scanned again; a commit whose only hits are allowlisted SHALL pass while its entry holds and a commit with an un-allowed hit SHALL never be clean.

**Decisions**: D367, D380

#### Scenario: Allow, scan, expire, rescan

- **GIVEN** an allowlisted hit that then expires
- **WHEN** the push is checked again
- **THEN** the epoch differs and the push is denied

### Requirement: Exact values for scans come from files only

The exact-layer HMAC and the values of the push scan and of `calmer secrets scan` SHALL come from the `.env` files, the key files, `secrets.key` itself and a fixed list of credential file names, never from the process environment, so that the verdict is a function of the epoch; a value that exists only in the environment is still masked in output and still checked by the outbound send.

**Decisions**: D369, D379, D706, D438

#### Scenario: Two environments

- **GIVEN** the real hook and the real CLI with different environments
- **WHEN** each computes the epoch
- **THEN** both give the same epoch

### Requirement: Scan by id computes the range itself

`calmer secrets scan <id>` SHALL be the only form; it SHALL compute the range from the record's `tips` and `remote` each time, trust no stored range, check the MAC, treat a wrong MAC and an unknown id alike, and refuse a record whose `repo` is not the current repository's or whose `scanEpoch` differs from its own, with a sentence that names `calmer doctor`.

**Decisions**: D366, D382, D388, D719

#### Scenario: A record with edited tips

- **GIVEN** a record whose `tips` were edited
- **WHEN** `secrets scan <id>` runs
- **THEN** it scans exactly those tips and clears nothing under any other id

### Requirement: Scan has no deadline and clears only a clean whole range

`calmer secrets scan <id>` SHALL have no deadline and no cap, read merge commits with `-m` where the combined part is binary, set `cleared: true` under a new HMAC only when the whole range is clean, and exit 1 with the `calmer:` error of copy item 31 when git cannot read the range, clearing nothing; a kill in the middle SHALL leave the record uncleared.

**Decisions**: D425, D708, D710, D416

#### Scenario: A kill in the middle

- **GIVEN** a scan killed half way
- **WHEN** the record is read
- **THEN** it is still `cleared: false` and a second run scans the whole range

### Requirement: Scan output is capped and holds no value

`calmer secrets scan` SHALL list at most 50 hits and then "N more", each as commit, file and line, rule and a masked preview of at most 120 characters, never a value; run by the agent it is a tool result that passes through the mask, which leaves an already masked preview unchanged.

**Decisions**: D372, D704

#### Scenario: Eighty hits

- **GIVEN** a commit with 80 seeded hits
- **WHEN** the scan runs
- **THEN** it prints 50 hits and "30 more", and the output holds no value, no base64 and no last 4 characters

### Requirement: A ref name is checked, then cut, then escaped

refname.mjs SHALL run the masker on the full ref name first and print the label `<ref>` with no number when the masker would change it; any other name SHALL be printed as `heads/<first 40 characters>` (the ref without `"refs/"`, the part after its first slash cut at 40 characters and ended with `...` when cut, after the check), with every character that text-classes.mjs refuses as a `\u` escape.

**Decisions**: D392, D398, D672

#### Scenario: A 100-character token-shaped branch

- **GIVEN** a branch whose first 40 characters match no rule alone
- **WHEN** a hit in it is printed
- **THEN** it prints as `<ref>` and the output holds no part of the token

### Requirement: The remote identity is kept under an HMAC

`init` and every scan SHALL write `state/scan/remotes/<repo-id>.json`, one HMAC'd file that maps each remote to its push URL identity; a missing entry, a changed push URL identity and an entry with a wrong HMAC SHALL get the bare-URL rule, so that `git remote set-url` in a repository that never had a refused push is still scanned over the whole history.

**Decisions**: D457, D856

#### Scenario: A changed remote

- **GIVEN** a repository whose pushes were always clean and a `git remote set-url origin <other>`
- **WHEN** the next push is checked
- **THEN** the whole history is scanned and an old seeded secret is denied

#### Scenario: A remote written in another case is the same remote

- **GIVEN** a remote recorded as `https://github.com/Alex/Calmer.git`
- **WHEN** the same remote is read as `git@github.com:alex/calmer.git`
- **THEN** both have one identity, lower case in host, owner and repository, and the entry is known, not changed

### Requirement: The records are machine file kinds with integrity fields

The sink file secrets-controls.json SHALL list the push record and the block record as `machine` file kinds, each with a `v` field; the `id`, `tips`, `epoch`, `cleared` and `mac` of the first and the `id`, `salt` and `mac` of the second SHALL be `integrity: true`, and the folder lies in the protected home, so that an agent write asks.

**Decisions**: D376, D438

#### Scenario: A record write by the sink

- **GIVEN** a push record
- **WHEN** `fs-atomic` writes it
- **THEN** no integrity field is masked or changed

### Requirement: secrets off is a terminal-only switch

`calmer secrets off [--for <duration>]` SHALL run in a terminal, refuse under a client ancestor, write the `secrets` end time of the switch file (default 1 hour, 24 hours at most, `30m` or `2h` forms), and switch off only the outbound guard, the push scan, the write guard and the result masking; the checks that the CLI runs itself SHALL never read the switch.

**Decisions**: D547

#### Scenario: A longer value

- **GIVEN** `--for 30h`
- **WHEN** the command runs
- **THEN** it is refused with copy item 76 and writes nothing

### Requirement: doctor shows the Secrets line

The Secrets line of `doctor` SHALL show the date and age of the pattern list (over 120 days is a loud warning that denies nothing), whether the `secrets` switch is active and until when, a missing `secrets.key`, and the allowed entries with id, rule, repo, file and days left.

**Decisions**: D314, D305

#### Scenario: One active entry

- **GIVEN** an entry with 12 days left
- **WHEN** `doctor` runs
- **THEN** the Secrets line lists its id, rule, repo, file and 12 days

### Requirement: The record HMAC stops stray writes and not the agent

The HMAC of a record and the key SHALL guard against stale, corrupt and stray writes only: an agent that runs as the user can read the 0600 key and the commit ids of other repositories' pushes in `<home>/state/scan/push/`, and a forged record can only select another range; the README SHALL say so, and the protected-path ask of the authority table stops a forged cleared record.

**Decisions**: D368, D390

#### Scenario: A forged cleared record

- **GIVEN** a cleared record that an agent forged for another range
- **WHEN** `secrets scan <id>` runs
- **THEN** it computes the range itself, so the forgery selects only another range
