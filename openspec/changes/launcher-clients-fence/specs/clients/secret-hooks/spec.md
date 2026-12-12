## Purpose

The secret hooks of Calmer in the Claude hooks, the OMP extension and the Codex hooks: the wiring of the outbound guard, the write guard, the push scan and the masking of tool results, with the inline wrapper of the locks, their own switch and their stated limits. The scanning engine belongs to the secrets capabilities; these requirements wire it.

## ADDED Requirements

### Requirement: Secret hooks: the outbound guard runs on send-class calls

The hook SHALL call the outbound guard on every send-class call, expanding `$NAME` and `${NAME}` against the hook's own environment and reading `@file` and `--body-file` operands before it scans. An anchored hit is denied; a contextual-only hit, a command substitution and an unresolved variable ask on Claude and OMP and are denied on Codex. An error, a timeout or corrupt data is denied, except that `git commit` and `git tag` fall back to the core rules.

**Decisions**: D308

#### Scenario: A contextual hit asks on Claude and denies on Codex
- **GIVEN** a send-class call with a contextual-only hit
- **WHEN** Claude and Codex judge it
- **THEN** Claude asks and Codex denies

### Requirement: Secret hooks: the write guard protects the credential on disk

The write guard SHALL deny a Write, Edit or MultiEdit that adds a Calmer mask token that is new compared with the file on disk and with the edit's `old_string`. An Edit of a file that already holds a token passes, a Write of a new file that holds one asks, and a shell or interpreter write that holds one asks.

**Decisions**: D318

#### Scenario: A read-then-write-back is denied
- **GIVEN** a file whose masked text the model has seen
- **WHEN** the model writes that text back with a mask token
- **THEN** the write guard denies the write

#### Scenario: An edit next to an existing token passes
- **GIVEN** a fixture file that already holds a token
- **WHEN** an Edit changes another line
- **THEN** the write guard allows it

### Requirement: Secret hooks: the push scan is wired into the hook

For a push the hook SHALL read the cleared record of exactly this push first and otherwise call the push scan on every commit within the deadline, keeping no per-commit cache; with no key file it reads no record and never creates the key. It allows the push only when a cleared record exists or the whole range is clean.

**Decisions**: D383, D425

#### Scenario: A cleared record allows the push
- **GIVEN** a cleared record for exactly this push
- **WHEN** the hook judges `git push`
- **THEN** it allows the push without a new scan

### Requirement: Secret hooks: the push scan finds a push wherever the authority finds it

The hook SHALL find the pushes of a shell command with the unwrapping that the authority layer uses for the locks, so a push under `env`, `timeout`, `command`, `sudo`, `nohup`, `xargs`, `eval`, `bash -c`, a `find -exec` clause, a path to git, a variable assignment, a git alias or `git -C <dir>` is scanned in its own repository. A command that names a push and cannot be unwrapped SHALL be denied with the reason that asks the owner to run a plain `git push`.

**Decisions**: D416, D425, D457

#### Scenario: A wrapped push with a token
- **GIVEN** a set-up repository, any lock at `ask` or `scoped`, and a commit to push that adds a token
- **WHEN** the hook judges `env git push origin HEAD`, `timeout 60 git push`, `bash -c 'git push'`, `sudo git push`, `find . -exec git push origin HEAD \;`, `git push origin @` or `git -C . push`
- **THEN** the hook denies with the secret reason, as for a plain `git push`

#### Scenario: A push that cannot be unwrapped
- **GIVEN** a command that names a push under more wrappers than the unwrapping reads
- **WHEN** the hook judges it
- **THEN** the hook denies with the reason that asks the owner to run a plain `git push`

### Requirement: Secret hooks: the push scan covers send-pack and a repository with no work tree

The hook SHALL scan `git send-pack` as a push. A push that runs in a bare repository or inside a git folder, where the repository has no work tree, SHALL be scanned in that repository, with its git folder as the root; only a folder that holds no repository SHALL be left to git.

**Decisions**: D962, D963

#### Scenario: A push from a bare repository or from a git folder
- **GIVEN** a bare repository, or the `.git` folder of a repository, whose commits to push add a token
- **WHEN** the hook judges `git push` run in that folder
- **THEN** the hook denies with the secret reason, as for a push from a work tree

#### Scenario: A send-pack with a token
- **GIVEN** a set-up repository and a branch other than the current one that adds a token
- **WHEN** the hook judges `git send-pack origin`
- **THEN** the hook denies with the secret reason

### Requirement: Secret hooks: a secret deny outranks a lock that only asks, or whose ask the client cannot show

When a lock asks, or denies only because the client cannot show its ask (Codex, Claude in `bypassPermissions` or `acceptEdits`, OMP with no UI), the hook SHALL still run the write guard and the push scan, unless the `secrets` switch is active, and a deny of theirs SHALL be the answer. A lock that denies for its own reason SHALL stand and no secret hook SHALL run after it; an ask of the secret hooks SHALL NOT replace the lock's ask.

**Decisions**: D305, D308

#### Scenario: A push with a token while the lock asks
- **GIVEN** a set-up repository, `permissions.push` at `ask` and a commit to push that adds a token
- **WHEN** Claude or OMP judges `git push`
- **THEN** the hook denies with the secret reason after it has written the block record, and does not ask the question of the lock

#### Scenario: A push with a token that the client cannot ask about
- **GIVEN** the same repository and commit
- **WHEN** Codex, Claude in `bypassPermissions` or in `acceptEdits`, or OMP with no UI judges `git push`
- **THEN** the hook denies with the secret reason after it has written the block record, and does not answer with the terminal instruction of the lock

#### Scenario: A lock that denies stands
- **GIVEN** `permissions.push` at `never` and the same commit
- **WHEN** the hook judges `git push` on any client, including the clients that cannot ask
- **THEN** the answer is the deny of the lock with its own reason

### Requirement: Secret hooks: a deny that stands for an ask is read from the verdict and printed plain

The hook SHALL learn that a deny stands for an ask from the `asked` mark of the verdict (`authority-core`), and the answer that it prints SHALL hold a decision and a reason and nothing else.

**Decisions**: D305, D308

#### Scenario: A push with no token that the client cannot ask about
- **GIVEN** the same repository and a commit that adds no token
- **WHEN** Codex, Claude in `bypassPermissions` or in `acceptEdits`, or OMP with no UI judges `git push`
- **THEN** the answer is the deny of the lock with its terminal instruction, and it holds a decision and a reason and nothing else

### Requirement: Secret hooks: a push that cannot be checked is denied

A push that the deadline cuts, in which one file's part of a commit's diff is over 10 MB, whose merge holds a combined part that prints `Binary files differ`, or that git cannot read SHALL be denied on every client, after the hook has written the push record, with the fixed reason that names `calmer secrets scan <id>`. The hook streams git's output and stops git as soon as a part passes the cap.

**Decisions**: D412, D416, D425

#### Scenario: A late scan is a deny
- **GIVEN** a push whose scan has not finished at the deadline
- **WHEN** the hook answers
- **THEN** it denies with "too large to check here: run `calmer secrets scan <id>`" and the record exists

### Requirement: Secret hooks: the block record comes before the answer

When node denies or asks for a secret it SHALL write the block record before it prints the answer line. A failed write of the record keeps the deny, replaces the `calmer secrets allow <id>` line with `calmer doctor`, and writes the time to the failure file; the record is written by a temporary file and a rename, without fsync and inside the deadline.

**Decisions**: D340, D356

#### Scenario: A read-only state folder keeps the deny
- **GIVEN** a read-only state folder
- **WHEN** a send is denied for a secret
- **THEN** the deny stands, its reason names `calmer doctor` and carries no id

### Requirement: Secret hooks: the result hook masks every tool result

Node SHALL run on every tool result with no shell prefilter and mask every text part in chunks of 256 KB that overlap by 16 KB, so that a secret that straddles a chunk boundary is found. Claude `PostToolUse` replaces the result through `updatedToolOutput` and OMP `tool_result` through its content and its `details`; an image, a binary or a structured part passes untouched and the structure is kept.

**Decisions**: D309, D319, D325, D334, D697, D722

#### Scenario: A key across a chunk boundary is masked
- **GIVEN** an RSA PEM block that crosses a chunk boundary
- **WHEN** the result hook runs
- **THEN** the model sees the block masked

#### Scenario: OMP details are masked with the content
- **GIVEN** an OMP result whose `details` and content both hold a token (wave-0 fixture tests/fixtures/live/clients/omp-masking.json)
- **WHEN** the result hook runs
- **THEN** the handler replaces both, and the model sees neither token

#### Scenario: A result of an unknown shape is recorded by name
- **GIVEN** a Claude or OMP result whose shape the masker does not know, with a token in a value and in a key
- **WHEN** the result hook runs
- **THEN** the handler masks every string, adds one to the count and the latest 50 records of `state/mask-unknown.<client>` with the tool name and the key names, and the file holds neither a token nor a value

#### Scenario: A record that cannot be written does not stop the masking
- **GIVEN** a state folder that cannot be written
- **WHEN** the result hook meets a result of an unknown shape
- **THEN** the handler still returns the masked result, because the record is a diagnostic and not a failure

### Requirement: Secret hooks: a result is masked as the client delivered it

The input-size limit of about 24 MB applies to PreToolUse only; the result hook SHALL treat a result as the client delivered it and mask all of it. When the deadline ends the pass, it SHALL cut back to a whitespace boundary and before any unmatched `-----BEGIN`, and replace the rest with a notice. After it has answered it SHALL keep reading standard input to the end without parsing it.

**Decisions**: D340, D345, D666

#### Scenario: A result cut by the client is masked as delivered
- **GIVEN** a Claude Bash result that the client cut to 30,000 characters and a Claude MCP result of up to 10 MB, each holding a token (wave-0 fixture tests/fixtures/live/clients/claude-masking.json)
- **WHEN** the result hook runs
- **THEN** it applies no 24 MB limit and the model sees both results masked

#### Scenario: A pass cut by the deadline ends at a boundary
- **GIVEN** a result that the masking pass cannot finish by the deadline
- **WHEN** the result hook answers
- **THEN** it cuts back to a whitespace boundary and before any unmatched `-----BEGIN`, shows a notice for the rest and answers inside its `timeout`

### Requirement: Secret hooks: the failed-call event uses the same handler

The failed-call handler SHALL serve OMP `tool_result`, which replaces content, `details` and `isError`, and stamp `post`, so that a failed call never leaves a `pre` without a `post`. Claude `PostToolUseFailure` accepts only `additionalContext` and Codex has no failed-call event, so there the output of a failed call SHALL reach the model as it is, a stated limit in the README and `doctor`; the release SHALL NOT wait for it.

**Decisions**: D345, D347, D700

#### Scenario: A rejected push that echoes a token is masked on OMP
- **GIVEN** a failed `git push` on OMP whose error echoes a URL with a token (wave-0 fixture tests/fixtures/live/clients/omp-masking.json)
- **WHEN** the failed-call handler runs
- **THEN** the model sees the URL with the token masked and `post` is stamped

#### Scenario: A failed call on Claude and Codex is not masked
- **GIVEN** a failed `git push` on Claude or Codex whose error echoes a URL with a token (wave-0 fixtures tests/fixtures/live/clients/claude-masking.json and tests/fixtures/live/clients/codex-masking.json)
- **WHEN** the failed call reaches the model
- **THEN** the output is as the client gives it, and the README and `doctor` have stated that limit

### Requirement: Secret hooks: the result entries have no fallback

The wrapper of a result entry SHALL hold no payload and have no fallback, pass its standard input on, and use its own `timeout` of 60 s. If the result hook itself fails the client shows the result as it is, which is a stated limit, and the `doctor` canary covers the result hook.

**Decisions**: D334, D696

#### Scenario: A killed result hook shows the result
- **GIVEN** a result hook that crashes
- **WHEN** a tool result arrives
- **THEN** the client shows it unmasked and `doctor` later reports a stale `post`

### Requirement: Secret hooks: reasons carry a label, a count and a position only

The reasons of the outbound guard, the write guard and the push scan SHALL hold the rule's label from the dataset, a count, a length and a line number, and nothing of the call, not even a masked preview; the preview lives in the block record and in the output of `calmer secrets scan`.

**Decisions**: D351, D691, D701

#### Scenario: A reason names no value
- **GIVEN** a denied send of a token
- **WHEN** the reason is printed
- **THEN** it holds the rule label and a position and not the token or its preview

### Requirement: Secret hooks: their own switch

The secret hooks SHALL have their own switch, the `secrets` entry of `<home>/state/switch.json`, which `calmer secrets off` writes and `calmer config guard off` leaves alone. The hooks read it by the end-time rule of the locks, and the session banner and `doctor` print it while it is active.

**Decisions**: D547, D739

#### Scenario: Guard off keeps the secret hooks on
- **GIVEN** `calmer config guard off` was run
- **WHEN** a send holds a token
- **THEN** the outbound guard still denies it

### Requirement: Secret hooks: the send scan stays on while the guard is off

While the guard switch is off and the secrets switch is on, the PreToolUse hook SHALL judge each call with the send-only decision of the authority core and leave the locks, the fence and the protected paths off: a send of a secret, a command that cannot be read and a script that sends one SHALL be denied on Claude Code, Codex and OMP, and no lock row SHALL ask. A plain `git push` to a recorded fork SHALL stay denied. While the secrets switch is off the hook SHALL run no send scan.

**Decisions**: D547, D739, D857

#### Scenario: A send of a token is denied while the guard is off
- **GIVEN** the guard switch is off and the secrets switch is on
- **WHEN** a call sends a token with `gh issue comment`, `gh pr comment`, `curl -d` or a commit message
- **THEN** the hook denies it with the reason of the outbound scan on every client

#### Scenario: A command that cannot be read is denied while the guard is off
- **GIVEN** the guard switch is off and the secrets switch is on
- **WHEN** a call runs `$GIT push`, `bash -c "$CMD"` or a script that cannot be read
- **THEN** the hook denies it as a send that cannot be checked

#### Scenario: A plain push to a recorded fork is denied while the guard is off
- **GIVEN** the guard switch is off, the secrets switch is on and a fork of the account recorded in the remotes record
- **WHEN** a call runs `git push fork HEAD` or `git push <url of the fork> HEAD` from a second clone of the fork
- **THEN** the hook denies it on every client with the reason that names `calmer contribute send --apply`, and a fact that cannot be read denies too; the contribution rule for a plain `git push` stays on in this mode

#### Scenario: A clean call and a locked call run while the guard is off
- **GIVEN** the guard switch is off and the secrets switch is on
- **WHEN** a call holds no secret, such as `gh pr comment 1 --body hi`, `git status` or `gh pr merge 5`
- **THEN** the hook allows it and no lock row asks

#### Scenario: Both switches off allow every call
- **GIVEN** both switches are off
- **WHEN** a call holds a token
- **THEN** the hook allows it

### Requirement: Secret hooks: Codex masks no result

On Codex the hooks SHALL mask no result: `updatedToolOutput` and `updatedMCPToolOutput` are ignored by Codex 0.134.0, so shell, patch and MCP results reach the model as they are, and the README and `doctor` say so. Locks and the push scan still work on Codex, and the release does not wait for the masking.

**Decisions**: D309, D450, D752

#### Scenario: A shell result on Codex is not masked
- **GIVEN** a Codex shell result that holds a token (wave-0 fixture tests/fixtures/live/clients/codex-masking.json)
- **WHEN** it reaches the model
- **THEN** it is unmasked and `doctor` has stated that limit

#### Scenario: An MCP result on Codex is not masked either
- **GIVEN** a Codex MCP result that holds a token
- **WHEN** it reaches the model
- **THEN** it is unmasked and `doctor` has stated that limit

### Requirement: Secret hooks: the client keeps an unmasked copy of a large result

The README and `doctor` SHALL state that a client keeps an unmasked copy of a large result on disk (Claude tool-results files, OMP session artifacts and `details`), that a secret in the part of a long output that the client cut stays in that copy, and that the model reads it only through a masked Read result. The OMP handler SHALL replace `details` too.

**Decisions**: D309, D347

#### Scenario: The copy of a cut output is stated
- **GIVEN** a Claude Bash output that the client cut and saved in full (wave-0 fixture tests/fixtures/live/clients/claude-masking.json)
- **WHEN** a secret lies in the cut part
- **THEN** the full copy on disk holds it, the model sees it only through a masked Read result, and the README and `doctor` have stated that limit

### Requirement: Secret hooks: a text to the upstream of a contribution is checked for private strings

A text that a Bash or MCP call sends to the upstream repository while a `contrib/<id>` record exists SHALL be checked for private strings, and a hit SHALL be denied under every permission value on every client without reading the switch. The target is read from `-R`, `--repo`, `GH_REPO`, a URL, a REST path or the `owner` and `repo` of an MCP call; a target that cannot be mapped counts as the upstream, and a call with no target is judged by the remotes of the working directory.

**Decisions**: D729, D472

#### Scenario: A private name in a comment to the upstream is denied
- **GIVEN** a `contrib/<id>` record and `gh issue comment 7 -R ctxr-dev/calmer` with a body that holds the name of one of the user's repositories
- **WHEN** the call reaches PreToolUse under `ask`, `scoped` or `never`
- **THEN** it is denied, and the reason names no string

#### Scenario: A text to another repository is not checked
- **GIVEN** the same record and the same body sent with `-R` to a repository of the user
- **WHEN** the call reaches PreToolUse
- **THEN** this check does not stop it

#### Scenario: Without a record nothing is checked
- **GIVEN** no `contrib/<id>` record
- **WHEN** the same call reaches PreToolUse
- **THEN** this check does not stop it

### Requirement: Secret hooks: the check of a send to the upstream reads the call once for all its pieces

The check of the upstream target SHALL read the text of a call once and keep the repositories it names and the words of the send without their text flags for every further piece of the same call, so that the steps of a send grow with its length and a call of the text limit with many flags gets a decision before the hang guard of the hook.

**Decisions**: D1199

#### Scenario: A gh call of the text limit with many flags gets a decision
- **GIVEN** a `gh api` call of 64 KiB with about 9,300 `-f a=b` flags and every lock set to `never`
- **WHEN** the call reaches the hook process of Claude Code, Codex or OMP
- **THEN** the hook answers with a decision before its hang guard, and no client gets a timeout

#### Scenario: The pieces of one call share one reading
- **GIVEN** a `gh api` call with 400 `-f` flags
- **WHEN** the check of the upstream target runs for 20 text pieces of it
- **THEN** it reads the words of the call about as often as it does for the first piece
