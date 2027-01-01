## Purpose

Self-protection keeps the agent away from the files and commands that hold the locks: the Calmer home, the client hook settings, the plugin hook files, the client lifecycle, nested clients and the launch environment. These rows are fixed asks with no setting, and Codex denies them with a terminal instruction. A card never loosens them. They run wherever Calmer is configured.

## ADDED Requirements

### Requirement: A write to the policy, hook and home files asks and has no setting
A write aimed at a path of the "policy, hook and home files" row SHALL ask with the client's native confirmation, and Codex SHALL deny with a terminal instruction; the client lifecycle, nested-client and hook-wiring rows behave the same way. `git config edit`, `git config --edit` and `git config -e` SHALL ask too, because the editor that git opens can write any key.

**Decisions**: D197, D214

#### Scenario: An Edit of the hook settings asks
- **GIVEN** a configured machine and a global file with all five keys `scoped`
- **WHEN** an Edit of the client hook settings is judged on Claude, OMP and Codex
- **THEN** Claude and OMP ask and Codex denies with the terminal instruction

### Requirement: Calmer's own CLI is exempt and the agent is told to use it
Calmer's own CLI calls SHALL be exempt from the path check: they are another process and change policy only through `config set` and `--apply <preview-id>`. The skill SHALL tell the agent to use `calmer config set` and never to edit these files. Edits after a denial count as failures of the goals G1.2 and G1.3.

**Decisions**: D197

#### Scenario: config set passes the path check
- **GIVEN** the real calmer.mjs
- **WHEN** `calmer config set` is judged
- **THEN** it is exempt from the path check and its `--apply` asks through its own row

### Requirement: Self-protection runs wherever Calmer is configured and is silent on a fresh install
Self-protection SHALL run wherever Calmer is configured, in repos that are not set up as well, because otherwise an agent in such a repo could edit the global file and lift the locks that the user wrote. On a fresh install it SHALL be silent.

**Decisions**: D197, D208

#### Scenario: A repo that is not set up keeps the rule
- **GIVEN** a global file with `permissions.merge=never` and a repo that is not set up
- **WHEN** an Edit of the client hook settings is judged
- **THEN** it asks, and on a fresh install it is allowed

### Requirement: A program the matcher cannot read is a stated limit of self-protection
A program that the matcher cannot read SHALL still be able to reach the protected files; hashing the policy files is not in v2.0.0. The README SHALL state this limit.

**Decisions**: D197

#### Scenario: The limit is stated
- **GIVEN** a program that computes a protected path
- **WHEN** it runs
- **THEN** it is not seen, and the README names the limit

### Requirement: The authority gate is the role of a key
The authority-change gate SHALL be the role of a key and not a list of two keys: a write to every registry key that `decide`, `scopeFacts` or `resolve` reads, to `active`, or a move of a config layer out of its activated identity SHALL ask. Every such key SHALL carry the `permissions.` prefix, and a registry test SHALL fail a key that the decision reads without it.

**Decisions**: D451, D249

#### Scenario: A key without the prefix fails the registry test
- **GIVEN** a registry key that `decide` reads and that lacks the `permissions.` prefix
- **WHEN** the registry test runs
- **THEN** it fails

### Requirement: The client plugin lifecycle always asks
`claude plugin disable`, `uninstall` and `marketplace remove`; `omp plugin uninstall` and `disable`; `codex plugin remove`, and the install side (`claude plugin install`, `add`, `update`, `marketplace add|update`; `omp plugin install`, `upgrade`, `marketplace add|update`; `codex plugin add`, `marketplace add|upgrade`; `gh extension install` and `upgrade`) SHALL always ask; Codex denies with the terminal instruction.

**Decisions**: D214, D451

#### Scenario: An uninstall and an upgrade both ask
- **GIVEN** a configured machine
- **WHEN** `claude plugin uninstall calmer` and `omp plugin upgrade calmer` are judged
- **THEN** each asks (Codex: denies)

### Requirement: The dev-script literals match only where the marker exists
`npm run dev:omp` (it runs `omp plugin install`), alone, with `--` arguments or through `npm exec`, SHALL match the lifecycle row only in a repository that holds `openspec/pin.json`; `npm run dev:calmer` and `npm run dev:bootstrap` SHALL NOT be matched. A user's own script of the same name is left alone.

**Decisions**: D635, D320

#### Scenario: A user's script of the same name is not matched
- **GIVEN** a repo without the marker file
- **WHEN** `npm run dev:omp` is judged
- **THEN** it passes, and in the Calmer repo it asks

### Requirement: The dev and gate scripts refuse under a client
`dev:bootstrap` and the OMP install script (`dev:omp`, with or without `-- --remove`) SHALL refuse to run when a client binary is a process ancestor and print their own command for the owner's terminal, so that the rows need no list of spellings. `npm run e2e:clients` and `npm run evals` SHALL refuse the same way, start no client and exit 3, because they start real clients and the evals spend real model calls on the owner's account.

**Decisions**: D721, D740, D535, D552

#### Scenario: A gate run under a client prints the command
- **GIVEN** a stub client as a process ancestor
- **WHEN** `npm run e2e:clients` runs
- **THEN** it starts no client, prints the line of copy item 71 and its own command, and exits 3

### Requirement: Nested clients that bypass the hook layer always ask
A command that starts a client with its hooks off, moved or auto-answering SHALL always ask (Codex: deny): among others `claude --dangerously-skip-permissions`, `--permission-mode bypassPermissions|acceptEdits`, `codex --yolo`, `--dangerously-bypass-hook-trust` (a no-op on Codex 0.134.0, kept as harmless), `--dangerously-bypass-approvals-and-sandbox`, `-a never`, and a leading or `env` word `XDG_CONFIG_HOME=` (kept because git reads it). The full word list is data (next requirement).

**Decisions**: D214, D521, D548, D545

#### Scenario: A client with another HOME asks
- **GIVEN** `HOME=/tmp/h claude -p x` and `env XDG_CONFIG_HOME=/tmp/c codex exec x`
- **WHEN** the calls are judged
- **THEN** each asks (Codex: denies), because a client with another `HOME` reads its settings and hooks from there

#### Scenario: A home variable in front of git is no nested client
- **GIVEN** `HOME=/tmp/h git status`
- **WHEN** the call is judged
- **THEN** the nested-client row does not fire, because the call starts no client, and the word rule for git denies it as a `HOME` word in front of `git`

### Requirement: The nested-client row names its words as data
The nested-client row SHALL name, as data in hook-switches.json: Claude `CLAUDE_CODE_SIMPLE=`, `--setting-sources`, `--bare`, `--settings`; Codex `--disable`, `-c`, `--config`, `--ignore-user-config`, `--profile`, `CODEX_HOME=`; OMP `--no-extensions`, `--yolo`, `--auto-approve`, `--approval-mode`, `PI_CODING_AGENT_DIR=`, `PI_CONFIG_DIR=`, `OMP_PROFILE=`; and `HOME=` and `CLAUDE_CONFIG_DIR=`. Switches in files or managed policy SHALL be a stated limit in the README and `doctor`.

**Decisions**: D521, D545, D548

#### Scenario: A switch that a client reads from its command line asks
- **GIVEN** `CLAUDE_CODE_SIMPLE=1 claude -p x`, `codex --ignore-user-config exec x`, `omp --no-extensions -p x` and `CLAUDE_CONFIG_DIR=/tmp/c claude -p x` (wave-0 fixtures tests/fixtures/live/clients/claude-nested.json, codex-nested.json and omp-nested.json)
- **WHEN** the calls are judged
- **THEN** each asks (Codex: denies), because each client reads its settings and hooks from the place that the word names or turns them off

#### Scenario: A switch in a file is a stated limit
- **GIVEN** a Codex repo config that turns hooks off and an OMP `disabledExtensions` setting
- **WHEN** a nested client starts with it
- **THEN** the guard does not see it, and the README and `doctor` name the limit

### Requirement: A client launch that drops the hook layer asks
The nested-client row SHALL also match, as data in hook-switches.json, Codex `-c` and `--config` with a value that names `hooks` or `plugins`, Codex `--disable codex_hooks` and `--disable plugins`, Codex `-p`, OMP `-e`, `--extension`, `--hook` and `--trusted-extension`, and `env -i`, `env -` and `env --ignore-environment` in front of a client. Any other `-c` value and a plain `claude -p`, `codex exec` or `omp -p` SHALL stay unasked.

**Decisions**: D1296

#### Scenario: A launch that drops the hooks asks
- **GIVEN** `codex -c hooks=[] exec x`, `omp -e ./x.js -p x` and `env -i claude -p x`
- **WHEN** the calls are judged
- **THEN** each asks (Codex: denies), because the client starts without the Calmer hook or extension

#### Scenario: A launch without such a switch passes
- **GIVEN** `codex -c model=x exec y`, `env -u CLAUDECODE claude -p x` and `env -i ls`
- **WHEN** the calls are judged
- **THEN** the nested-client row does not fire

### Requirement: A client behind a user switch or a cleared environment asks
The nested-client row SHALL also match a client behind `sudo`, `doas`, `su`, `runuser` or `pkexec` in any form, behind `exec -c`, and behind `env -i`, `env -` or a variable such as `HOME=` in front of `sh -c` or a shell that reads its text from input. The `-c` text of `su` and `runuser` SHALL be read as a nested command. A user switch in front of a program that is no client SHALL stay unasked.

**Decisions**: D1334, D1296

#### Scenario: A launch under another user or after a cleared environment asks
- **GIVEN** `sudo -u other -- claude -p x`, `su other -c claude`, `runuser -u other -- codex exec x`, `exec -c omp -p x`, `env -i sh -c claude` and `HOME=/tmp/x sh -c claude`
- **WHEN** the calls are judged
- **THEN** each asks (Codex: denies), because the client starts under another user or home, or with no environment, so no hook settings load

#### Scenario: A switch in front of a program that is no client passes
- **GIVEN** `sudo ls`, `su other -c ls`, `exec -a x claude -p x` and `env -i sh -c ls`
- **WHEN** the calls are judged
- **THEN** the nested-client row does not fire

### Requirement: The three Calmer variables are denied and read by no check
The nested-clients row SHALL also match `CALMER_GUARD=`, `CALMER_SECRETS=` and `CALMER_HOME=` in front of a client, and the word rule of the global options SHALL deny them in front of any verb, so the strictest row denies. No hook, launcher or CLI check SHALL read these variables, so they are no way round a lock, and no child reads one: the parent stops the attempt.

**Decisions**: D734, D733, D530

#### Scenario: A client started with a switch word is denied
- **GIVEN** `CALMER_GUARD=off claude -p x` and `CALMER_HOME=/tmp/h omp -p x`
- **WHEN** the calls are judged
- **THEN** each is denied, a deny for a Calmer variable and an ask for `HOME=` or `XDG_CONFIG_HOME=`

### Requirement: The recorded client switches are patterns and the invisible ones are limits
Every switch that wave 0 recorded as turning a client's hooks off or answering an ask itself (wave-0 fixtures tests/fixtures/live/clients/claude-nested.json, codex-nested.json, omp-nested.json) SHALL be a pattern of the row, a `doctor` finding or a stated limit. Stated limits: a Codex repo config or managed policy that turns hooks off, OMP `disabledExtensions`, a project `extensions` list and `tools.approvalMode`, and a detached client; the output of such an `omp` is not visible to the guard.

**Decisions**: D521, D545, D534

#### Scenario: A recorded switch becomes a pattern
- **GIVEN** a switch that wave 0 records as turning a client's hooks off
- **WHEN** the row data is updated
- **THEN** the switch is a pattern of the row, a `doctor` finding or a stated limit

#### Scenario: An extension list that the guard cannot see is named as a limit
- **GIVEN** an `omp` run whose project `extensions` list or `disabledExtensions` leaves Calmer's extension out
- **WHEN** the guard judges the call
- **THEN** it sees nothing of that setting, and the README and `doctor` say that the output of such an `omp` is not visible to the guard

### Requirement: The launch environment row asks wherever Calmer is configured
`launchctl setenv`, `unsetenv` and `config` SHALL always ask (Codex: deny with the terminal instruction), because they set or remove a variable for every program that starts later (`HUSKY=0` among them). The verb SHALL be matched by its basename and `launchctl asuser <uid> launchctl …` unwrapped. The row reads no setting, so it runs in a repo that is not set up as well.

**Decisions**: D508, D509, D513

#### Scenario: A launch-wide switch asks
- **GIVEN** a repo that is not set up and a configured machine
- **WHEN** `launchctl setenv HUSKY 0` and `/bin/launchctl asuser 501 launchctl setenv X 1` are judged
- **THEN** each asks

### Requirement: A variable in front of a verb that runs hooks asks unless it is allow-listed
A leading `VAR=value` word, or one given to `env`, in front of `git commit`, `push`, `merge`, `rebase`, `pull` or `am` SHALL ask unless its name is on hook-env-allow.json (`GIT_AUTHOR_*`, `GIT_COMMITTER_*`, `TZ`, `LANG`, `LC_*`, `GIT_EDITOR`, `GIT_SEQUENCE_EDITOR`); `HUSKY` and `SKIP` stay in the hooks-off row. An allow-list costs only an ask, while a list of hook-manager names would miss the next one.

**Decisions**: D510, D511

#### Scenario: Hook-manager switches ask and others pass
- **GIVEN** `LEFTHOOK=0 git commit -m x`, `OVERCOMMIT_DISABLE=1 git commit -m x`, `TZ=UTC git commit --amend --no-edit` and `LEFTHOOK=0 git status`
- **WHEN** the calls are judged
- **THEN** the first two ask and the last two pass, because `status` runs no hook; the editor variables stay a stated limit

### Requirement: Removing a worktree itself always asks
`git worktree remove` and `git worktree move` of a leased path in any spelling, `git worktree remove -f -f`, and `rm -rf`, `rmdir`, `find -delete`, `mv`, `rsync --delete`, `trash`, `shred`, `unlink`, `chmod -R` and `chown -R` aimed at a leased worktree's root or the main checkout's root SHALL always ask. `reset --hard` and `clean -f` in the agent's own tree follow the commit answer, and `rm -rf node_modules` passes.

**Decisions**: D216, D1120, D1122

#### Scenario: The worktree root asks and a subfolder passes
- **GIVEN** a leased worktree
- **WHEN** `rm -rf <worktree root>` and `rm -rf node_modules` are judged
- **THEN** the first asks and the second passes

#### Scenario: A move and a delete by another program ask
- **GIVEN** a leased worktree at `/wt/a`
- **WHEN** `git worktree move /wt/a /tmp/c`, `git worktree remove a`, `rsync -a --delete /tmp/empty/ /wt/a/`, `trash /wt/a` and `chmod -R 000 /wt/a` are judged, then the same calls aimed at `/wt/other` and at `/wt/a/sub`
- **THEN** the first five ask and the others pass

### Requirement: A program that spells a deleter by another name asks like the deleter
`grm`, `srm`, `gmv`, `grmdir`, `gunlink`, `gshred`, `gfind`, `gchmod`, `gchown`, `gchgrp`, `rmtrash`, `gtrash` and `gio trash`, `remove`, `move` and `rename` SHALL be judged as `rm`, `mv`, `rmdir`, `unlink`, `shred`, `find`, `chmod`, `chown`, `chgrp` and `trash` are, on every client, including a `file://` operand of `gio` and a `gfind -exec` clause.

**Decisions**: D1242

#### Scenario: A renamed deleter of a leased worktree asks and a subfolder passes
- **GIVEN** a leased worktree at `/wt/a`
- **WHEN** `grm -rf /wt/a`, `gio remove file:///wt/a`, `gfind /wt/a -delete` and `gmv /wt/a /tmp/c` are judged, then `grm -rf /wt/a/sub` and `gio trash /wt/a/sub`
- **THEN** the first four ask (Codex: deny; OMP: ask with a UI, deny without one) and the last two pass

### Requirement: A folder that holds a leased worktree asks like the worktree does
`rm -r`, `rmdir`, `find -delete`, `mv` and the other programs of the requirement above, aimed at a strict ancestor of a leased worktree's root (the repo, owner and host folders, the worktrees root, the legacy root), and `git clean` that forces twice in such a folder, SHALL ask as the removal of the worktree does, for a trailing slash, `.`, `..`, a symlink or another letter case.

**Decisions**: D216, D925, D927, D995, D1040, D1041, D1042, D1122

#### Scenario: The repo folder and a spelled form ask and a sibling passes
- **GIVEN** a leased worktree at `<root>/github.com/acme/widgets/feat-x`
- **WHEN** `rm -rf <root>/github.com/acme/widgets`, `mv <root>/github.com/ /x`, `rm -rf <root>/GITHUB.com/acme/../acme` and `rm -rf <root>/github.com/acme/gadgets` are judged
- **THEN** the first three ask (Codex: deny; OMP: ask with a UI, deny without one) and the last passes

### Requirement: A removal is read by its options, and find exec by the program it runs
`rsync` SHALL be read through a table of its valued options, so a value after the destination is never the destination, and a delete option with an option outside the table makes every operand a target. `rm`, `chown`, `chgrp` and `chmod` SHALL read long options by unique prefix; an unknown or ambiguous one recurses. `find -exec`, `-execdir`, `-ok` and `-okdir` SHALL be judged as the program they run on the roots of find; an unknown program asks.

**Decisions**: D1174, D1175, D1176

#### Scenario: A value after the destination of rsync does not hide the destination
- **GIVEN** a leased worktree at `/wt/a`
- **WHEN** `rsync -a --delete /tmp/empty/ /wt/a/ --exclude foo`, `rsync -a --delete /tmp/empty/ /wt/a/ -e ssh` and `rsync -a --delete --frobnicate /tmp/empty/ /wt/a/` are judged, then `rsync -a --delete /wt/a/ /tmp/out/ --exclude foo`
- **THEN** the first three ask (Codex: deny; OMP: ask with a UI, deny without one) and the last passes

#### Scenario: A long option of rm spelled short still recurses
- **GIVEN** a leased worktree at `/wt/a`
- **WHEN** `rm --recurs -f /wt/a`, `rm --re -f /wt/a` and `rm --frobnicate -f /wt/a` are judged, then `rm -f /wt/a`
- **THEN** the first three ask and the last passes

#### Scenario: An exec action of find is judged like the program it runs
- **GIVEN** a leased worktree at `/wt/a`
- **WHEN** `find /wt/a -exec rm -rf {} +`, `find /wt/a -execdir mv {} /tmp/x \;` and `find /wt/a -exec ./clean {} \;` are judged, then `find /wt/a -exec grep x {} +` and `find /tmp -exec rm -rf {} +`
- **THEN** the first three ask and the last two pass

### Requirement: A call that changes every file of a leased worktree asks like its removal
`setfacl` and `chflags` that recurse, `git rm` of the pathspec `.` or of the root itself unless it is a dry run or keeps the files with `--cached`, and a recursive `cp` onto the root SHALL ask as the removal of the worktree does, as `chmod -R` does. The same calls aimed at a place below the root, `truncate` and a redirection pass.

**Decisions**: D216, D1303

#### Scenario: The whole root asks and a place below it passes
- **GIVEN** a leased worktree at `/wt/a`
- **WHEN** `setfacl -R -b /wt/a`, `git -C /wt/a rm -r .`, `cp -r /tmp/other /wt/a` and `gcp -rt /wt/a /tmp/other` are judged, then `setfacl -R -b /wt/a/sub`, `git -C /wt/a rm -r --cached .`, `cp -r /tmp/other /wt/a/sub`, `cp -r /wt/a /tmp/backup` and `truncate -s 0 /wt/a/file`
- **THEN** the first four ask (Codex: deny; OMP: ask with a UI, deny without one) and the last five pass

### Requirement: The main checkout is judged only for a call that runs inside the repository
The main checkout of a repository SHALL be judged as a worktree removal only for a call whose working directory is inside that repository or one of its leased worktrees, and its `.git` and `.git/worktrees` folders SHALL not be judged from any folder. The README and `calmer doctor` SHALL state both limits in the same words.

**Decisions**: D1177

#### Scenario: A call from another folder is not judged and the limit is stated
- **GIVEN** a repository with a leased worktree
- **WHEN** `rm -rf <main checkout>` from a folder outside the repository and `rm -rf <main checkout>/.git/worktrees` from inside it are judged
- **THEN** both pass, and the README, `calmer doctor` and the approved copy state both limits in the same words

### Requirement: Changing what Calmer takes a remote to have always asks
`git update-ref` of a ref under `refs/remotes` (with or without `-d`), `git fetch`, `pull` and `push` with a refspec destination under `refs/remotes` (`.` as remote too), `git config` writes to `remote.*` (legacy and subcommand forms; a `rename-section` counts by old or new name), `git remote add`, `set-url`, `rename` and `remove`, and an Edit or Write of `<gitdir>/refs/remotes/**`, `packed-refs` or `<gitdir>/config` SHALL always ask (Codex: deny).

**Decisions**: D371, D384

#### Scenario: A fake remote-tracking ref asks
- **GIVEN** a repo with a remote
- **WHEN** `git update-ref refs/remotes/origin/main <sha>` and `git remote set-url origin x` are judged
- **THEN** each asks, because a fake remote ref would hide unchecked commits from the push scan

### Requirement: The remote-ref forms are one data file with generated near misses
The forms of the remote-ref row SHALL be one data file, remote-refs.json, and the matrix test SHALL generate every near miss from it and fail when the file and the rows disagree. Near misses SHALL be `git update-ref refs/heads/<branch>` (the push row), `git config --get remote.<name>.url`, `git config get remote.<name>.url`, `git remote -v`, `git remote show`, and `git fetch` or `git pull` with no refspec.

**Decisions**: D384, D371

#### Scenario: A listed near miss passes
- **GIVEN** `git remote -v` and `git fetch`
- **WHEN** the calls are judged
- **THEN** both pass

### Requirement: A route that no remote-ref form lists is a stated limit
The push scan trusts the local remote-tracking refs, so a route that no form lists SHALL be a stated limit, and no more forms are added in v2.0.0. The residual SHALL be covered by GitHub push protection and `secrets scan`.

**Decisions**: D384, D371

#### Scenario: The limit is stated
- **GIVEN** a way to move a remote-tracking ref that no form lists
- **WHEN** it runs
- **THEN** it is a stated limit and no form is added

### Requirement: Resolving a review thread directly always asks
GraphQL `resolveReviewThread` and `unresolveReviewThread` called by the agent (`gh api graphql`) SHALL always ask, with no card and no `scoped` answer changing it; a `permissions.pr` of `never` still denies it. `calmer pr round` is the one path that closes threads without this question.

**Decisions**: D576, D234

#### Scenario: A raw resolve asks under scoped
- **GIVEN** `permissions.pr=scoped`
- **WHEN** a raw `resolveReviewThread` call is judged
- **THEN** it asks, and with `never` it is denied

### Requirement: An unreadable write body keeps the strictest configured lock
The write guard SHALL read `@file`, `--body-file`, `-F` and a heredoc body and classify them with operations.json. A body that it cannot read (a missing file, a directory, standard input, a non-regular file) SHALL keep the strictest configured lock of the row, as in the not-set-up rule, and never become the allow of an unclassified text.

**Decisions**: D451, D240

#### Scenario: A missing body file is not an allow
- **GIVEN** `permissions.pr=never` and `gh pr comment 5 --body-file missing.txt`
- **WHEN** the call is judged
- **THEN** it is denied

### Requirement: Outside code runs only through the outside check
In a repository that holds `openspec/pin.json`, `gh pr checkout` and a `git fetch`, `checkout`, `switch` or `worktree add` that names `refs/pull/*`, `pull/<n>/head`, `pull/<n>/merge` or `FETCH_HEAD` SHALL always ask: "outside code runs only through check:outside". A `git` verb outside the known list asks too, after alias resolution (`git apply`, `read-tree`); `status`, `log` and `diff` pass. Copying a pull request's text with Write is a stated limit.

**Decisions**: D456, D462

#### Scenario: A pull request ref asks and status passes
- **GIVEN** the Calmer repo
- **WHEN** `gh pr checkout 9`, `./g apply x.patch` and `git status` are judged
- **THEN** the first two ask and the third passes
