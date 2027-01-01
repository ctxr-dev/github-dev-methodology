## Purpose

What a contribution may carry and how it is checked: the typed evidence bundle, the proof, the private-strings check, the commit identity, date and trailer checks, the disclosure line and the rules of the text that is posted under the user's name to the Calmer upstream.

## ADDED Requirements

### Requirement: The evidence bundle is a typed allowlist

The bundle SHALL hold only the Calmer version, the client and its version, the OS, Node, gh and git versions, the drift row (what, affects, changelog link), the failing command and at most 40 lines of its output. It SHALL never hold a repository name, issue title, config, branch or worktree path. It is stored in `~/.calmer/contrib/<id>/`.

**Decisions**: D296

#### Scenario: A repository name is not in the bundle

- **GIVEN** a failing command run in a repository with a private name
- **WHEN** the bundle is built
- **THEN** no field of it holds that name or a path

### Requirement: The bundle names the client version and no commit

The client version in the bundle SHALL be the one that the client adapter reads from the environment, and null when the adapter states none. The bundle SHALL never hold a commit hash, because an installed copy of Calmer carries none.

**Decisions**: D864

#### Scenario: The client version is the one the adapter reads

- **GIVEN** a client whose adapter reads a version from the environment
- **WHEN** `contribute start` stores the bundle
- **THEN** the bundle holds that client name and version, and holds no commit hash

### Requirement: The bundle is redacted and masked by the shared engines

The redactor that DR exports SHALL remove `~`, the user name, e-mail addresses and tokens, and the shared masker `assertSendable` SHALL refuse to send when a secret remains. Slice CT SHALL keep no pattern list of its own, and a token shape that survives SHALL refuse the send.

**Decisions**: D296, D300, D307

#### Scenario: A surviving token refuses the send

- **GIVEN** a bundle that still holds a token shape after the redactor
- **WHEN** `contribute send` runs
- **THEN** it refuses and posts nothing

### Requirement: The failing output hides the home in every spelling and every path form

The failing output of a contribution SHALL hide the home of the user as `~` in each spelling of it (as printed, by its real path, with or without `/private`, with either slash or doubled slashes on Windows), and SHALL hide whole each path that starts with a drive letter, two slashes, `./`, `../`, `$HOME`, `%USERPROFILE%`, `~name` or a root slash, or that holds two or more slashes, whatever letters its folder names use. A word with one slash and none of these starts is not read as a path.

**Decisions**: D1215, D1217

#### Scenario: A relative path and a real home path are hidden

- **GIVEN** a home that is a link and a failing output that holds its real path and `../alice/clients/ACMECORP/x.js`
- **WHEN** `contribute start` builds the bundle
- **THEN** the real home prints as `~` and the relative path prints as `<path>`

### Requirement: The proof runs the changed tests on a clean base and a clean head

`send` SHALL run the changed tests on a clean export of the base tip, where they must fail, and of the head, where they must pass, and record both lines. Every count of tests or checks in the posted text SHALL come from that record and never from the agent's own typing, so `send` SHALL refuse a pull request whose free text states a count that the red and green lines and the check record do not hold. An issue has no record and is not read.

**Decisions**: D296, D862

#### Scenario: A test that passes on the base is refused

- **GIVEN** a changed test that passes on the clean export of the base tip
- **WHEN** `send` runs the proof
- **THEN** it refuses the fix and offers an issue only

#### Scenario: A count of tests that the record does not hold is refused

- **GIVEN** a text file whose `changed` says "all 120 tests pass" and a proof whose lines name one test
- **WHEN** `send` previews the pull request
- **THEN** it refuses, names the number 120 and stores no preview

#### Scenario: A count that the record holds and other numbers go through

- **GIVEN** a text file that says "1 test fails before the change" and "held 41 before", and a proof whose red line says "1 of 1 tests"
- **WHEN** `send` previews the pull request
- **THEN** the preview is stored with that text, because a number is a count only when it stands directly beside one of the words tests, specs, checks, assertions, cases, scenarios, passed, passing, failed or failing, or after one of them with a colon or an equals sign, and only the `area`, `summary`, `wrong` and `changed` of a pull request are read

### Requirement: The posted text labels three kinds of evidence

The body SHALL label three kinds: (a) what anyone can verify, namely the test in the diff with its red-on-base command and the drift row with its changelog link; (b) contributor-run counts from the `check` record with the tree id, which is informational; (c) the maintainer's own record for the head, which `merge` needs anyway.

**Decisions**: D296

#### Scenario: The body names the three kinds

- **GIVEN** a contribution with a green `check` record
- **WHEN** the body is rendered
- **THEN** it shows kinds (a) and (b) with the tree id and says kind (c) is the maintainer's

### Requirement: A partial record makes a draft with a Not run here line

The `check` record of a contribution SHALL name the same steps as the gate record, in the same order: `unit`, `e2e`, `openspec`, `mutate`, `e2e:clients`, `e2e:live` and `plugin`. When it misses a step, for example no Claude Code for the `plugin` step, `send` SHALL open the pull request as a draft with a "Not run here" line naming the steps. It SHALL open a non-draft pull request only when a complete green `check` record covers the head.

**Decisions**: D296

#### Scenario: A missing step gives a draft

- **GIVEN** a `check` record with no `plugin` step
- **WHEN** `send` previews the pull request
- **THEN** it is a draft and the body has a "Not run here" line for that step

### Requirement: An unavailable live or client step is reported and never counted as run

A contribution's own check needs only the offline steps. An `e2e:clients` or `e2e:live` step that the gate recorded as `unavailable` with a reason SHALL NOT make the record partial, and `send` SHALL name it in the "Not run here" line with its reason and SHALL NOT count it as run or passed. An `unavailable` entry on any other step is a missed step.

**Decisions**: D745

#### Scenario: An unavailable live step is reported and does not give a draft

- **GIVEN** a green `check` record whose `e2e:live` step is `unavailable: no token`
- **WHEN** `send` previews the pull request
- **THEN** it is not a draft because of that step, and the body has a "Not run here" line `e2e:live: unavailable: no token` and shows no run count for it

#### Scenario: An unavailable offline step gives a draft

- **GIVEN** a `check` record whose `unit` step is `unavailable: no disk`
- **WHEN** `send` previews the pull request
- **THEN** it is a draft and the body has a "Not run here" line for `unit`

### Requirement: The private-strings check covers the whole contribution

`send` SHALL scan the diff, the commit messages, the branch name and the text for this machine's private strings: `$HOME`, the user name, the git `user.*` values, the owners and repository names of Calmer's home, the user's logins, team slugs, hosts, tracker hint and the keys of the config layers and leases. The upstream's own owner and repository SHALL be excluded.

**Decisions**: D296, D318, D451

#### Scenario: A home path in the diff stops the send

- **GIVEN** a diff line that holds the user's home path
- **WHEN** the private-strings check runs
- **THEN** the send stops and names the kind and the place and never the string

### Requirement: A private name is found as a token of at least six characters that no letter touches

The private-strings check SHALL find the user name, a git value, an owner, a repository name, a login, a team slug, the tracker hint, a config key and a lease key only as a token of at least 6 characters that no letter touches, so a digit, an underscore, a hyphen or a dot next to it does not hide it, and a name of 5 or fewer characters or with a letter glued to it is not found. A home path, a host, an owner and repository pair and an address SHALL be found at any length.

**Decisions**: D318, D910, D1218

#### Scenario: A short name is not found on its own

- **GIVEN** an owner, a repository name, a login, a team slug and a task key of five characters each, and the same of six characters, in Calmer's home
- **WHEN** a seeded diff holds one of them alone
- **THEN** the check passes the five-character name and stops the six-character name, and it stops a pair of an owner and a repository of any length

#### Scenario: A digit or an underscore does not hide a name

- **GIVEN** a user name of eight characters and a repository name of six or more
- **WHEN** a seeded diff holds the name with a digit, an underscore or a hyphen next to it, and another with a letter next to it
- **THEN** the check stops the first and passes the second, which the stated limit names

### Requirement: The failing output hides a name by the same rule

The failing output of a contribution SHALL hide a name of 6 or more characters that it was told to hide wherever no letter touches it, and a name of 2 to 5 characters only where no letter, digit or underscore touches it, the same boundary as the user name. A name of one character is not hidden.

**Decisions**: D1218, D1349, D1350

#### Scenario: A glued digit does not keep a name

- **GIVEN** a repository name of eleven characters in a failing line as `name2`, `name_old` and `FIX-3-name`
- **WHEN** the failing output is built
- **THEN** the name is replaced in each and a name of four characters with a digit next to it is kept

#### Scenario: A hyphen does not keep a short name

- **GIVEN** a repository name of four characters and another of two, each in a failing line alone, as `acme-prod` and as `cli-ab`
- **WHEN** the failing output is built
- **THEN** the name is replaced in each, as the user name is, and a name with a letter, a digit or an underscore next to it is kept

### Requirement: The private-strings check reads a backslash and a percent escape as a slash

The private-strings check SHALL find an owner and repository pair of the machine of the user, at any length, when the text spells the slash between the names as a backslash, a run of slashes and backslashes, `%2F` or `%5C` in either case, as it does for the look-alikes of the slash. A dot, a hyphen or a space between the names is not a slash.

**Decisions**: D1349

#### Scenario: A pair with a backslash or a percent escape is found

- **GIVEN** a repository `cd/ef` under the home of Calmer
- **WHEN** a seeded diff holds `cd\ef`, `cd%2Fef` or `cd%5cef`, and another holds `cd.ef`
- **THEN** the check stops the first three and passes the last

### Requirement: The former name of the upstream repository is public

The private-strings check SHALL leave out the former name of the upstream repository, `github-dev-methodology`, alone and as a pair with the upstream owner, as it leaves out the upstream's own owner and repository.

**Decisions**: D1218

#### Scenario: The former name passes

- **GIVEN** a repository named `github-dev-methodology` under the upstream owner in Calmer's home
- **WHEN** a seeded diff holds the name alone or with the owner
- **THEN** the check passes it

### Requirement: The private-strings inputs come from the account and the session repository

The check SHALL read `$HOME` and the user name from the account database and never from the environment, and every git `user.name` and `user.email` value with `--includes`, `--get-all` and `-C` set to the repository of the session, from the system and global files and that repository's local file, never from the managed clone or a contribution worktree. It SHALL run the recorded git with the deny-list variables removed from its environment.

**Decisions**: D542, D544, D560

#### Scenario: The environment cannot hide the home path

- **GIVEN** `HOME=/tmp/h` and `GIT_CONFIG_GLOBAL=/tmp/x` in front of the CLI and a diff with the real home path
- **WHEN** the check runs
- **THEN** it still finds the real home path and the real git e-mail address

#### Scenario: Both identities are found

- **GIVEN** one address in the global file and another in the session repository's local file
- **WHEN** a seeded diff holds either
- **THEN** the check stops it for each

### Requirement: The checks of the CLI never read the switches

The push scan, `assertSendable`, the private-strings check and the identity check of `contribute send --apply` SHALL never read `CALMER_GUARD`, `CALMER_SECRETS` or the switch file of the home; only the hooks act on a switch. A seeded token SHALL still stop the apply with no push when a switch is on.

**Decisions**: D541, D311

#### Scenario: A switch does not skip the scan

- **GIVEN** `CALMER_SECRETS=off` in the environment and a token seeded in a commit message
- **WHEN** `send --apply` runs
- **THEN** it stops with no push

### Requirement: Commits carry the noreply identity

At the start Calmer SHALL write `<id>+<login>@users.noreply.github.com` as `user.name` and `user.email` into the managed clone's local `.git/config` only. The preview SHALL check `%an %ae %cn %ce` of each commit, which stay the authority over `GIT_AUTHOR_*` and `GIT_COMMITTER_*` in the user's shell, and print the amend command for a commit that fails.

**Decisions**: D318, D296

#### Scenario: A shell override is caught

- **GIVEN** `GIT_AUTHOR_EMAIL` set in the user's shell and a commit made with it
- **WHEN** the preview checks the commits
- **THEN** the commit fails the identity check and the amend command is printed

### Requirement: Signing cannot replace the noreply identity

The clone's local config SHALL hold `commit.gpgsign=false` and `tag.gpgsign=false`, and the per-commit check SHALL require `%G?` to be `N`, so a global `commit.gpgsign=true` still gives unsigned commits with the noreply identity.

**Decisions**: D451

#### Scenario: A signed commit is refused

- **GIVEN** a commit whose `%G?` is not `N`
- **WHEN** the per-commit check runs
- **THEN** the preview refuses it

### Requirement: Commit dates are in UTC

The per-commit check SHALL require `+0000` in `%ad` and `%cd`, so that the time zone of the machine does not reach the public fork. A commit that fails the date check SHALL get the amend command `TZ=UTC git -C <worktree> commit --amend --reset-author --no-edit`.

**Decisions**: D467, D318

#### Scenario: A +0200 commit fails

- **GIVEN** a commit whose `%ad` ends in `+0200`
- **WHEN** the preview checks it
- **THEN** it fails and prints the amend command with the worktree path

### Requirement: The amend commands name the worktree

A commit that fails the identity check only SHALL get `git -C <worktree> commit --amend --reset-author`, and one that fails both checks SHALL get one amend line. No printed command SHALL start with `cd`. Calmer SHALL NOT rewrite the commits itself, because `send --apply` pushes exactly the commits that the preview showed.

**Decisions**: D529, D467

#### Scenario: The printed command has no cd

- **GIVEN** a commit that fails the identity check
- **WHEN** the preview prints its fix
- **THEN** the command starts with `git -C` and the worktree path

### Requirement: Trailers are limited to the allowed set

The per-commit check SHALL allow only `Assisted-by` trailers and `Co-authored-by` trailers whose every address is `noreply@anthropic.com` or the user's own noreply address, and SHALL refuse any `Signed-off-by` made by an agent. An `@` token in a `Co-authored-by` value or in angle brackets that is not one of these two addresses SHALL be refused, whatever its domain, and an `Assisted-by` model version such as `claude-opus-4@20250514` is not an address.

**Decisions**: D297, D318, D1216

#### Scenario: A Signed-off-by trailer is refused

- **GIVEN** a commit with a `Signed-off-by` trailer made by the agent
- **WHEN** the preview checks the trailers
- **THEN** it refuses the commit

#### Scenario: A colleague address without a dotted domain is refused

- **GIVEN** a commit with the trailer `Co-authored-by: Bob <bob@colleague>`
- **WHEN** the preview checks the trailers
- **THEN** it refuses the commit

### Requirement: A round on a contribution pull request checks private strings

A `pr round` on a pull request that a `contrib/<id>` record names SHALL run the private-strings check over the composed replies before the question, and a hit SHALL stop the round with the kind and the place and never the string. A round on a pull request that no record names SHALL not run it.

**Decisions**: D467, D451

#### Scenario: A reply with the home path stops the round

- **GIVEN** a record naming pull request 7 and a reply holding the home path
- **WHEN** `pr round 7` runs
- **THEN** the round stops with the kind and the place of the hit

### Requirement: The outbound send scan checks any text to the upstream of a contribution

After the secrets scan, the outbound decision SHALL run the private-strings check over any text whose target repository is the upstream of a `contrib/<id>` record, whether it reaches the call by `-b`, `--body`, `-F`, `--body-file`, an `@file` value or a heredoc, and a hit SHALL deny under every authority value. With no record the check SHALL NOT stop a text; the secrets scan still runs.

**Decisions**: D472, D458

#### Scenario: A raw comment with a private name is denied

- **GIVEN** a record naming the upstream and `gh issue comment 7 -R ctxr-dev/calmer -b` holding a private repository name
- **WHEN** the hook judges the call
- **THEN** it is denied with the kind and place of the hit

### Requirement: The target of a send is read from every form that names it

The target SHALL be read from `-R`, `--repo`, `GH_REPO`, a URL, the path of a REST call, the node id of a GraphQL mutation (resolved with the one scope-facts read) and the `owner` and `repo` fields of an MCP write tool. A target that stays unknown, or that the reader cannot map, SHALL count as the upstream while a record exists; the working directory's remotes decide only for a call that names no target.

**Decisions**: D480, D472, D858

#### Scenario: An unmappable target counts as the upstream

- **GIVEN** a record exists and `gh api repositories/<id>/issues/7/comments` carries a private name
- **WHEN** the hook judges the call
- **THEN** it is denied as a text to the upstream

#### Scenario: A placeholder or a variable in the target counts as the upstream

- **GIVEN** a record exists and `gh api 'repos/{owner}/{repo}/issues/7/comments'` or `repos/$OWNER/$REPO/…` carries a private name from an own-repository working directory
- **WHEN** the hook judges the call
- **THEN** it is denied as a text to the upstream

#### Scenario: An attached repository flag names the target

- **GIVEN** a record exists and `gh issue comment 7 -Rctxr-dev/calmer -b` carries a private name from an own-repository working directory
- **WHEN** the hook judges the call
- **THEN** it is denied as a text to the upstream

### Requirement: The disclosure line is mandatory upstream

The body SHALL carry an AI line and the commits SHALL carry an `Assisted-by: <tool>:<model>` trailer, defaulted from the detected client, editable and never empty, whatever the user's own setting. There SHALL be no `Signed-off-by` from an agent, no labels, and no CLA or DCO.

**Decisions**: D297

#### Scenario: An empty AI line is refused

- **GIVEN** a body with no AI line
- **WHEN** the text is checked
- **THEN** it is refused

### Requirement: Contribution text follows the rule set contribution

`checkPostedText` SHALL have a rule set `contribution` for the pull request and issue text of `contribute send`: links only to the upstream repository and to the changelog link of the drift row, one fenced block of at most 20 lines, nothing else fenced, and the AI line required. `assertSendable` SHALL run first and every other rule SHALL apply unchanged.

**Decisions**: D296, D311

#### Scenario: A second fenced block is refused

- **GIVEN** a body with two fenced blocks
- **WHEN** `checkPostedText` runs with the rule set `contribution`
- **THEN** it refuses the text

### Requirement: The templates give the posted text a fixed shape

The pull request template `plugins/calmer/skills/calmer/assets/contribute/pr.md`, mirrored in `.github/PULL_REQUEST_TEMPLATE.md`, SHALL give the title `fix(<area>): <plain sentence>` and the sections: what was wrong, what I changed, red before and green after, what I ran, not run here, versions, and help from AI. The issue template SHALL give what happened, what I expected, how to repeat (5 steps), tool output (one block), versions and the AI line.

**Decisions**: D296

#### Scenario: The pull request body has the sections

- **GIVEN** a rendered pull request body
- **WHEN** the template lint runs
- **THEN** every section is present and the AI line is not empty

### Requirement: No name of the user's own repositories reaches a posted text

The leak test SHALL prove that no name, path or title of the user's own repositories appears in any text posted to the upstream. The one exemption to "no Calmer name on a remote" is a post whose base repository is the Calmer upstream, whose text names Calmer by design.

**Decisions**: D296, D584

#### Scenario: A private name never reaches the body

- **GIVEN** a user repository with a distinctive name and a full contribution run
- **WHEN** every posted text is read
- **THEN** none holds that name, a path or a title of the user's repositories

### Requirement: A text for the upstream is read on every spelling of the upstream

The contribute code SHALL read the address that a text for the upstream names with the host fold and decoded path of D1204: a word whose host folds to `github.com` is a GitHub address, a host, owner or repository flag is read the same way, and the former name of the upstream is the upstream. A GitHub address that names no readable repository is aimed at the upstream. A clone whose origin is the former name is the clone of the upstream, and that name is no private string.

**Decisions**: D1207

#### Scenario: A text sent to another spelling of the upstream is checked

- **GIVEN** a command that sends a text with a private name of the user to `https://www.github.com/ctxr-dev/calmer/issues/7`, `github.com:443/ctxr-dev/calmer` or the former name of the upstream
- **WHEN** the hook reads the command
- **THEN** the text is checked as a text for the upstream and the private name is refused

### Requirement: The six copy texts equal the approved fixture

The six plain-language copy texts of the flow (after a report, duplicate, fix or issue, own copy, send and closed) SHALL equal the texts of the approved fixture `tests/fixtures/copy/approved.md` and avoid the jargon-ban words. The text after a report also ends `calmer drift report <id>`, for every report that is written, because drift keeps no session state.

**Decisions**: D299, D863

#### Scenario: A changed copy text fails

- **GIVEN** a copy text edited after approval
- **WHEN** the copy test runs
- **THEN** it fails

### Requirement: Every sentence of the contribute code avoids the jargon-ban words

Every sentence that the code of the contribute flow prints, apart from the instruction text for the agent, SHALL avoid the jargon-ban words, and each refusal line SHALL equal an item of the approved fixture.

**Decisions**: D299, D1144

#### Scenario: A refusal line with a banned word fails

- **GIVEN** a refusal line in the code that holds a jargon-ban word
- **WHEN** the refusal copy test runs
- **THEN** it fails and names the file and the line

### Requirement: A path whose slashes are written as escapes is hidden in the bundle

The failing output of the bundle SHALL hide a path whose slashes are written as one or more backslashes and a slash, or as `\u002f`, the way it hides the same path with plain slashes.

**Decisions**: D1232

#### Scenario: A path written with unicode escapes is hidden

- **GIVEN** a failing output that holds a path with `\u002f` for every slash
- **WHEN** `contribute start` builds the bundle
- **THEN** the failing output holds `<path>` for it and none of its folder names

### Requirement: A record that holds a wrong shape stops the private-strings check

A contribution record whose file holds valid JSON that is not an object, an object with no text `id`, or a `pull` that is not null or a positive whole number SHALL stop the reader like a record that is not JSON, so the check of private strings never runs on an empty list and the hook refuses. A record file that is missing stays absent.

**Decisions**: D1282

#### Scenario: A record that holds null stops the check

- **GIVEN** a contribution folder whose `record.json` holds `null`, `[1]`, `7`, `"x"`, `{}` or `{"id":7}`
- **WHEN** a send to the upstream with a text is judged by the hook of Claude, Codex or OMP
- **THEN** the hook refuses and the refusal says that a file of a contribution cannot be read, and a folder with no `record.json` is still skipped

### Requirement: Look-alike separators fold before a private name is matched

Private-name matching SHALL fold the dashes U+2010 to U+2015, U+2212, U+058A, U+05BE, U+1806, U+2E3A, U+301C, U+30A0, U+FE31, U+FE32, U+FE58, U+FE63 and U+FF0D to `-`, the low lines U+203F, U+2040, U+2054, U+FE33, U+FE4D and U+FF3F to `_`, the dots U+2024, U+3002 and U+FF0E to `.`, and the slashes U+2044, U+2215, U+29F8 and U+FF0F to `/`, in the name and in the text. A name with no such separator matches as before.

**Decisions**: D1283

#### Scenario: A hyphen written as a minus sign is found

- **GIVEN** a private name `payroll-service` and a text that spells its hyphen as U+2212
- **WHEN** the private-strings check runs
- **THEN** the name is found, and a text with a dash where the name has no hyphen stays clean

### Requirement: A Windows relative path, a PowerShell variable path and an 8.3 alias are hidden like their slash forms

The failing output and the command of a contribution SHALL hide whole a path that starts with `.\` or `..\`, a path of three or more names joined by backslashes with nothing in front of it, and a path that starts with `$env:NAME`, as it hides the same path with slashes or `%NAME%`. The home of the user SHALL not be cut out of an 8.3 short name `NAME~1` that follows it, so that the whole path is hidden.

**Decisions**: D1294

#### Scenario: A tsc line and a PowerShell path are hidden

- **GIVEN** the output `ACMECORP\LEDGERX\src\a.ts(3,4): error TS2304` and the line `cd C:\Users\JDOE~1\secretproj` with the home `C:\Users\jdoe`
- **WHEN** `contribute start` builds the bundle
- **THEN** they read `<path>(3,4): error TS2304` and `cd <path>`, and `ACMECORP\a.js`, a name with one backslash, is a stated limit

### Requirement: A drive-relative path, a braced PowerShell variable path and an encoded path are hidden

The failing output and the command of a contribution SHALL hide whole a path that starts with a drive letter and a colon and holds a slash or a backslash, whether or not one follows the colon, and a path that starts with `${env:NAME}`. A word that holds a percent-encoded slash or backslash, encoded once or more, SHALL be read with its printable ASCII escapes decoded, so its path is hidden like the plain path.

**Decisions**: D1341

#### Scenario: A drive-relative path, a braced variable and an encoded home are hidden

- **GIVEN** the output `C:secretproj\a.js:3`, the line `cd ${env:USERPROFILE}\secretproj` and the text `cwd: %2FUsers%2Fpat` with the home `/Users/pat`
- **WHEN** `contribute start` builds the bundle
- **THEN** they read `<path>:3`, `cd <path>` and `cwd: ~`, and `a%20b`, a word with no encoded separator, stays as it is
