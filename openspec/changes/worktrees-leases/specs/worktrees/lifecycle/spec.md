## Purpose

Each parallel agent works in its own worktree, claimed before git touches the disk. This capability defines how `work` and `release` create and give up a worktree, where worktrees live, what `list` shows, how Calmer stays apart from the clients' own worktrees, and the copy list. It works with git alone: evidence and claims from a provider are optional.

## ADDED Requirements

### Requirement: Work claims before git and adds one locked worktree

`work` SHALL claim the lease first and only then run one `git worktree add --lock --reason "calmer key=<key>"`. It SHALL work with git alone, without a tracker. When the session already holds the key and its worktree exists, `work` SHALL write no record and SHALL print the same context pack, built from the `--brief-file` when one is given, after the lease and worktree lines.

**Decisions**: D068, D062, D169, D828

#### Scenario: The claim comes before the worktree
- **GIVEN** a key and a repository
- **WHEN** `work` runs
- **THEN** the lease record exists before the git call, and the worktree is locked with the reason `calmer key=<key>`

#### Scenario: A lost claim creates no worktree
- **GIVEN** a key whose claim another process wins
- **WHEN** `work` runs
- **THEN** it creates no worktree and writes no record

#### Scenario: A held key prints the context pack again
- **GIVEN** a key that the session already holds and a context pack provider
- **WHEN** `work` runs again, with or without `--brief-file`
- **THEN** no record is written, and the pack lines follow the lease and worktree lines, built from the brief path that was given

### Requirement: There is one branch per key

`work` SHALL reuse the key's branch and refuse a second branch for the same key. A squash-merged key SHALL never be resurrected, also after state cleanup has removed the older records of its chain, and a `-2` suffix is required. A new key MAY use the name of a pruned branch. A branch held by another tool SHALL be named in the message instead of git's raw error.

**Decisions**: D063, D175, D1045

#### Scenario: A second branch for one key is refused
- **GIVEN** a key that already has a branch
- **WHEN** `work` asks for a different branch for it
- **THEN** it refuses and names the existing branch

#### Scenario: A branch held by another tool is named
- **GIVEN** a branch that is checked out in a worktree of another tool
- **WHEN** `work` needs that branch
- **THEN** the message names the other tool's worktree and not git's raw error

### Requirement: Release writes its epoch first and unlocks only Calmer locks

`release` SHALL write its epoch first and then unlock the worktree, and it SHALL unlock only a lock whose reason starts with `calmer`. A foreign lock SHALL never be touched.

**Decisions**: D062, D068

#### Scenario: A foreign lock stays
- **GIVEN** a worktree locked with a reason that does not start with `calmer`
- **WHEN** `release` runs for it
- **THEN** the lock is unchanged

### Requirement: Worktrees add creates a worktree under the worktrees root

`worktrees add` SHALL create a worktree at `<root>/<host>/<owner>/<repo>/<folder>/` under the worktrees root of the Calmer home: the folder recorded as `worktrees.root`, or `worktrees/` inside the home while none is recorded. The folder SHALL be named by the branch with `/` replaced by `-`, or by the key in own-rules mode. Calmer SHALL NOT redirect the clients' own worktree bases.

**Decisions**: D076, D288, D608, D177, D852

#### Scenario: A branch with a slash gets a flat folder
- **GIVEN** the branch `feat/v2`
- **WHEN** `worktrees add` runs
- **THEN** the folder is named `feat-v2` under the repository's worktrees folder

#### Scenario: A recorded root holds the worktree
- **GIVEN** `worktrees.root` records `/Users/u/Calmer/worktrees` and the branch `fix/12-null` of `github.com/ctxr-dev/calmer`
- **WHEN** `worktrees add` runs
- **THEN** the worktree is `/Users/u/Calmer/worktrees/github.com/ctxr-dev/calmer/fix-12-null` and the Calmer home holds only its lease

#### Scenario: A home without a recorded root keeps its worktrees folder
- **GIVEN** a Calmer home whose `config.json` records no `worktrees.root`
- **WHEN** `worktrees add` runs
- **THEN** the worktree is under `worktrees/` in the home

### Requirement: Doctor fails a worktrees root that overlaps the Calmer home

`doctor` SHALL fail when the worktrees root in use is the Calmer home, lies inside it or holds it, comparing real paths, so a link into the home does not hide the overlap. The `worktrees/` folder of the home itself and a folder beside the home SHALL stay ok. The line SHALL name the root, the home and the command that sets another folder.

**Decisions**: D895

#### Scenario: A root inside the home fails
- **GIVEN** `worktrees.root` records a folder inside the Calmer home
- **WHEN** `doctor` runs
- **THEN** the worktrees root line fails and names that folder, the home and `calmer config set --scope global worktrees.root <absolute folder>`

#### Scenario: The legacy folder of the home stays ok
- **GIVEN** `worktrees.root` records the `worktrees/` folder of the Calmer home
- **WHEN** `doctor` runs
- **THEN** the worktrees root line is ok

### Requirement: List is derived from the chains

`worktrees list` SHALL be derived from the lease chains. It SHALL also show untracked worktrees and the remote-only PRs of mine. A provider's list API SHALL be authoritative, and search SHALL be used only for crash reconciliation.

**Decisions**: D067, D060

#### Scenario: A remote-only PR is listed
- **GIVEN** an open PR of mine whose branch has no local worktree
- **WHEN** `worktrees list` runs
- **THEN** the PR is listed as remote-only

### Requirement: The foreign-worktree table lists what Calmer holds no lease for

The foreign-worktree table SHALL hold every worktree that git has registered and Calmer holds no lease for, wherever it is. It SHALL also hold the unregistered directories under the roots `.claude/worktrees`, `$CODEX_HOME/worktrees` and `~/.omp/wt`, which are in the data file `plugins/calmer/skills/calmer/assets/foreign-roots.json`, and under no other root. Each row SHALL show its owner and size.

**Decisions**: D076, D443

#### Scenario: An unregistered client folder is listed
- **GIVEN** a directory under the Codex worktrees root that git has not registered
- **WHEN** `worktrees list` runs
- **THEN** the directory is a foreign row with its owner and size

### Requirement: Client-native worktrees are never leased or cleaned

A worktree that a client made itself SHALL never be leased, SHALL be listed as foreign and SHALL never be touched by cleanup. `adopt` SHALL refuse a worktree under one of the client roots of the foreign-worktree table, by its key, its branch or `--path`, with no lease written and no lock set.

**Decisions**: D076, D439, D1119

#### Scenario: Cleanup skips a client worktree
- **GIVEN** a client-native worktree whose branch is merged
- **WHEN** cleanup computes its candidates
- **THEN** the worktree is not a candidate

#### Scenario: Adopt refuses a client worktree
- **GIVEN** a client-native worktree whose branch is merged
- **WHEN** `adopt` names it by its key or by `--path`
- **THEN** adopt exits 1 and writes no lease and no lock
- **AND** cleanup lists no candidate for it and removes nothing

### Requirement: Evidence and claims are optional capabilities with a git-only default

The worktree code SHALL take PR-merged evidence and issue claims from optional provider capabilities. Its default SHALL be git only: `git merge-tree` evidence and no claim..

**Decisions**: D036, D169

#### Scenario: No provider means merge-tree evidence
- **GIVEN** a profile with no tracker and no change host
- **WHEN** the merged evidence of a branch is computed
- **THEN** it comes from `git merge-tree` and no claim is made

### Requirement: Work claims the tracker issue before it writes the lease

When the profile has a work-item store and the key is an issue number, `work` SHALL claim that issue before it writes the lease or runs git. A refused claim SHALL stop `work` with exit 3 and leave no lease, no worktree and no assignee. When no client runs the command, the blocker rule is advisory.

**Decisions**: D013, D036, D169

#### Scenario: A blocked issue stops work
- **GIVEN** a tracker issue with an open blocker
- **WHEN** `work` runs with its number
- **THEN** it exits 3 and names the blocker, and no lease, worktree or assignee exists

#### Scenario: A human is warned, not stopped
- **GIVEN** a tracker issue with an open blocker and a command that no client runs
- **WHEN** `work` runs with its number
- **THEN** a warning line names the blocker, the issue is claimed and `work` goes on

#### Scenario: A free issue is claimed first
- **GIVEN** a tracker issue without open blockers
- **WHEN** `work` runs with its number
- **THEN** the issue is assigned to the login before the lease record and the worktree exist

#### Scenario: Git-only keys skip the claim
- **GIVEN** a profile with no tracker, a key that is not an issue number, or `claim.mode` set to `none`
- **WHEN** `work` runs
- **THEN** the tracker is not called

#### Scenario: A held key is not claimed again
- **GIVEN** a key that the session already holds
- **WHEN** `work` runs again
- **THEN** the issue is not claimed a second time

### Requirement: The claim mode decides what work does about another holder

When the issue already has an assignee other than the login, `claim.mode` `warn` SHALL claim it and print one warning, and `stop` SHALL stop `work` with exit 4 before any write and name the holder. `work <key> --confirm` SHALL take the issue after the owner agreed.

**Decisions**: D013, D036

#### Scenario: Warn claims and warns
- **GIVEN** `claim.mode` `warn` and an issue that another login holds
- **WHEN** `work` runs with its number
- **THEN** the issue is claimed too, one warning names the holder and `work` goes on

#### Scenario: Stop asks first
- **GIVEN** `claim.mode` `stop` and an issue that another login holds
- **WHEN** `work` runs with its number
- **THEN** it exits 4, names the holder, and no assignee, lease or worktree changes

#### Scenario: Confirm takes it
- **GIVEN** the stop refusal above
- **WHEN** the owner agrees and `work` runs again with `--confirm`
- **THEN** the issue is claimed, the warning names the holder and `work` goes on

### Requirement: The copy list copies and never links

A new worktree SHALL receive the files of `worktrees.copy_list` and of a read-only `.worktreeinclude`. The copy SHALL be a copy and never a symlink, SHALL refuse `..`, SHALL never overwrite and SHALL copy `.env` only when it is listed. The setup command is not part of v2.0.0.

**Decisions**: D110

#### Scenario: A path with dotdot is refused
- **GIVEN** a copy list entry `../secret.txt`
- **WHEN** a worktree is created
- **THEN** the entry is refused and nothing outside the repository is copied

#### Scenario: An existing file is never overwritten
- **GIVEN** a listed file that already exists in the new worktree
- **WHEN** the copy runs
- **THEN** the file keeps its content

### Requirement: Doctor warns when a client root points at the Calmer root

`doctor` SHALL warn when `OMP_WORKTREE_DIR`, the `base` of the `worktree:` block in the `config.yml` of the OMP agent folder, or the Codex worktree root (`worktrees` in `CODEX_HOME`, else in `.codex` of the account folder) is the Calmer root, lies inside it or holds it, because OMP `clear` deletes unknown directories as orphans. The ok line SHALL name the two values read and say that the OMP project settings are not read.

**Decisions**: D076, D1048, D1049

#### Scenario: An OMP base inside the Calmer root is reported
- **GIVEN** `OMP_WORKTREE_DIR` set to the Calmer worktrees folder
- **WHEN** `doctor` runs
- **THEN** it warns and names the variable

#### Scenario: The OMP base in config.yml is reported
- **GIVEN** a `config.yml` in the OMP agent folder whose `worktree:` block has `base` set to the Calmer worktrees folder
- **WHEN** `doctor` runs
- **THEN** it warns and names `worktree.base`

#### Scenario: A CODEX_HOME that holds the Calmer root is reported
- **GIVEN** `CODEX_HOME` set to the Calmer home
- **WHEN** `doctor` runs
- **THEN** it warns and names the Codex worktree root

#### Scenario: A clean result says what was not read
- **GIVEN** no client root that points at the Calmer root
- **WHEN** `doctor` runs
- **THEN** the ok line names the OMP base and the Codex root that it read and says that the OMP project settings are not read

### Requirement: Doctor prints exact per-repo client snippets and never edits client config

`doctor` SHALL print exact per-repo snippets for the Claude `additionalDirectories` and the Codex `writable_roots`, SHALL never print the whole worktrees root, and SHALL never edit client config.

**Decisions**: D076, D197

#### Scenario: The snippet names one repository
- **GIVEN** a repository with Calmer worktrees
- **WHEN** `doctor` prints the Codex snippet
- **THEN** the `writable_roots` entry names that repository's worktrees folder and not the whole worktrees root, and no client file changed

### Requirement: A Calmer-locked worktree survives every sweep

A worktree that carries the Calmer lock SHALL survive `git worktree prune` and each client's own cleanup run in an isolated config dir. A client with no runnable cleanup entry point SHALL be recorded "not run" and never green.

**Decisions**: D062, D076, D890

#### Scenario: A client with no cleanup entry point is not green
- **GIVEN** a client that has no runnable cleanup command
- **WHEN** the sweep-survival test runs
- **THEN** the result for that client is "not run"

### Requirement: A repository rename moves its Calmer worktrees

`moveRepositoryWork` SHALL move each registered worktree under the old identity's folder to the new identity's folder with `git worktree move -f -f`, which keeps the lock and its reason. It SHALL do so only when the lock reason is `calmer key=<key>` or there is no lock, and SHALL read the reason again right before each move.

**Decisions**: D222, D062

#### Scenario: A held lease and its locked worktree follow a rename
- **GIVEN** a held work item whose worktree carries `calmer key=ABC-123`, and a repository renamed on its remote
- **WHEN** `moveRepositoryWork` runs from the old to the new identity
- **THEN** the worktree is under the new folder and still locked with the same reason

### Requirement: A repository rename moves its lease chains

`moveRepositoryWork` SHALL write each chain of the old identity under the new identity from the newest record to the oldest through the exclusive create seam, rewrite the `path` of each record under the old worktree folder, keep every other field, and then remove the old files and the empty folder. A stopped move SHALL run again to the same result.

**Decisions**: D222, D305

#### Scenario: A released chain follows its worktree
- **GIVEN** a released work item with three records
- **WHEN** `moveRepositoryWork` runs
- **THEN** the new identity holds the same three files with the new path and the old chain folder is gone

### Requirement: A repository move checks everything before it changes anything

`moveRepositoryWork` SHALL exit 5 before any change when a worktree is locked with any other reason, when a chain head is `creating` or `pruning`, when the new identity already holds a different chain for a key, or when the path that a worktree would move to already exists, a dangling link included. It SHALL read the worktree list of git again after each move and, when the worktree is not at exactly the planned path, move it back, exit 1 and write no lease path.

**Decisions**: D222, D062, D1178, D1179

#### Scenario: A worktree locked by someone else stops the whole move
- **GIVEN** a worktree under the old folder locked with the reason `keep me`
- **WHEN** `moveRepositoryWork` runs
- **THEN** it exits 5 naming the path, and no worktree, no chain and no folder has changed

#### Scenario: An existing folder at the new path stops the whole move
- **GIVEN** two worktrees under the old folder and an existing folder, empty or not, at the new path of the second one
- **WHEN** `moveRepositoryWork` runs
- **THEN** it exits 5 naming that path, and no worktree, no chain and no folder has changed

#### Scenario: A worktree that git nested is put back
- **GIVEN** a folder that appears at the new path of a worktree after the check, so that git moves the worktree below it
- **WHEN** `moveRepositoryWork` runs
- **THEN** it exits 1, the worktree is back at its old path and no lease path was written

### Requirement: A repository move run outside its repository moves nothing

`moveRepositoryWork` SHALL exit 5 before any change when a leased worktree folder of the moving repository exists but the worktree list that git gives for the working folder does not name it, because a move run outside the repository would move the lease records and leave the worktree. A leased folder that no longer exists SHALL NOT stop the move.

**Decisions**: D1251

#### Scenario: A move run from a folder that is not the repository
- **GIVEN** a leased worktree under the old folder and a working folder that is not inside that repository
- **WHEN** `moveRepositoryWork` runs
- **THEN** it exits 5 naming the worktree, and no worktree, no chain and no folder has changed

#### Scenario: A leased folder that is gone needs no repository
- **GIVEN** a held lease whose worktree folder no longer exists and a working folder that is not inside the repository
- **WHEN** `moveRepositoryWork` runs
- **THEN** the lease chain moves and the move exits 0

### Requirement: A name that starts with a dash is refused

A branch or worktree name that starts with `-` SHALL be refused by refname.mjs, and every git call that takes a name SHALL pass `--` or `--end-of-options` before it.

**Decisions**: D452

#### Scenario: An option-shaped name creates nothing

- **GIVEN** the names `-b`, `--detach` and `-fexec`
- **WHEN** `work` is asked to create a worktree for each
- **THEN** each is refused and no worktree is created

### Requirement: Work renders its branch name from the naming rules

`work` SHALL build a new branch name with the naming engine from `naming.branch`, the key, the `--type` value, and a title taken from `--title` or else from the tracker issue. A name that another key already holds SHALL get the next numeric suffix. A pattern that needs a value the command cannot supply SHALL stop with the usage exit, name `--title`, `--type` and `--branch`, and write no lease. The key shape SHALL come from `naming.key_pattern`.

**Decisions**: D807

#### Scenario: The branch comes from the title

- **GIVEN** the key `ABC-123` and the title `Fix login`
- **WHEN** `work` runs without `--branch`
- **THEN** the branch is `ABC-123-fix-login`, and `ABC-123-fix-login-2` when another key holds that name

#### Scenario: A missing value stops before any lease

- **GIVEN** a branch pattern that needs a title and no title anywhere
- **WHEN** `work` runs
- **THEN** it exits with the usage code, says to give `--title` or `--type` or to name the branch, and writes no lease record

### Requirement: Work applies the readiness mode before it claims

`work` SHALL apply `readiness.mode` to the tracker issue, or to the first 64 KB of the `--brief-file` text, before any claim or lease record. `block` SHALL refuse with the not-ready exit and the failing points. `ask` SHALL stop with the needs-user exit until `--confirm`. `warn` SHALL start and print the failing points before the lease lines. An epic SHALL NOT be scored.

**Decisions**: D808

#### Scenario: Block refuses a weak issue

- **GIVEN** `readiness.mode` is `block` and an issue that scores 7
- **WHEN** `work` runs
- **THEN** it exits with the not-ready code, prints the score and the failing points, and writes no lease record

#### Scenario: Warn starts and lists the points

- **GIVEN** `readiness.mode` is `warn` and an issue that scores 7
- **WHEN** `work` runs
- **THEN** it starts, prints the failing points before the lease lines, and writes the lease

### Requirement: A branch name that holds two keys needs the user

`worktrees add` and `adopt` SHALL find the key in a branch name with the naming parser and SHALL stop with the needs-user exit when the name holds two keys. `worktrees add` SHALL take `--key` to say which one. `list` SHALL alert on a held lease whose pull request is merged or closed or whose issue is closed, and SHALL list my open pull requests that have no local worktree.

**Decisions**: D809

#### Scenario: Two keys in one name

- **GIVEN** the branch name `ABC-1-and-ABC-2-fix`
- **WHEN** `worktrees add` or `adopt` runs without `--key`
- **THEN** it exits with the needs-user code, names both keys, and writes no lease record

#### Scenario: A merged pull request still holds a lease

- **GIVEN** a held lease whose pull request is merged
- **WHEN** `list` runs
- **THEN** the table carries an alert that names the key and the pull request

### Requirement: A failed read of my pull requests never fails the list

`list` SHALL read the provider only for the remote-only rows. When that read fails, for example because the settings layer is damaged, `list` SHALL still print every other row, leave the remote-only rows empty, and add one alert that names the cause.

**Decisions**: D889

#### Scenario: A damaged settings layer is an alert and not a failure

- **GIVEN** a repository whose settings layer is not valid JSON
- **WHEN** `list` runs
- **THEN** the table prints, the remote-only rows are empty, and one alert says that the remote-only pull requests of mine could not be listed and why

### Requirement: A repository move forgets the git entry of a leased worktree whose folder is gone

After every check has passed and before the first worktree moves, `config move` SHALL run `git worktree remove` for each worktree under the old folder whose folder does not exist, with `-f -f` only when the entry is locked, then move the worktrees that exist and the lease chains. A gone worktree that another tool locked SHALL stop the move with exit 5 before any change.

**Decisions**: D1315

#### Scenario: A held lease whose folder was deleted by hand
- **GIVEN** two leased worktrees under the old folder and the folder of one deleted by hand, so that git still lists it locked by Calmer
- **WHEN** the move is applied
- **THEN** both lease chains move to the new identity, the worktree that exists moves, git lists no worktree under the old folder, and a later `work` for the gone key makes its folder under the new folder

#### Scenario: A released lease whose folder is gone
- **GIVEN** a released lease whose folder is gone and that git lists as prunable
- **WHEN** the move is applied
- **THEN** both chains move and git lists no worktree under the old folder

#### Scenario: A gone worktree locked by another tool
- **GIVEN** a gone worktree under the old folder that another tool locked
- **WHEN** the move is applied
- **THEN** the exit is 5, the message says that it is locked by something other than calmer, and no worktree and no chain has moved

### Requirement: A move names a leftover folder that git does not list

When the folder of a leased worktree exists but the worktree list of git does not name it, `config move` run inside the repository SHALL say that the folder exists, is not a worktree of this repository, and is to be removed or renamed. Run outside the repository it SHALL keep asking for a run from inside the repository.

**Decisions**: D1315

#### Scenario: A leftover folder met from inside the repository
- **GIVEN** a leased folder that git does not list and that holds a file
- **WHEN** the move is applied from inside the repository
- **THEN** the exit is 5, the message names the folder and says to remove or rename it, and it does not ask for a run from inside the repository

### Requirement: The doctor names a recorded worktrees root that is not an absolute folder

`doctor` SHALL warn, naming the recorded value, the legacy folder in use and the `config set` command, when `worktrees.root` in the Calmer home config is not an absolute folder. `config set` SHALL refuse such a value at write time and store nothing, so the record can only come from an edit of the file by hand.

**Decisions**: D1316

#### Scenario: A recorded relative or tilde root
- **GIVEN** a Calmer home config that records `Calmer/worktrees` or `~/Calmer/worktrees`
- **WHEN** `doctor` runs
- **THEN** it warns that the root is not an absolute folder, names the legacy folder in use, and does not say that no root is recorded

#### Scenario: A terminal sets a relative root
- **GIVEN** a terminal and no client above it
- **WHEN** `config set --scope global worktrees.root Calmer/worktrees` runs
- **THEN** it exits with the usage error and nothing is stored

### Requirement: A repository move works from inside a worktree of the repository

`config move --apply` SHALL give the same result when it runs from the main checkout, from a folder inside it or from inside any worktree of the repository, including one that the move relocates. Its git calls run from the common git folder of the repository, and its move and forget commands name that folder with `--git-dir`, so neither a relocated working folder nor `safe.bareRepository=explicit` on a bare repository makes one of them fail or leaves a half move.

**Decisions**: D1354

#### Scenario: A move applied from inside a worktree that moves
- **GIVEN** two leased worktrees under the old name and a preview made in the repository
- **WHEN** the move is applied with the working folder inside one of the two worktrees
- **THEN** the exit is 0, both worktrees and both lease chains are under the new name, and git lists both there

#### Scenario: A bare repository that git does not discover on its own
- **GIVEN** a bare repository with leased worktrees under the old name and `safe.bareRepository=explicit`
- **WHEN** the move is applied with the working folder inside one of the worktrees
- **THEN** the exit is 0, the worktrees and the lease chains are under the new name, and git has forgotten a listed worktree whose folder is gone

### Requirement: A move refuses a listed worktree folder that is not linked to git

When git lists a worktree whose folder exists but does not lead back to the entry that names it (no `.git` file, a `.git` file that leads nowhere, to another worktree or to another clone), `config move` SHALL stop in its checks with exit 5, name the folder and move nothing. A relative git link SHALL be read against the folder of the entry. The same preview SHALL finish once the folder is restored or removed.

**Decisions**: D1354

#### Scenario: A listed folder that lost its git link
- **GIVEN** a leased worktree that git lists and whose `.git` file was deleted
- **WHEN** the move is applied
- **THEN** the exit is 5, the message names the folder, and no worktree, no lease chain and no layer has moved

#### Scenario: A worktree that git links by relative paths
- **GIVEN** leased worktrees of a repository with `worktree.useRelativePaths=true`, repaired so that both links are relative
- **WHEN** the move is applied
- **THEN** the exit is 0 and every worktree and lease chain is under the new name

#### Scenario: The same preview after the folder is removed
- **GIVEN** the refusal above and the broken folder removed
- **WHEN** the same preview is applied again
- **THEN** the exit is 0 and every lease chain and the remaining worktrees are under the new name

### Requirement: A move finds the worktrees of the old name as the disk spells it

`config move` SHALL find the worktrees folder of the old name the way the layer lookup finds its folder: an old name typed in another letter case than the folder on disk moves the layer, the leases and every worktree, and the folder of the new name stays lower case.

**Decisions**: D1356

#### Scenario: An old name typed with capitals
- **GIVEN** a repository whose layer, leases and worktrees sit under lower-case names and a move typed as `github.com/Acme/Widgets`
- **WHEN** the move is planned and applied
- **THEN** the exit is 0 and the layer, the lease chains and the worktrees are under the new lower-case name
