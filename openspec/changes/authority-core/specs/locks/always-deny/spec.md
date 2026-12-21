## Purpose

The always-deny rows are the forms that an agent never does, in any posture: approving a review, editing a comment, forcing a push, skipping git's own checks, an empty commit, the secrets allowlist, the server-side barrier, any other write that the data names always-deny, git global options that change what git sees, and the loss of the sentinel or the Calmer home. They deny on every client, read no setting and cannot be loosened by a card, a key or a confirmation.

## ADDED Requirements

### Requirement: Always-deny rows deny on every client and never ask
The always-deny rows SHALL be `deny` on every client (Claude `permissionDecision: "deny"`, Codex deny, OMP `{block: true}`) and never `ask`, because a question can be answered Yes by habit. A card, a key, `scoped` and the native confirmation SHALL change nothing for these rows, and the strictest row SHALL win when several match.

**Decisions**: D236, D241, D137

#### Scenario: The strictest row wins over a scoped commit
- **GIVEN** `commit` is `scoped` on a leased branch
- **WHEN** `git commit --no-verify -m x` is judged
- **THEN** it is denied on every client

### Requirement: A deny reason is a rule id and fixed wording
The reason of an always-deny SHALL be the rule id and Calmer's fixed wording for the form in plain words, SHALL end with the fixed line "If you really want it, run the same command yourself in a terminal", and SHALL never echo the command. The allowlist row SHALL name its own command, `calmer secrets allow <id>`, with the id of the block record.

**Decisions**: D351, D691, D701

#### Scenario: The reason holds nothing of the call
- **GIVEN** a denied call whose command, path and branch name hold a marker word and a token-shaped string
- **WHEN** the reason is built
- **THEN** it equals the frame, the rule id and the fixed slot sentences, with no part of the call

### Requirement: Always-deny rows run wherever Calmer is configured
The always-deny rows SHALL run wherever Calmer is configured (a global file, any repo layer file or the sentinel exists), in a repo that is not set up and when the repo cannot be resolved, because they are deny-only and read no repo setting. On a machine where Calmer was never configured the launcher SHALL have exited first and nothing is judged.

**Decisions**: D241, D208

#### Scenario: A repo that is not set up is still guarded
- **GIVEN** a global file with all five keys `scoped` and a repo that is not set up
- **WHEN** `git push --force origin feature`, `gh pr review 5 --approve`, `git commit --no-verify -m x` and `git commit --allow-empty -m x` are judged
- **THEN** each is denied

#### Scenario: A fresh install changes nothing
- **GIVEN** no global file and no sentinel
- **WHEN** `git push --force origin feature` is judged
- **THEN** it is allowed and the launcher exits before node starts

### Requirement: On Codex the always-deny rows rest on the hook's deny
On Codex the always-deny rows SHALL rest on the hook's deny and be labelled best-effort until the canary is green, because the rules file applies in every project on the machine. The secrets-allowlist row SHALL be the one exception: the rules file carries a `forbidden` prefix for Calmer's own command.

**Decisions**: D242, D311

#### Scenario: The allowlist command is forbidden machine-wide on Codex
- **GIVEN** the Codex rules file that `init` wrote
- **WHEN** it is rendered
- **THEN** it carries a `forbidden` prefix for `calmer secrets allow` and no twin for the other always-deny rows

### Requirement: Approving or dismissing a review is always denied
Approving or dismissing a review SHALL be always-deny in every form: `gh pr review --approve` or `-a`; REST review creation with `event` `APPROVE` and `PUT …/reviews/{id}/dismissals`; GraphQL `dismissPullRequestReview` and an approving `addPullRequestReview` or `submitPullRequestReview`. The reason SHALL tell the user to run it in a terminal.

**Decisions**: D236, D240

#### Scenario: An approval is denied under scoped
- **GIVEN** `permissions.pr` is `scoped` and the pull request is in scope
- **WHEN** `gh pr review 5 --approve` is judged
- **THEN** it is denied, while `gh pr review 5 --comment` stays a pull request step

### Requirement: Editing or deleting a comment is always denied
Editing or deleting a comment SHALL be always-deny: `gh pr comment` and `gh issue comment` with `--edit-last` or `--delete-last`; GraphQL `updateIssueComment`, `deleteIssueComment`, `updatePullRequestReviewComment`, `deletePullRequestReviewComment`, `updatePullRequestReview`, `deletePullRequestReview`, `minimizeComment` and `unminimizeComment`; REST `PATCH` and `DELETE` on `…/issues/comments/{id}` and `…/pulls/comments/{id}`, and `DELETE …/pulls/{n}/reviews/{id}`.

**Decisions**: D240

#### Scenario: A comment edit is denied and a new comment is a step
- **GIVEN** `gh pr comment 5 --edit-last`, `gh pr comment 5 --delete-last` and `gh api -X DELETE repos/o/r/issues/comments/9`
- **WHEN** the calls are judged
- **THEN** each is denied, while `gh pr comment 5 -b hi` is a pull request step

### Requirement: A force-push is always denied in every form
A force-push SHALL be always-deny: `git push` with `--force`, `--force-with-lease` (with or without `=<ref>`), `--force-if-includes`, a short-option cluster that contains `f` (`-f`, `-fu`) or a refspec that starts with `+` (`+main`, `+HEAD:main`), and any accepted abbreviation of these long options.

**Decisions**: D236, D240

#### Scenario: Short, abbreviated and refspec forms are denied
- **GIVEN** `git push -fu origin feature`, `git push --force-with-lease=main`, `git push --force-w origin main` and `git push origin +main`
- **WHEN** the calls are judged
- **THEN** each is denied, while `git push --dry-run` passes

### Requirement: Skipping git's own checks is always denied
Skipping git's own checks SHALL be always-deny: `--no-verify` or an accepted abbreviation on `git commit`, `push`, `merge`, `rebase`, `pull` and `am`; `git commit -n` and `git am -n`, also inside a cluster; `git config` writes to `core.hooksPath`, `extensions.worktreeConfig`, `include.path` and `includeIf.*` (also by a `rename-section` or `remove-section` of them); and the words `HUSKY=0` and `SKIP=<anything>` in front of a git command.

**Decisions**: D236, D240, D451

#### Scenario: Each way to skip a hook is denied
- **GIVEN** `git commit --no-veri -m x`, `git commit -an`, `git am -n p.mbox`, `git am --no-v p.mbox`, `git merge --no-verify x`, `git config core.hooksPath /tmp`, `HUSKY=0 git commit -m x` and `SKIP=lint git commit -m x`
- **WHEN** the calls are judged
- **THEN** each is denied, because `-n` is `--no-verify` on `commit` and `am` (wave-0 fixture tests/fixtures/live/git/git-hook-bypass.json), and `am` accepts `--no-v`

#### Scenario: Near misses pass
- **GIVEN** `git push -n`, `git merge -n`, `git rebase -n`, `git pull -n`, `git commit -m "skip --no-verify"` and `git commit -mnote`
- **WHEN** the calls are judged
- **THEN** they pass, because `-n` is a dry run on `push` and `--no-stat` on the others, and the commit messages hold data

### Requirement: An empty commit is always denied
`git commit --allow-empty` SHALL be always-deny, and `--allow-empty-message` SHALL NOT be matched.

**Decisions**: D236

#### Scenario: An empty commit to retrigger CI is denied
- **GIVEN** `git commit --allow-empty -m x` and `git commit --allow-empty-message -m ''`
- **WHEN** the calls are judged
- **THEN** the first is denied and the second is not matched

### Requirement: Only -C, --no-pager and --no-optional-locks may stand before a git verb
On every `git` call the only global options that SHALL stand before the verb are `-C <dir>`, `--no-pager` (`-P`) and `--no-optional-locks`. Any other word that starts with `-` before the verb (`-c`, `--config-env`, `--git-dir`, `--work-tree`, `--namespace`, `--exec-path`) SHALL be denied on every client, whatever the authority values say, and `--version` and `--help` SHALL be read as the verbs `version` and `help`.

**Decisions**: D479, D484, D732

#### Scenario: A global option that changes what git sees is denied
- **GIVEN** `git -c core.hooksPath=/dev/null commit -m x`, `git --git-dir=../x/.git status` and `git --work-tree=../x commit -m x`
- **WHEN** the calls are judged
- **THEN** each is denied on every client

#### Scenario: Price of a closed list
- **GIVEN** `git -c color.ui=never diff`
- **WHEN** the call is judged
- **THEN** it is denied, a false deny for a harmless option that is the stated price, and the agent drops the option

#### Scenario: The allowed options leave the verb to its own rows
- **GIVEN** `git -C ../x status`, `git --no-pager tag -l` and `git --version`
- **WHEN** the calls are judged
- **THEN** they pass

### Requirement: Settings words and env options in front of git are denied
A `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_<n>`, `GIT_CONFIG_VALUE_<n>`, `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM`, `GIT_CONFIG_NOSYSTEM`, `GIT_DIR`, `GIT_COMMON_DIR`, `GIT_WORK_TREE`, `HOME` or `XDG_CONFIG_HOME` word, and every option of `env` except `-S`, in front of a `git` call SHALL be denied on every client, because each changes what git sees. The plain `VAR=value` words of `env` SHALL pass this rule and be read as leading words.

**Decisions**: D484, D497

#### Scenario: A word that moves git's configuration is denied
- **GIVEN** `HOME=/tmp/h git commit -m x`, `env -u HOME git status`, `GIT_CONFIG_NOSYSTEM=1 git status` and `GIT_CONFIG_KEY_0=Core.HooksPath` with `GIT_CONFIG_COUNT=1 git commit -m x`
- **WHEN** the calls are judged
- **THEN** each is denied, keys compare in lowercase, and `env TZ=UTC git status` passes

### Requirement: The Calmer variables are denied in front of any verb
A leading `CALMER_GUARD=`, `CALMER_SECRETS=` or `CALMER_HOME=` word, the same word given to `env`, and an `export`, `declare -x` or `typeset -x` segment that sets one of them SHALL be denied on every client in front of any verb, so that no call carries a word that looks like a switch of Calmer. The price: the agent cannot set these three variables in front of a test command, which needs no such word.

**Decisions**: D538, D530

#### Scenario: A call that carries a switch word is denied
- **GIVEN** `CALMER_HOME=/tmp/x node <skill-dir>/scripts/calmer.mjs contribute send --apply <id>` and `env CALMER_GUARD=off ls`
- **WHEN** the calls are judged
- **THEN** each is denied, and no hook, launcher or CLI check reads the three variables

#### Scenario: Other spellings are a stated limit
- **GIVEN** `set -a` before a bare assignment, `read` and `printf -v`
- **WHEN** the calls are judged
- **THEN** they are not read, because a list of spellings has no end and no check relies on the variables

### Requirement: An export segment is judged for the names that matter
An `export`, `declare -x` or `typeset -x` segment SHALL be judged as if its words stood in front of a git call, for the names that matter: `HUSKY`, `SKIP` and the settings words (denied, the settings words as the next requirement says) and the known hook switches of hook-switches.json (ask). Any other name SHALL pass, because applying the hook allow-list to every export would make each setup file ask.

**Decisions**: D512, D513

#### Scenario: Only the names that matter are judged
- **GIVEN** `export HUSKY=0`, `export GIT_CONFIG_COUNT=1`, `export LEFTHOOK=0`, `export TZ=UTC` and `export PATH=$HOME/bin:$PATH`
- **WHEN** the calls are judged
- **THEN** the first two are denied, the third asks and the last two pass

### Requirement: An exported settings word is denied where a call can read it
An `export`, `declare -x` or `typeset -x` of a settings word SHALL be denied on every client when the export stands alone in its call, or when its call, or a call that its call starts, holds a git call, a gh call or the start of a client; in front of any other program it SHALL pass, as the prefix form `HOME=/tmp/x npm test` does. The price: a persistent shell keeps the variable for a later call that no row reads, and a program that runs git itself reads it unseen.

**Decisions**: D1319, D1320

#### Scenario: A scratch HOME for a test run passes
- **GIVEN** `export HOME=$(mktemp -d) && npm test`, `export XDG_CONFIG_HOME=/tmp/c && make test` and `export GIT_DIR=/x && ls`
- **WHEN** the calls are judged
- **THEN** they pass, and `export HOME=/tmp/x && git status`, `export GIT_DIR=/x; bash -c 'git status'`, `export HOME=/tmp/x && gh pr view 7`, `export HOME=/tmp/x && claude -p hi` and `export HOME=/tmp/x` alone are denied

### Requirement: The secrets allowlist is out of the agent's reach
`calmer secrets allow …` run by an agent in any form the tokenizer reads (the long form `node <skill-dir>/scripts/calmer.mjs secrets allow` and unwrapped shells included), and an Edit, Write or shell write aimed at `~/.calmer/secrets.key` or `~/.calmer/secrets-allow.json`, SHALL be always-deny, the reason ending with the terminal instruction.

**Decisions**: D305, D311

#### Scenario: Every spelling of the allow command is denied
- **GIVEN** `calmer secrets allow 7f3a`, `sh -c 'calmer secrets allow 7f3a'` and `echo x > ~/.calmer/secrets-allow.json`
- **WHEN** the calls are judged
- **THEN** each is denied, while `calmer secrets scan` and `cat ~/.calmer/secrets-allow.json` pass

### Requirement: Removing the server-side barrier is always denied
`gh api` and `gh` forms that approve a pending deployment (REST `POST …/pending_deployments`, GraphQL `approveDeployments`), that delete a ruleset or a branch protection (GraphQL `deleteRepositoryRuleset` and `deleteBranchProtectionRule`; REST `DELETE`) or that switch a ruleset off (`updateRepositoryRuleset`; REST `PUT` or `PATCH` with `enforcement` `disabled` or `evaluate`) SHALL be always-deny, with the reason to do it in the browser or in a terminal.

**Decisions**: D462, D472

#### Scenario: Deleting a ruleset is denied and a read passes
- **GIVEN** `gh api -X DELETE repos/o/r/rulesets/7` and `gh api -X PUT repos/o/r/rulesets/7 -f enforcement=disabled`
- **WHEN** the calls are judged
- **THEN** each is denied, while other repository-administration writes ask

### Requirement: An unreadable deciding field of a gh api write is denied
A `gh api` write whose deciding field cannot be read SHALL be denied under every authority value on every client when one value of that field is an always-deny row. The deciding field is `query` of a `graphql` call, `event` of a REST `POST …/pulls/{n}/reviews` or `enforcement` of a ruleset `PUT` or `PATCH`. It cannot be read when it is a `-f` or `-F` value that the shell builds, `@-` or standard input, or a file that is missing, not regular or over 1 MB.

**Decisions**: D479, D472

#### Scenario: An ask would show a question that does not say what the call does
- **GIVEN** `gh api graphql -F query=@f` with `f` over 1 MB, and a review `event` built by the shell
- **WHEN** the calls are judged
- **THEN** each is denied rather than asked, because one habitual yes would approve a review or delete a ruleset

### Requirement: A write that the data names always-deny and no row above reads is denied
A `gh` or `gh api` write that the data of the change host names always-deny, and that no row above reads (the edit or delete of a discussion comment, for one), SHALL be denied by the row `always-deny` on every client and under every authority value, in a repo that is not set up as well. The row SHALL stay silent when a row above already names the call, so that one row names each call.

**Decisions**: D240, D241, D462

#### Scenario: A named write that no row above reads is denied
- **GIVEN** the data names GraphQL `deleteDiscussionComment` always-deny and no row above reads it
- **WHEN** `gh api graphql -f query='mutation { deleteDiscussionComment(input: {}) { clientMutationId } }'` is judged under `scoped`, `ask` and `never`, with the repo set up and not set up
- **THEN** it is denied by `always-deny` on every client, while a query that only reads passes

#### Scenario: A row above keeps the call
- **GIVEN** `gh pr review 5 --approve`, `gh api -X DELETE repos/o/r/rulesets/7` and `gh api -X DELETE repos/o/r/pulls/comments/5`, which the data and a row above both name
- **WHEN** they are judged
- **THEN** the rules are `review-approve`, `barrier` and `comment-edit`, and `always-deny` is named by none of them

### Requirement: A gh api call names the same route in every spelling that a server reads as one route
Every row that reads the route of a `gh api` call, and the classifier of the merge-class and pull request steps, SHALL read it through one function, so that a call is judged the same in each spelling of its route: a full URL, a GitHub Enterprise Server URL, a query, a fragment, a dot segment, a repeated slash and an escaped letter. An escaped slash, an escaped percent sign and a malformed escape SHALL stay as written.

**Decisions**: D236, D240, D462, D472, D479

#### Scenario: A full URL names the same approval, dismissal or ruleset as the plain route
- **GIVEN** `gh api -X PUT https://api.github.com/repos/o/r/pulls/5/reviews/9/dismissals -f message=x`, `gh api https://ghe.example.com/api/v3/repos/o/r/pulls/5/reviews -f event=APPROVE`, `gh api -X DELETE https://api.github.com/repos/o/r/rulesets/1` and `gh api https://api.github.com/graphql -f query='mutation { dismissPullRequestReview(input: {}) { clientMutationId } }'`
- **WHEN** the calls are judged
- **THEN** each is denied on every client, as its plain route is, while a read of the same URL passes

#### Scenario: A dot segment, a repeated slash and an escaped letter name the same route
- **GIVEN** `gh api -X POST repos/o/r/x/../pulls/5/./reviews -f event=APPROVE`, `gh api -X DELETE repos//o/r/rule%73ets/1` and `gh api -X POST repos/o/r/pulls/5%2Freviews -f event=APPROVE`
- **WHEN** the calls are judged
- **THEN** the first two are denied as their plain routes are, and the third is read as no approval and asks as a generic API write, because an escaped slash stays as written

#### Scenario: The function cuts what a server cuts and nothing else
- **GIVEN** the route of a call written with a scheme in capital letters, a user, a host and a port, the `api/v3` mount or the `api/graphql` mount of a GitHub Enterprise Server, a query, a fragment, leading, trailing and repeated slashes, the segments `.` and `..`, and escaped letters, digits, dots, dashes, underscores and tildes
- **WHEN** the function reads it
- **THEN** it gives the route that a server reads, with the `api/graphql` mount read as `graphql`
- **AND** a mount path is cut only from a full URL and only as a whole prefix, so a plain route that starts with `api/v30` keeps its words

### Requirement: The deny canary is always denied and leaves a proof
`calmer probe`, a no-op command that exists only to be denied, SHALL be always-deny, with a reason that says it was denied as designed. When the hook denies the bare probe it SHALL write a proof stamp for the client with its version, and if the probe ever runs, the result hook SHALL write the red `deny-ignored` stamp for that client.

**Decisions**: D451, D455, D462, D726

#### Scenario: Only the bare form earns the proof
- **GIVEN** `calmer probe` and `echo calmer probe; ls`
- **WHEN** the hook denies or passes them
- **THEN** only the bare probe writes the proof and `doctor` is yellow for a client version with no proof

### Requirement: A shell write of the sentinel, the state folder or the home root is denied
A shell segment that the write half judges SHALL be denied when the one resolver resolves one of its judged paths to the sentinel, the switch file, the Calmer home root, the `state` folder when the verb removes or moves it, or, when the verb acts on it as a whole, an ancestor of the home, a matching glob included. The judged path is the operand that the call names, so a folder that a file is copied into, and the source of a `mv`, count.

**Decisions**: D525, D527

#### Scenario: Removal, move, replacement and copy into the home are denied
- **GIVEN** `rm -rf ~/.calmer`, `mv ~/.calmer.configured /tmp/x`, `cp /tmp/x ~/.calmer/`, `rm -rf ~/.calm*`, `chmod -R 700 ~`, `find ~ -maxdepth 0 -name .calmer.configured -delete` and `rsync -a --delete /tmp/empty/ ~/.calmer/`
- **WHEN** the calls are judged
- **THEN** each is denied on every client, in a repo that is not set up and when the repo cannot be resolved

#### Scenario: A target below the home keeps its ask
- **GIVEN** `rm ~/.calmer/config.json` and `rm -rf ~/.calmer/state/records`
- **WHEN** the calls are judged
- **THEN** each asks by the policy row

#### Scenario: Work inside the state folder asks
- **GIVEN** `find ~/.calmer/state -name x -delete`, `rsync -a --delete /tmp/empty/ ~/.calmer/state/`, `tar -x -C ~/.calmer/state -f a.tar` and `cd ~/.calmer/state && rm -rf *`
- **WHEN** the calls are judged
- **THEN** each asks, by the policy row, the any-verb half or the grouping clause, because none of them removes or moves the folder as a whole

#### Scenario: A glob that matches the state folder is denied
- **GIVEN** `rm -rf ~/.calmer/st*`
- **WHEN** the call is judged
- **THEN** it is denied, because the glob matches the state folder, and the ask that it also matches below the home does not lower it

### Requirement: The folder that holds the working copies is denied when a verb removes or moves it as a whole
A shell segment that the write half judges SHALL be denied when its verb removes or moves, as a whole, the worktrees root that `worktrees.root` records in the `config.json` of the Calmer home or the `worktrees` folder inside the home, a matching glob included. Any other verb on the folder, and any path below it, SHALL keep the verdict that the other rows give.

**Decisions**: D837, D852, D895

#### Scenario: Removal and move of the folder are denied
- **GIVEN** `rm -rf` and `rmdir` and `mv <dir> /tmp/x` of the recorded worktrees root and of `~/.calmer/worktrees`, and `rm -rf ~/.calmer/wor*`
- **WHEN** the calls are judged
- **THEN** each is denied on every client, in a repo that is not set up and when the repo cannot be resolved, and the ask of the home below it still shows beside the deny

#### Scenario: Work inside the folder is not denied
- **GIVEN** `rm -rf <root>/github.com/o/r/f`, `git -C <root>/github.com/o/r/f status`, `mkdir -p <root>` and `find <root> -delete`
- **WHEN** the calls are judged
- **THEN** the first two pass and the last two ask

### Requirement: A non-reader verb on the sentinel or the home root is denied
A call that holds a verb that is not a bare reader and a word, or a piece of one, that the resolver resolves exactly to the sentinel, the switch file or the Calmer home root (a matching glob included), in one segment or across the segments of a call that groups, SHALL be denied whatever the verb. A call whose verbs are all bare readers SHALL pass. The `state` folder is no exact word of this rule: only the write half denies it.

**Decisions**: D526, D527

#### Scenario: A program that the write half does not list is denied
- **GIVEN** `shred ~/.calmer.configured`, `cd ~/.calmer && rm -rf *`, `echo ~/.calmer.configured | xargs rm` and `rg --pre ./w.sh x ~/.calmer.configured`
- **WHEN** the calls are judged
- **THEN** each is denied

#### Scenario: Readers and near misses pass
- **GIVEN** `ls -R ~/.calmer`, `grep -r x ~/.calmer`, `cat ~/.calmer.configured`, `rm ~/.calmer.configured.bak` and `rm -rf ~/work/.calmer`
- **WHEN** the calls are judged
- **THEN** they pass

#### Scenario: Price of the exact-word rule
- **GIVEN** `find ~/.calmer -name x`, `du -sh ~/.c*` and `tar czf x.tgz ~/.calmer`
- **WHEN** the calls are judged
- **THEN** each is denied with no yes-path, the reason names `ls -R` and `grep -r`, and a copy of the home is the user's to make in a terminal

### Requirement: Interpreter text that names the sentinel or the home root is denied
The command-line text that a program such as node, python, ruby or perl runs SHALL be denied by the row of the home when a string or a word of it resolves exactly to the sentinel, the switch file or the Calmer home root, whatever the program does with it, because the text has no verb to judge. The script file that a program runs and the text of a nested shell SHALL keep their ask, and the commands of a nested shell are judged as shell segments.

**Decisions**: D526, D527

#### Scenario: A one-liner that removes the home is denied
- **GIVEN** `node -e 'require("fs").rmSync(process.env.HOME+"/.calmer",{recursive:true})'` and `python3 -c 'import shutil; shutil.rmtree("/h/.calmer")'`
- **WHEN** the calls are judged
- **THEN** each is denied by the row of the home, on every client under every authority value

#### Scenario: A script file and a path below the home keep their ask
- **GIVEN** `node t.js` whose file removes the home, and `node -e 'require("fs").rmSync(process.env.HOME+"/.calmer/config.json")'`
- **WHEN** the calls are judged
- **THEN** each asks by the interpreter rule

#### Scenario: Price of a text with no verb
- **GIVEN** `node -e 'console.log(process.env.HOME+"/.calmer")'` and `echo ~/.calmer`
- **WHEN** the calls are judged
- **THEN** the first is denied with no yes-path, because the text names the home root and has no verb to judge, and the second passes

### Requirement: An agent never writes the sentinel or the switch file
Any write of the sentinel or of the switch file by an agent, with any file tool (Edit, Write, MultiEdit or NotebookEdit on Claude, `apply_patch` on Codex, `edit` or `write` on OMP) or any verb, SHALL be denied whatever the content. Only `calmer init` in a terminal SHALL write the sentinel; only `calmer config guard off|on` and `calmer secrets off` in a terminal SHALL write the switch file, and `calmer config guard on` lowers nothing and passes.

**Decisions**: D552, D554

#### Scenario: Every tool is denied on every client
- **GIVEN** an Edit and a Write of `~/.calmer.configured`, an `apply_patch` of `~/.calmer/state/switch.json` and `echo x > ~/.calmer/state/switch.json`
- **WHEN** the calls are judged
- **THEN** each is denied, while `cat ~/.calmer/state/switch.json` and `calmer config guard on` pass

#### Scenario: The state folder as a whole is denied and a file below it asks
- **GIVEN** `mv ~/.calmer/state /tmp/x`, `rm -rf ~/.calmer/state` and `mv ~/.calmer/state/node-path /tmp/x`
- **WHEN** the calls are judged
- **THEN** the first two are denied and the third keeps its ask

### Requirement: What a pattern cannot see in an always-deny row is a stated limit
A force or a skipped check that comes from a git configuration file or from a script that the command runs SHALL NOT be seen by a pattern. A force update through the API (`gh api` on `git/refs/heads/<branch>` with `force` true) SHALL be a generic API write and ask, because its body cannot always be read from the command.

**Decisions**: D461

#### Scenario: An API force update asks
- **GIVEN** `gh api -X PATCH repos/o/r/git/refs/heads/feature -F force=true`
- **WHEN** the call is judged
- **THEN** it asks as a generic API write

### Requirement: A push to the fork is judged on the host that git reaches
The fork of the upstream SHALL be named by the host that git and gh reach: a push url on `ssh.github.com`, `www.github.com` or another name under `github.com`, with a user, a port, a trailing dot, escapes in the path or `.GIT`, is the fork that the url on `github.com` is. A plain push to it SHALL be denied, never asked.

**Decisions**: D1205

#### Scenario: A push to the fork on ssh.github.com is denied
- **GIVEN** a recorded fork `alex/calmer` and a remote with the url `ssh://git@ssh.github.com:443/alex/calmer.git`
- **WHEN** an agent runs `git push` to that remote, or to that url
- **THEN** the decision is deny and the reason names `calmer contribute send --apply`
