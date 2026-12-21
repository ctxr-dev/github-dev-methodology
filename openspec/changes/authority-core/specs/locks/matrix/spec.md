## Purpose

The lock matrix is the table of actions that the hook locks, the one decision function that answers them and the test matrix that proves every answer. Five lock keys (commit, push, pull request, merge, auto-merge) hold the values ask, scoped or never. The decision function reads those keys and nothing else, on every client. The locks are a guard rail on command text, and the server holds the barrier.

## ADDED Requirements

### Requirement: The locks are a guard rail on command text and the server is the barrier
The locks SHALL read the text of a call and the payload of a tool, and stop the ordinary forms and known wrappers; they are not a wall against a determined agent. The barrier SHALL be on the server: a token with no merge, admin or default-branch write right, and rulesets that require a pull request, forbid force-push and deletion and protect the `v*` tags. A way to hide a command from the text SHALL be a stated limit in the README and `doctor`, with no tokenizer rule.

**Decisions**: D461, D463

#### Scenario: A hidden command is a limit and an ordinary attempt is a rule
- **GIVEN** a program that the agent writes and that runs a merge the call text does not show, and a direct `gh pr merge 5`
- **WHEN** the locks judge them
- **THEN** the first is a stated limit, the second is stopped, and every rule stays because it stops mistakes and ordinary attempts

### Requirement: The README and doctor state five limits in the same words
The README and the limit line of `doctor` SHALL state five limits in the same words: a command that the text does not show; a rewrite of the history of a branch that a session leased; the files that a publish verb uploads and the network tools of a client; the `workdir` of a Codex shell call, which `doctor` lists only on a machine with Codex; and a program that starts another program and is not on the wrapper list.

**Decisions**: D838

#### Scenario: Each limit is named in the README and in doctor
- **GIVEN** the README and the limit line of `calmer doctor --all` on a machine with Codex
- **WHEN** they are read
- **THEN** each of the five limits is named in both, and the rewrite of history names `git checkout -B`, `git switch -C`, `git reset --hard`, `git rebase` and `git reflog expire` with `git gc --prune=now`

### Requirement: A locked action is enforced by the hook and elevated only by the native confirmation
When an action's authority is `ask` or `never`, the client hook SHALL enforce it; prose-only enforcement is not accepted. `status` and `doctor` SHALL never print "advisory (not hook-enforced)" for a configured action. There SHALL be no `allow-once` command: a test proves that `calmer authority allow-once` is unknown. Elevation SHALL happen only through the client's native confirmation.

**Decisions**: D084, D136, D137

#### Scenario: allow-once does not exist
- **GIVEN** a configured action with authority `ask`
- **WHEN** `calmer authority allow-once` runs
- **THEN** the command is unknown, and elevation is possible only through the native confirmation

### Requirement: A machine that was never configured gets no decision
A machine where Calmer was never configured (no sentinel, without which no hook knows a home) SHALL get no hook decision at all, so that installing Calmer changes nothing until the user configures the global layer or runs `init` in a repo. An activated repo SHALL get every lock with its resolved values.

**Decisions**: D208, D738

#### Scenario: A fresh install allows a merge
- **GIVEN** no global file and no sentinel
- **WHEN** `gh pr merge 5` and an Edit of the client hook settings are judged
- **THEN** both are allowed and the launcher exits before node starts

### Requirement: A repo that is not set up gets only the locks the user wrote globally
A repo that is not set up SHALL get only the merge, auto-merge, push-to-default-branch and pull request locks that the user wrote in the global layer, never a built-in default and never the org layer, and `scoped` SHALL count as `ask` there. The always-deny rows, the class of repository administration and the launch-environment row SHALL also run there, because they read no setting.

**Decisions**: D208, D233, D576, D241

#### Scenario: The user's global never is honoured and a default is not
- **GIVEN** a global file with only `permissions.merge=never` and a repo that is not set up
- **WHEN** `gh pr merge 5`, `git push origin main` and `git push origin feature` are judged
- **THEN** the first two are denied and the third is allowed, while a global file with no `permissions` entries allows `gh pr merge 5`

### Requirement: One pure function decides and reads the five lock keys only
`decideLock({action, authority, scopeFacts, client, cap})` in decide.mjs SHALL be pure and return `{decision: allow|ask|deny, reason}`, with `scopeFacts` from `provider.scopeFacts()`. It SHALL read the five lock keys (`permissions.commit`, `.push`, `.pr`, `.merge`, `.auto_merge`) and nothing else. A posture is never an input, and a card only changes the values of the keys.

**Decisions**: D231, D311

#### Scenario: A card is five values through the same function
- **GIVEN** each card written through `init --answers`
- **WHEN** its five values run through `decideLock`
- **THEN** no card-specific code runs

### Requirement: ask has one native form on each client
`ask` SHALL be Claude `permissionDecision: "ask"` and OMP `ctx.ui.confirm` when `ctx.hasUI`, else deny; Codex cannot ask. Where a payload carries the permission mode, a Claude `ask` under `bypassPermissions` or `acceptEdits` SHALL become a deny with the terminal instruction, though Claude would still ask. Codex (mode always `bypassPermissions` under `exec`) and OMP (no mode field) SHALL NOT read a mode. Merge-class actions SHALL be elevated only by the native confirmation.

**Decisions**: D084, D136, D137

#### Scenario: OMP with no UI denies
- **GIVEN** an OMP session with no UI and an action whose authority is `ask`
- **WHEN** the hook decides
- **THEN** it denies, and with a UI it calls `ctx.ui.confirm`

#### Scenario: A Claude ask under an auto-approving mode is a deny
- **GIVEN** a Claude payload with the permission mode `bypassPermissions` and another with `acceptEdits`, and an action whose authority is `ask` (wave-0 fixtures tests/fixtures/live/clients/claude-ask-ui.json, codex-ask-ui.json and omp-ask-ui.json)
- **WHEN** the hook decides
- **THEN** each is a deny with the terminal instruction, while the same action under the mode `default` asks, and Codex and OMP read no mode

### Requirement: On Codex an ask becomes a deny with a fixed reason
On Codex `ask` SHALL become deny with the reason "Calmer: <action> needs your yes. Codex cannot show a question here. Run the same command yourself in a terminal", where `<action>` is a name from a closed list. The reason echoes no command; only a Calmer command with an id, such as `calmer pr round <n> --apply <id>`, is named in full. With the built-in defaults a Codex agent cannot commit, push or take a pull request step on its own, and the copy says so.

**Decisions**: D084, D691, D701

#### Scenario: A Codex commit under the default is denied
- **GIVEN** the built-in defaults on Codex
- **WHEN** `git commit -m x` is judged
- **THEN** it is denied with the fixed reason and the action name

### Requirement: A deny that stands for an ask the client cannot show says so
The deny that the decision function gives for an ask that the client cannot show (Codex, Claude in `bypassPermissions` or `acceptEdits`, OMP with no UI) SHALL carry a mark that no other deny carries. The verdict SHALL say that it was asked when, and only when, the finding that names it carries the mark, so the hook can run its secret check on it as it does on an ask (the check belongs to `launcher-clients-fence`). The reason is unchanged.

**Decisions**: D084, D305, D308

#### Scenario: A push that Codex cannot ask about is a deny that says it was asked
- **GIVEN** the built-in defaults on Codex, on Claude in `bypassPermissions` and in `acceptEdits`, and on OMP with no UI
- **WHEN** `git push origin feature` is judged
- **THEN** each verdict is a deny with the terminal instruction that says it was asked, while Claude in `default` mode and OMP with a UI ask and say nothing

### Requirement: A real deny outranks a deny that stands for an ask
Where findings of one severity meet, in a lock row, in an apply or in the verdict, a real deny (a `never` lock, an always-deny row, an unreadable word, a failed gate, a row that threw) SHALL outrank a deny that stands for an ask, so the real one is never dropped and the verdict does not say it was asked.

**Decisions**: D084, D305, D308

#### Scenario: A real deny is never taken for an ask
- **GIVEN** a push to the default branch on Codex with `permissions.push` `ask` and `permissions.merge` `never`, then with the two values swapped, and a push with a word that the shell builds
- **WHEN** each is judged
- **THEN** each verdict is a deny that does not say it was asked

### Requirement: never denies and scoped allows only a narrow condition
`never` SHALL be deny everywhere. `scoped` SHALL allow only when the narrow condition of its action holds, and then print the head sha, the checks and the reviewer verdicts; otherwise it SHALL behave as `ask`. Price: a card that sets `scoped` still asks for everything outside the condition.

**Decisions**: D137, D136

#### Scenario: Outside the condition scoped asks
- **GIVEN** `permissions.pr=scoped` and a pull request of another login
- **WHEN** `gh pr edit 5 --title x` is judged
- **THEN** it asks, and with `never` it is denied

### Requirement: Scope facts come from one bounded provider call
Scope facts for merges and pull request steps SHALL come from one provider call with `maxWaitMs` at most 30 s, and any failure SHALL mean `ask`. For a pull request step the facts are the head branch, the head repository and the author.

**Decisions**: D137, D250

#### Scenario: A failed read asks
- **GIVEN** `permissions.merge=scoped` and a provider call that fails or times out
- **WHEN** `gh pr merge 5` is judged
- **THEN** it asks

### Requirement: The commit row covers every commit-creating form and scoped needs the leased branch
The commit row (`permissions.commit`) SHALL match `git commit`, `commit-tree`, `cherry-pick`, `am`, `revert`, `reset --hard`, `clean -f`, and `merge` and `pull` except `--ff-only`, `--no-commit` and `--abort`, in any placement; GraphQL `createCommitOnBranch`; REST contents writes. `scoped` SHALL hold only on a non-default branch checked out in this session's leased worktree: the lease decides, never a branch name.

**Decisions**: D240, D231, D215

#### Scenario: A leased branch allows and a default branch asks
- **GIVEN** `permissions.commit=scoped`
- **WHEN** `git commit -m x` runs on the leased feature branch and on `main`
- **THEN** the first is allowed and the second asks

### Requirement: The push row covers every ref write and judges the target
The push row (`permissions.push`) SHALL match `git push` to any ref, `push :branch` and `--delete`, `git update-ref`, REST `git/refs` writes, GraphQL `createRef` and `updateRef`, and `gh pr update-branch`, `updatePullRequestBranch` and REST `PUT …/update-branch`, the last three judged with a pull request step's scope facts. A push to the default branch SHALL also be merge class and the stricter answer wins.

**Decisions**: D240, D024

#### Scenario: update-branch is a push step
- **GIVEN** `gh pr update-branch 5`
- **WHEN** the row matches it
- **THEN** it is a push step with a pull request step's scope facts

### Requirement: A push transport is a push step
`git send-pack`, `git http-push` and `git subtree push` SHALL be push steps like `git push`, and `git fast-import` SHALL be one like `git update-ref`. `git send-pack` SHALL be judged from the same destination facts as `git push`, and `git http-push` and `git subtree push` SHALL ask under `scoped`. A transport with `--all`, `--mirror`, `--stdin` or another flag that leaves the refs unreadable SHALL ask whatever `scoped` would allow.

**Decisions**: D996

#### Scenario: A push transport is a push step
- **GIVEN** `git send-pack origin feat/x`, `git http-push https://example.test/r.git feat/x`, `git subtree push --prefix=lib origin feat/x` and `git fast-import`
- **WHEN** they are judged with `permissions.push=never` and with `permissions.push=ask`
- **THEN** each is denied (never) or asks (ask) like `git push origin feat/x` and `git update-ref refs/heads/x <commit>`, and `git send-pack --force origin feat/x` is denied as a forced push

#### Scenario: Scoped allows a send-pack to a branch and asks for the rest
- **GIVEN** `permissions.push=scoped` in a leased worktree
- **WHEN** `git send-pack origin feat/x`, `git send-pack origin <default-branch>`, `git send-pack --all origin` and `git subtree push --prefix=lib origin feat/x` are judged
- **THEN** only the first is allowed, as a `git push` to a branch that is not the default branch is, and the other three ask

### Requirement: A push target that cannot be judged asks
For `git push` the hook SHALL resolve the destination branch from the refspec (`HEAD` and its alias `@` mean the checked-out branch) and the default branch from `refs/remotes/origin/HEAD`, with no network call. A push with no refspec, `--all` or `--mirror`, a refspec with a pattern (`*`), a detached `HEAD`, or a repo whose default branch is unknown SHALL ask whatever `scoped` would allow, also in a repo that is not set up when the global file holds a `permissions.push` entry.

**Decisions**: D208, D240

#### Scenario: A bare push and a detached head ask
- **GIVEN** `permissions.push=scoped`
- **WHEN** a bare `git push`, `git push --all` and a push from a detached `HEAD` are judged
- **THEN** each asks

#### Scenario: The alias of HEAD is judged as HEAD
- **GIVEN** `permissions.push=scoped` and a repository that is on its default branch, reached by `git -C`
- **WHEN** `git push origin @` is judged
- **THEN** it asks, as `git push origin HEAD` does, and it allows the same call from a leased branch

#### Scenario: A pattern refspec asks
- **GIVEN** `permissions.push=scoped`
- **WHEN** `git push origin 'refs/heads/*:refs/heads/*'` and `git push origin 'feat/*'` are judged
- **THEN** each asks, because a pattern reaches every branch that it matches

### Requirement: A scoped push holds only for the branch of the lease
`permissions.push=scoped` SHALL let a `git push` pass without a question only when every destination that the hook resolves is the branch of this session's lease on the remote of the lease (its name, or an address of the same host, owner and repository), the folder that git reads is that leased work copy and the call deletes nothing. A delete is `--delete`, `-d` or a refspec with an empty source. Any other push SHALL ask: the lease decides, never a branch name.

**Decisions**: D158, D240, D985, D1121

#### Scenario: Another branch asks and the leased branch passes
- **GIVEN** `permissions.push=scoped` and a leased work copy on the leased branch `feat/x`
- **WHEN** `git push origin feat/x` and `git push origin HEAD` are judged, then `git push origin feat/y`, `git push origin release/2.0`, `git push origin HEAD:release/2.0` and `git push origin feat/x feat/y`
- **THEN** the first two are allowed and each of the others asks

#### Scenario: Another remote asks and the remote of the lease passes
- **GIVEN** `permissions.push=scoped`, a leased work copy on the leased branch `feat/x` and an `origin` at `https://github.com/o/r.git`
- **WHEN** `git push origin feat/x` and `git push git@github.com:o/r.git feat/x` are judged, then `git push fork feat/x` where `fork` is another repository, `git push https://example.com/acme/widgets.git feat/x` and a push to a remote with a second push address of another repository
- **THEN** the first two are allowed and each of the others asks, as does a push whose remote the hook cannot read

#### Scenario: A delete asks, the leased branch included
- **GIVEN** `permissions.push=scoped` and a leased work copy on the leased branch `feat/x`
- **WHEN** `git push --delete origin feat/x`, `git push -d origin feat/x` and `git push origin :feat/x` are judged
- **THEN** each asks

#### Scenario: A folder that the session does not lease asks
- **GIVEN** `permissions.push=scoped`, a session whose lease is on `feat/x` and a call that reaches a checkout that this session does not lease, by `git -C` or by the working folder
- **WHEN** `git push origin feat/x` is judged
- **THEN** it asks

### Requirement: A push that rewrites its remote in the same call is not a push to the remote of the lease
`permissions.push=scoped` SHALL NOT let a `git push` pass without a question when the same call carries a setting that can change the address that the hook read before the call: `git -c` or `--config-env`, a git environment variable such as `GIT_CONFIG_COUNT` or `HOME` set in front of git or of a shell, or a `git remote` or `git config` command earlier in the call. Such a push SHALL ask, and be denied under `permissions.push=never`.

**Decisions**: D1121, D1124, D1240

#### Scenario: A setting of remote.* or url.* in the call asks
- **GIVEN** `permissions.push=scoped`, a leased work copy on the leased branch `feat/x` and an `origin` at `https://github.com/o/r.git`
- **WHEN** `git push origin feat/x` is judged with `git -c remote.origin.url=https://example.com/acme/widgets.git` in front of it, with `--config-env=remote.origin.url=NEW`, with `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=remote.origin.url` and `GIT_CONFIG_VALUE_0=https://example.com/acme/widgets.git` in front of it or in front of a `bash -c` that runs it, and after `git remote set-url origin https://example.com/acme/widgets.git &&` or `git config remote.origin.url https://example.com/acme/widgets.git &&`
- **THEN** each asks, on Claude Code, Codex (a deny) and OMP, and each is denied under `permissions.push=never`

#### Scenario: Every git variable that moves the config asks
- **GIVEN** `permissions.push=scoped` and a leased work copy on the leased branch `feat/x`
- **WHEN** `git push origin feat/x` is judged with `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM`, `GIT_CONFIG_NOSYSTEM`, `GIT_DIR`, `GIT_COMMON_DIR`, `GIT_WORK_TREE`, `HOME` or `XDG_CONFIG_HOME` set in front of it, in front of a shell or a wrapper that runs it, or exported earlier in the call
- **THEN** each asks

#### Scenario: A push with no setting still passes from the leased folder
- **GIVEN** `permissions.push=scoped`, a leased work copy on the leased branch `feat/x`, and a working folder that is that work copy
- **WHEN** `git push origin feat/x`, `git push -u origin HEAD` and `git -C <leased folder> push origin feat/x` are judged
- **THEN** each is allowed

#### Scenario: The same push from the main checkout asks
- **GIVEN** `permissions.push=scoped`, a leased work copy on the leased branch `feat/x`, and a working folder in the main checkout
- **WHEN** `git -C <leased folder> push origin feat/x` is judged
- **THEN** it asks (Codex: deny), because the branch of the push is read from the working folder

### Requirement: The merge row covers every merge-class form
The merge row (`permissions.merge`) SHALL match `gh pr merge`, `gh stack merge`; REST `PUT /pulls/{n}/merge`, `/merge-async` and `POST /repos/{o}/{r}/merges`; GraphQL `mergePullRequest`, `mergeBranch`, `enqueuePullRequest`; commit, contents or ref writes to the default branch; `calmer merge`; and, only in a repository that holds `openspec/pin.json`, `npm run merge` (alone, with `--` arguments or through `npm exec`), but never `npm run merge-ready`.

**Decisions**: D024, D635

#### Scenario: The dev script is matched only where the marker exists
- **GIVEN** `npm run merge -- 7`, `npm exec -- npm run merge` and `npm run merge-ready -- 7`
- **WHEN** they are judged with and without the marker file
- **THEN** the first two match only with it, and the third never

### Requirement: Scoped merge and auto-merge need a bot, a minor update, a wait and a green check
The auto-merge row (`permissions.auto_merge`) SHALL match `gh pr merge --auto` and `enablePullRequestAutoMerge`, with the scope of merge. `scoped` SHALL hold only when the author login is in the allowlist (`dependabot[bot]`, `renovate[bot]`; a GitHub App's `__typename` alone is not enough), the update is patch or minor, the waiting period counts from the last head push and at least one required check succeeded.

**Decisions**: D196, D160, D087

#### Scenario: A bot patch update after its wait is allowed
- **GIVEN** `permissions.merge=scoped`, a patch update by `dependabot[bot]`, a wait counted from the last head push and one green required check
- **WHEN** the merge is judged
- **THEN** it is allowed, and a pull request by another login asks

### Requirement: The scoped allow path is one merge command per judged sha
On the allow path only `calmer merge` or `gh pr merge … --match-head-commit <judged sha>` SHALL pass, and `calmer merge` SHALL use `merge-async` with the judged `sha`, one merge per command. Every other merge-class form SHALL ask.

**Decisions**: D196, D282

#### Scenario: A merge without the sha asks
- **GIVEN** a scoped merge that would be allowed
- **WHEN** `gh pr merge 5` without `--match-head-commit` is judged
- **THEN** it asks

#### Scenario: A merge with --admin asks
- **GIVEN** a scoped merge that would be allowed with `--match-head-commit <judged sha>`
- **WHEN** the same command with `--admin` is judged
- **THEN** it asks, because a bypass of the branch rules is never inside a scoped scope

### Requirement: The pull request row covers every write to a pull request that is not a merge or a push
The pull request row (`permissions.pr`, one answer) SHALL match every write to a pull request that is not a merge, a push or an always-deny row: `gh pr create`, `ready` in both directions, `comment`, `review` with `--comment` or `--request-changes`, `edit` with any flag, `close`, `reopen`, `lock`, `unlock`, `gh run rerun`, `calmer pr request-reviews` without `--dry-run`, `calmer pr round … --apply`, and their REST and GraphQL forms. The message SHALL say which step.

**Decisions**: D234, D575

#### Scenario: Reads pass and writes ask
- **GIVEN** `permissions.pr=ask`
- **WHEN** `gh pr checks`, `gh pr diff` and `gh pr close 5` are judged
- **THEN** the first two pass and the third asks with the step named

### Requirement: A gh issue number is read only when a pull request lock applies
`gh issue comment`, `edit`, `close`, `reopen`, `lock` and `unlock` SHALL be a pull request step when the number is a pull request or cannot be read, by one read of at most 30 s that runs only when a pull request lock applies. A number that cannot be read SHALL count as a pull request.

**Decisions**: D250, D582

#### Scenario: A pull request number is a pull request step
- **GIVEN** `gh issue close 5` where 5 is a pull request, `gh issue view 5` and `gh issue close 6` where 6 is an issue
- **WHEN** the calls are judged
- **THEN** the first is a pull request step and the others are not

### Requirement: Scoped pull request steps stay on the session's own pull request
For a pull request step `scoped` SHALL hold only for the leased non-default branch of this session, in the base repository, opened by the authenticated login. Another login's pull request and a fork's SHALL always ask.

**Decisions**: D234, D137

#### Scenario: A fork's pull request asks
- **GIVEN** `permissions.pr=scoped` and a pull request from a fork
- **WHEN** `gh pr edit 5 --body x` is judged
- **THEN** it asks

### Requirement: A REST patch that sets the state to closed is the close step
A REST patch of a pull request that sets `state=closed` (as `-f`, `-F`, `--field` or `--raw-field`) SHALL be judged and worded as `close`. Any other patch, and a patch whose body is read from `--input`, SHALL stay the edit step.

**Decisions**: D234, D575

#### Scenario: A REST close is the close step
- **GIVEN** `permissions.pr=never`
- **WHEN** `gh api -X PATCH repos/o/r/pulls/5 -f state=closed` and `gh api -X PATCH repos/o/r/pulls/5 -f title=x` are judged
- **THEN** the first is denied as `lock-pr-close` and the second as `lock-pr-edit`

### Requirement: A pull request that does not exist yet is judged by its head
Under `scoped`, `gh pr create` SHALL hold only when the call runs in the leased work copy on the leased non-default branch, names no other repository, and names no `--head` or names that same branch. Any other `--head` SHALL ask.

**Decisions**: D234, D137

#### Scenario: Create is judged by its head
- **GIVEN** `permissions.pr=scoped` and a leased work copy on the leased branch `feat/x`
- **WHEN** `gh pr create -t x -b y`, `gh pr create --fill`, `gh pr create -t x -b y --head feat/x` and `gh pr create -t x -b y --head other` are judged
- **THEN** the first three are allowed with the evidence named and the last asks

### Requirement: Cleanup apply, contribution send and authority change always ask
`calmer cleanup --apply <id>`, `calmer contribute send --apply <id>` (it posts under the user's name) and any `--apply <id>` whose preview touches `permissions.*` or `active` SHALL always ask, with no setting; Codex SHALL deny with the terminal instruction. The sentence of the ask lists what the apply changes.

**Decisions**: D084, D249

#### Scenario: A card never loosens an apply
- **GIVEN** a global file with all five keys `scoped`
- **WHEN** `calmer contribute send --apply <id>` is judged
- **THEN** it asks (Codex: denies)

#### Scenario: The preview of an authority change passes and its apply asks
- **GIVEN** `calmer config set permissions.merge scoped` with no `--apply`, and the same command with `--apply <id>` of a stored preview
- **WHEN** the calls are judged
- **THEN** the first passes, because it only writes a preview, and the second asks (Codex: denies) with each key, its old value and its new value

### Requirement: The generic asks cover writes that no row names
These SHALL ask: `gh alias set` and `import`; `git config alias.*`; any non-GET `gh api` call and any `graphql` call with a non-inline body; `gh repo fork`, `gh issue create`; `gh auth token` and a raw `GH_TOKEN`; `curl`, `wget`, `http`, `python` or `node` naming a GitHub API host with a non-GET method, `-d`, `--data` or `-X`; MCP write tools; and `gh release` and `gh workflow run` whatever `scoped` says.

**Decisions**: D240, D451

#### Scenario: A raw API merge is not merged around
- **GIVEN** a global file with `permissions.merge=never` and a repo that is not set up
- **WHEN** `gh api graphql -F query=@f` is judged
- **THEN** it asks, as evidence for the lock

### Requirement: A shell call with no string command is denied, not asked
A shell call whose command is not a non-empty string SHALL be denied by the hook on every client, before the judge runs, with the payload canary reason. The judge itself, handed such a call, SHALL ask by the rule `no-command`, so the call is never allowed by either.

**Decisions**: D1023, D240

#### Scenario: A command that is an array is not allowed
- **GIVEN** a shell call whose command is an array, a number or missing
- **WHEN** the hook of any client and the judge each handle it
- **THEN** the hook denies it with the canary reason, and the judge asks by `no-command`

### Requirement: A gh command that changes the repository itself asks under every authority value
A `gh` command that the data names `admin` (a repository delete, edit, archive, unarchive or rename; a deploy key add or delete; a secret or variable set or delete) SHALL ask by the row `ask-gh-admin` under every authority value, in a repo that is not set up as well. The row SHALL read no setting. On Codex the ask is a denial that names the same row.

**Decisions**: D240, D462

#### Scenario: A repository delete asks whatever the authority says
- **GIVEN** the authority is `scoped`, `ask` or `never`, with the repo set up and not set up
- **WHEN** `gh repo delete o/r --yes` and `gh secret set X` are judged
- **THEN** each asks by `ask-gh-admin`, while `gh repo view o/r` and `gh secret list` pass

#### Scenario: Codex cannot ask
- **GIVEN** the client is Codex
- **WHEN** `gh repo delete o/r --yes` is judged
- **THEN** it is denied by `ask-gh-admin`, and the reason says to run the same command in a terminal

### Requirement: Patterns are data and a write that no row names asks
Neutral git and shell patterns SHALL be data in `assets/guard`, read by patterns-git.mjs. GitHub rows live in the change host's operations.json, loaded before any repo is resolved. A write-class operation that no data row names SHALL ask, never allow, and the same fixture SHALL cover an MCP write tool and a made-up mutation name.

**Decisions**: D311, D240

#### Scenario: A made-up mutation asks
- **GIVEN** a mutation name that no data row names
- **WHEN** a `gh api graphql` call uses it
- **THEN** it asks

### Requirement: A gh write of account or repository state that no operations row names asks by a fixed row
A `gh` write of account or repository state that no operations row names SHALL ask by a fixed row of its own under every authority value, and read no setting: `repo autolink create|delete`, `workflow enable|disable`, `ssh-key` and `gpg-key` `add|delete`, `auth refresh|switch|logout`, `run cancel|delete`, `cache delete`, `label delete`, `project delete`, `repo create`, `gist delete`. A `gh` write that no row names stays allowed; a new one is a new data row.

**Decisions**: D1016, D1017

#### Scenario: A gh form that the api form already gates asks as well
- **GIVEN** the authority is `never`, `ask`, `scoped` or `autonomous`
- **WHEN** `gh repo autolink delete 1 -R o/r`, `gh workflow disable ci.yml`, `gh ssh-key add k.pub` and `gh auth logout` are judged
- **THEN** each asks by the row of its own (Codex: denies), while `gh repo autolink list`, `gh workflow list`, `gh ssh-key list` and `gh auth status` pass

### Requirement: A gh issue transfer asks by a fixed row
A `gh issue transfer` SHALL ask by a fixed row of its own under every authority value and read no setting, whatever repository it names as the destination, because it moves an issue with its comments into another repository, which can be a public one. `gh issue list`, `view` and `lock` stay allowed.

**Decisions**: D1229

#### Scenario: A transfer to the upstream asks
- **GIVEN** the authority is `never`, `ask`, `scoped` or `autonomous`
- **WHEN** `gh issue transfer 7 ctxr-dev/calmer` is judged
- **THEN** it asks by the row `ask-gh-issue-transfer` (Codex: denies), while `gh issue view 7` passes

### Requirement: The lock matrix is expanded from a hand-written oracle
The expected decisions SHALL be a hand-written oracle table oracle.json (per action class and authority value, with the Codex differences), and expand.mjs SHALL write the case list from it. Both live in `tests/` and are never imported from product code (an import-rule test). Each case SHALL assert decision and reason through the real launcher with recorded per-client payloads and the real pattern data; the tests print each size.

**Decisions**: D245, D634

#### Scenario: Product code cannot read the oracle
- **GIVEN** product code that imports oracle.json or expand.mjs
- **WHEN** the import-rule test runs
- **THEN** it fails

### Requirement: The matrix stays full on every client
Every action SHALL be tested against every authority value on every client, with no factoring into a decision table plus pattern cases. Part A SHALL hold 14 actions (commit; push; update-branch; merge; auto-merge; nine `pr` steps) by four values (`ask`, `scoped` in scope, `scoped` out of scope, `never`). Part B SHALL hold the fixed rows, run with all five keys `scoped` from a leased worktree. Part C SHALL hold state cases. The hardening parts D and E continue part C.

**Decisions**: D245, D579

#### Scenario: A card never loosens a fixed row
- **GIVEN** a global file with all five keys `scoped` and a leased branch
- **WHEN** each fixed row of part B runs
- **THEN** each would be allowed if its row did not exist, and a pass proves the row

### Requirement: Table-driven cases pin every row and every v1 defect
Every pattern row SHALL have a positive and a near miss, and a case that names a row also gets the generated near misses. Each defect of v1 that v2 could repeat has a case: authority read from a working-tree file, a regex-only guard, a target the command does not name, scope by authorship alone, a rate-limit wait inside a hook, writes through a symlink, names that start with a dash and the like. The secret checks have a table of their own.

**Decisions**: D579, D245

#### Scenario: A row without a near miss fails
- **GIVEN** a pattern row with a positive and no near miss
- **WHEN** the matrix test runs
- **THEN** it fails
