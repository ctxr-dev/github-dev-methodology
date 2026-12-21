## Purpose

The lines that `calmer doctor` prints about the hook layer and the clients: the hook canary and failure lines, the client versions and Codex lines, the recorded binaries and the sentinel, the switch and token lines, and the plugin files check, so that a broken or untested lock is red or yellow and never silent.

## ADDED Requirements

### Requirement: Doctor output: one line per healthy area

`calmer doctor [--all] [--accept-rules] [--json]` SHALL print one line per healthy area ("Hooks: ok on Claude") and a table only for a failing or warning row; `doctor --all` prints everything. GitHub sections are skipped when the profile has no GitHub, and every line follows the plain-language rule. `doctor` has no `--online` mode.

**Decisions**: D135, D440

#### Scenario: A healthy machine prints short lines
- **GIVEN** a machine where every check passes
- **WHEN** `calmer doctor` runs
- **THEN** it prints one line per area and no table

### Requirement: Doctor flag: accept-rules hands the user's yes to the checks

`calmer doctor --accept-rules` SHALL run the same checks as `calmer doctor` and SHALL hand `acceptRules: true` to them in the ports, so that a check that keeps a stored record of a rule source can replace that record after the user said yes. The flag SHALL come from the command line only, SHALL combine with `--all` in any order, and SHALL be named in the usage line. Every other argument SHALL stay a usage error that names the argument.

**Decisions**: D023

#### Scenario: The flag reaches the checks
- **GIVEN** a check that reads `ports.acceptRules`
- **WHEN** `calmer doctor --accept-rules` runs
- **THEN** the check sees `true`, and without the flag it sees `false`

#### Scenario: The context cannot accept
- **GIVEN** a context that carries `acceptRules: true` and no flag on the command line
- **WHEN** `calmer doctor` runs
- **THEN** the check sees `false`

#### Scenario: A misspelt flag is a usage error
- **GIVEN** the arguments `--accept-rules --accept`
- **WHEN** `calmer doctor` runs
- **THEN** it exits 2 with the usage line and runs no check

### Requirement: Doctor hooks line: the launcher and the node stage

The Hooks line SHALL say when a launcher is missing, not executable or fails `sh -n`, and when a node stage fails it SHALL name the likely causes: the hook did not run, node is missing from the PATH that the client gives its hooks, node is too old, or the account has no entry in the account database.

**Decisions**: D328, D333

#### Scenario: A truncated launcher is reported
- **GIVEN** a launcher that fails `sh -n`
- **WHEN** `doctor` runs
- **THEN** the Hooks line is red and says the launcher fails `sh -n`

### Requirement: Doctor canary: the PreToolUse stamp is fresh inside a client

Run inside a client on a configured machine, `doctor` SHALL expect the newer of `pre` and the doctor stamp to be younger than 60 s; a missing or older one fails, unless the stamp folder is read-only, which is its own finding. From a plain terminal the result is "not checked", never an error, and where Calmer is not configured it reads "not configured". The canary is a liveness hint and not authentication.

**Decisions**: D346, D349, D695

#### Scenario: A terminal run is not an error
- **GIVEN** `doctor` run from a plain terminal
- **WHEN** it reads the canary
- **THEN** every client reads "not checked"

### Requirement: Doctor canary: the result hook is checked by one comparison

`doctor` SHALL be red when `pre` is more than 10 minutes newer than the newest `post`. With no `post` it is red when `pre` is more than 10 minutes old and reads "not checked yet" when it is younger; with no `pre` it reads "not checked yet". The check runs for every client with a stamp younger than 24 h whose adapter has a result hook, and `doctor` writes nothing.

**Decisions**: D340, D652, D661

#### Scenario: A pause before doctor is not red
- **GIVEN** the last tool call was `calmer doctor` more than 10 minutes after the last `post`
- **WHEN** `doctor` compares the stamps
- **THEN** the doctor stamp is not the newest `pre` and the check is not red

### Requirement: Doctor: the last hook failure and the limit of a hung node

`doctor` SHALL read `state/hook-failed.<client>` and, when the time in it is within 48 hours, print "The hook failed; the last failure was <time>" and state the limit of a hung node: only shell calls on the fallback list are blocked and file edits pass. It only reads the file, which holds one number.

**Decisions**: D355, D428

#### Scenario: A recent failure is shown
- **GIVEN** a failure file with a time of 3 hours ago
- **WHEN** `doctor` runs
- **THEN** it prints the failure time and the hung-node limit

### Requirement: Doctor: a client whose failed-call output is not masked

For a client that has no failed-call event, or whose event cannot replace the text (Claude and Codex), `doctor` SHALL say that the output of a failed call is not masked there; for a client with no result hook it says that results are not masked there. On Codex it says that no result is masked, because `updatedToolOutput` and `updatedMCPToolOutput` are ignored. None of these lines makes the release wait.

**Decisions**: D347, D450

#### Scenario: Codex results are stated as unmasked
- **GIVEN** a Codex client (wave-0 fixture tests/fixtures/live/clients/codex-masking.json)
- **WHEN** `doctor` runs
- **THEN** it says that shell, patch and MCP results are not masked and that the output of a failed call is not masked

#### Scenario: Claude failed-call output is stated
- **GIVEN** a Claude client whose `PostToolUseFailure` accepts only `additionalContext` (wave-0 fixture tests/fixtures/live/clients/claude-masking.json)
- **WHEN** `doctor` runs
- **THEN** it says that the output of a failed call is not masked there

### Requirement: Doctor: rows that a broken hook does not cover

`doctor` SHALL list the rows that have no verb-and-subcommand pair in the fallback list as "not covered while the hook is broken", and with them the part of the protected set that is read at run time: the git config files of `state/git-config-files`, the recorded paths of `node`, `git`, `gh` and `ps`, the catalog that `catalogPath` names on OMP and a client home that its variable moves.

**Decisions**: D318, D461, D462

#### Scenario: A protected-path write through a variable is listed
- **GIVEN** a pattern row with no verb-and-subcommand pair
- **WHEN** `doctor` runs
- **THEN** the row appears under "not covered while the hook is broken"

### Requirement: Doctor clients line: floors and untested versions

The Clients line SHALL be yellow with "locks untested on <client> <version>" for a client newer than its `testedUpTo`, and red only for a failed canary or a version below the minimum. A client below its floor gets a loud warning that its `scoped` authority degrades to `ask`; a client whose `denyForm` is `none` is red with "locks not enforced".

**Decisions**: D071, D138, D327, D437

#### Scenario: A newer client is yellow
- **GIVEN** a client version above `testedUpTo` with a green canary
- **WHEN** `doctor` runs
- **THEN** the Clients line is yellow and not red

### Requirement: Doctor: writes outside the working folder print the exact setting

When worktrees live outside the working folder, `doctor` SHALL print the exact snippet to add (Claude `additionalDirectories`, Codex `writable_roots`) and SHALL never edit a client's configuration.

**Decisions**: D073

#### Scenario: A snippet is printed and nothing is written
- **GIVEN** a worktree root outside the Claude working folder
- **WHEN** `doctor` runs
- **THEN** it prints the `additionalDirectories` entry and leaves the client file unchanged

### Requirement: Doctor Codex lines: the rules apply everywhere

When `~/.codex/rules/calmer.rules` exists, `doctor` SHALL print "Codex rules apply in every project on this machine" and, when merge rules are present, "Codex rules block raw `gh pr merge` in all repos; a `scoped` in-scope merge on Codex goes through `calmer merge`, which asks first".

**Decisions**: D242

#### Scenario: Merge rules add the second line
- **GIVEN** a rules file that holds merge rules
- **WHEN** `doctor` runs
- **THEN** both Codex lines are printed

### Requirement: Doctor Codex lines: the rules path and the best-effort label

`doctor` and the SessionStart banner SHALL compare the path in the Codex rules with the running plugin root and be red on a difference. Until a hook fires and the canary is green on the machine, `doctor` SHALL label the Codex locks "best-effort"; the release waits for the green Codex hook proof.

**Decisions**: D201, D218, D242, D451

#### Scenario: A stale plugin path is red
- **GIVEN** rules that name an older plugin folder
- **WHEN** `doctor` runs
- **THEN** it is red and names both paths

### Requirement: Doctor Codex lines: a red canary names the silent skip

When the Codex canary is red, `doctor` SHALL say that Codex skips a hook that has no trust record until the owner trusts it in `/hooks`, that the interactive CLI prints a warning at startup and `codex exec` prints none, that Codex fails open on a hook error and that a plugin update needs a new trust, and tell the owner to trust the hooks in `/hooks`; `--dangerously-bypass-hook-trust` SHALL NOT be offered as a fix.

**Decisions**: D201, D218, D242

#### Scenario: A red Codex canary tells the owner to trust the hooks
- **GIVEN** a Codex client whose canary is red because its plugin hooks have no trust record (wave-0 fixture tests/fixtures/live/clients/codex-hooks.json)
- **WHEN** `doctor` runs
- **THEN** the line says that Codex skips the hook until it is trusted in `/hooks`, that the interactive CLI warns at startup and `codex exec` does not, that Codex fails open on a hook error, that an update needs a new trust, and tells the owner to trust the hooks in `/hooks`

#### Scenario: The bypass flag is not offered
- **GIVEN** a red Codex canary
- **WHEN** `doctor` prints its advice
- **THEN** it does not name `--dangerously-bypass-hook-trust` as a fix

#### Scenario: The advice of a red Codex canary holds the README sentence
- **GIVEN** a red Codex canary and the README sentence on a hook that has no trust record (RV-1266)
- **WHEN** `doctor` runs
- **THEN** the hooks line holds that sentence character for character and goes on with the words of RV-1269

### Requirement: Doctor: the limits that no hook closes

`doctor` SHALL state, for OMP, that an `eval` cell runs shell commands no `tool_call` event shows and that a later extension can change an allowed call. For every client it SHALL state that a hook-off switch in a file or in managed policy is not seen by the guard, that a pull request rule does not stop an agent whose token may merge (`merge-token`), and that the commands git runs for a leading word or an option are opaque (`opaque-git`). The barrier is the server-side token and rulesets.

**Decisions**: D433, D463, D566

#### Scenario: OMP limits are printed
- **GIVEN** an OMP client (wave-0 fixtures tests/fixtures/live/clients/omp-hooks.json and tests/fixtures/live/clients/omp-nested.json)
- **WHEN** `doctor` runs
- **THEN** it prints the `eval` cell limit, the later-extension limit and the hook-off switch limit

#### Scenario: Every client prints the merge-token and opaque-git limits
- **GIVEN** a machine with Claude, Codex and OMP
- **WHEN** `doctor` runs
- **THEN** it prints the `merge-token` limit and the `opaque-git` limit in the same words as the README limits

### Requirement: Doctor: the timing budgets and the copies of large results

`doctor` SHALL state that the hook timing budgets hold on a quiet machine and that a loaded machine can exceed them, and that a client keeps an unmasked copy of a large result on disk (Claude tool-results files, OMP session artifacts and `details`), that a secret in the part of a long output that the client cut stays in that copy, and that the model reads it only through a masked Read result.

**Decisions**: D330, D335, D347

#### Scenario: The two limits are printed
- **GIVEN** a Claude client (wave-0 fixtures tests/fixtures/live/clients/claude-timing.json and tests/fixtures/live/clients/claude-masking.json)
- **WHEN** `doctor` runs
- **THEN** it prints the quiet-machine limit and the unmasked-copy limit

### Requirement: Doctor: the text filter and the private-name floor

`doctor` SHALL state, in the words of the README, that the text filter does not catch lookalike letters or the invisible letters and marks of its approved sentence, that only a reply refuses the blank Braille cell, and that a private name of five or fewer characters is not found on its own.

**Decisions**: D910, D1143

#### Scenario: The two limits are printed
- **GIVEN** any client
- **WHEN** `doctor` runs
- **THEN** it prints the text filter limit and the private-name floor limit

### Requirement: Doctor: the limit of the path scrub of a contribution

`doctor` SHALL state, in the words of the README, that the failing output of a contribution hides a path outside the home whole only when it is in quotes, when a line number or a closing bracket follows it, or when its last name ends in a file extension at the end of a line or before a colon, a comma or a semicolon, and that a path outside the home with a space in its last name that none of these closes can keep the part of the name after the space.

**Decisions**: D1166

#### Scenario: The limit is printed
- **GIVEN** any client
- **WHEN** `doctor` runs
- **THEN** it prints the approved sentence RV-1136

### Requirement: Doctor: the limit of the word with one slash or one backslash

`doctor` SHALL state, in the words of the README, that the failing output of a contribution does not hide a word with one slash or one backslash and nothing in front of it that marks a path, such as `clients/ACMECORP` or `ACMECORP\a.js`, and that a folder name in such a path can stay.

**Decisions**: D1217

#### Scenario: The limit is printed
- **GIVEN** any client
- **WHEN** `doctor` runs
- **THEN** it prints the approved sentence RV-1235

### Requirement: Doctor: the limit of a private name with a letter glued to it

`doctor` SHALL state, in the words of the README, that the private-strings check finds a name only as a token of six or more characters that no letter touches, so a name of five or fewer characters and a longer name with a letter glued to it, such as `ACMECORPs`, are not found, and how the failing output hides a name.

**Decisions**: D1220

#### Scenario: The limit is printed
- **GIVEN** any client
- **WHEN** `doctor` runs
- **THEN** it prints the approved sentence RV-1170

### Requirement: Doctor: the limit of the missing roadmap roll-up

`doctor` SHALL state, in the words of the README, that the `initiative-roadmap` profile does not roll rows up under a feature or an epic, that Calmer prints no summary of the issues and pull requests under one, and that each child is read on its own.

**Decisions**: D1248

#### Scenario: The limit is printed
- **GIVEN** any client
- **WHEN** `doctor` runs
- **THEN** it prints the approved sentence RV-1172

### Requirement: Doctor: the limit of the main checkout of a repository with no live lease

`doctor` SHALL state, in the words of the README, that Calmer asks before the main checkout of a repository is removed or moved only for a repository that holds a live lease and only when the call runs inside that repository or one of its leased worktrees, and that the main checkout of a repository with no live lease and the .git folders are not asked about from any folder.

**Decisions**: D927, D1252

#### Scenario: The limit is printed
- **GIVEN** any client
- **WHEN** `doctor` runs
- **THEN** it prints the approved sentence RV-1173

### Requirement: Doctor: the limit of a call that is too large to check

`doctor` SHALL state, in the words of the README, that a call with more than 512 files is too large for Calmer to check and is not read (you are asked, and Codex refuses it), and that a call with more than 65,536 characters of shell text is too large for Calmer to check and is refused on every client.

**Decisions**: D1258

#### Scenario: The limit is printed
- **GIVEN** any client
- **WHEN** `doctor` runs
- **THEN** it prints the approved sentence RV-1190

### Requirement: Doctor: the recorded node, git and gh match the PATH

`doctor` SHALL be red when the record in `state/node-path` differs from the `realpath` of the node on PATH, and when an entry of `git`, `gh` or a `ps` entry that came from the PATH differs from the `realpath` that PATH finds, naming both. It writes a missing record only from a terminal when no client is among its ancestors.

**Decisions**: D451, D455, D462, D943

#### Scenario: A swapped node is red
- **GIVEN** a recorded node that differs from the node on PATH
- **WHEN** `doctor` runs
- **THEN** it is red and names both paths

#### Scenario: The match line names only the recorded tools
- **GIVEN** a record that holds node and `ps` and no git or gh entry, and no git or gh on PATH
- **WHEN** `doctor` runs
- **THEN** the ok line names node and `ps` as matching PATH, and a git or gh that PATH finds with no record is a yellow line that tells the user to run `calmer doctor` in a terminal

### Requirement: Doctor: the recorded ps and the account entry

`doctor` SHALL be yellow while the recorded `ps` is neither the `realpath` of `/bin/ps` nor that of `/usr/bin/ps`, and yellow with the other line when the recorded `ps` is one of them and PATH finds a different one. With no `ps` at all, or an account with no entry in the account database, it SHALL be red with the install line of its copy item.

**Decisions**: D536, D550, D736

#### Scenario: A machine with no ps is red
- **GIVEN** neither `/bin/ps` nor `/usr/bin/ps` nor a PATH `ps`
- **WHEN** `doctor` runs
- **THEN** it is red and prints the install line

### Requirement: Doctor: the sentinel and the vanished state

On every run `doctor` SHALL check that the sentinel exists whenever the default home holds a settings file and, when it is missing, be red and say that the user runs `calmer init` in a terminal; `doctor` writes no sentinel. It reports a vanished state and whether it ran in a terminal as information only, because an agent can fake a terminal.

**Decisions**: D214, D244, D581, D738, D942

#### Scenario: Settings without a sentinel are red
- **GIVEN** a default home with a settings file and no sentinel
- **WHEN** `doctor` runs
- **THEN** it is red, names `calmer init` and writes no sentinel

#### Scenario: A sentinel from an earlier release is only reported as old
- **GIVEN** a sentinel holding `configured 2` and settings in `~/.calmer`
- **WHEN** `doctor` runs
- **THEN** it is yellow, says that the home file is from an earlier release and that `calmer init` in a terminal updates it, does not say that the settings are missing or lost, and writes nothing

### Requirement: Doctor: the active switch, the effective authority and the home

`doctor` SHALL print an active `guard` or `secrets` switch with its end time, and one line with the effective authority of every locked action, an action at `allow` marked. A default install has no switch line. It also prints a home other than `~/.calmer` and the home variable of a client while it is set to a folder other than the default. A switch file that is not an object of version 2 with no key but `v`, `guard` and `secrets` gets one warning that no switch is on.

**Decisions**: D547, D553, D561, D1164, D1165

#### Scenario: A switch file with an unknown key is not understood
- **GIVEN** a switch file `{"v": 2, "guard": {"until": <one hour ahead>}, "extra": 1}`
- **WHEN** `doctor` runs
- **THEN** it prints one yellow line that says that Calmer does not understand its switch file and that no switch is on, and no line that says the locks are off, as the hook keeps them on

#### Scenario: A planted all-allow policy shows
- **GIVEN** settings that set every locked action to `allow`
- **WHEN** `doctor` runs
- **THEN** the authority line shows each action as `allow`, marked

### Requirement: Doctor: variables that switch git's hooks off

`doctor` SHALL name the variables of the launch environment that switch git's hooks off or change what git reads, while they are set: the known hook switches of hook-switches.json and each variable of the deny list of the git global options. `XDG_CONFIG_HOME` is named whenever it is set and `HOME` never. A default environment has no such line.

**Decisions**: D511, D547

#### Scenario: HUSKY=0 in the launch environment is named
- **GIVEN** `HUSKY=0` in the environment of the client
- **WHEN** `doctor` runs
- **THEN** a line names `HUSKY`

### Requirement: Doctor: the Secrets line

The Secrets line SHALL show the date and age of the pattern list, a loud warning over 120 days that denies nothing, whether the `secrets` switch is active and until when, and the allowed entries when there are any.

**Decisions**: D314

#### Scenario: An old list warns and denies nothing
- **GIVEN** pattern data 130 days old
- **WHEN** `doctor` runs
- **THEN** it warns loudly and a send is still judged normally

### Requirement: Doctor: the Token line

The Token line SHALL print the class of the token that `gh` uses, read in memory from the prefix of `gh auth token` with `GH_HOST` set to github.com, and never kept, and never the token. A classic or login token gets a warning; the line is advice only, because what a fine-grained token may do cannot be read. The second read of the no-barrier line SHALL pin the host the same way.

**Decisions**: D433, D463, D1238

#### Scenario: A classic token warns
- **GIVEN** a `gh` token with a classic prefix
- **WHEN** `doctor` runs
- **THEN** the line shows the class `classic` and a warning and never the token

#### Scenario: The shell host does not change the token read
- **GIVEN** a shell that exports `GH_HOST` for another host
- **WHEN** `doctor` reads the token for the Token line or for the no-barrier line
- **THEN** `gh auth token` runs with `GH_HOST=github.com`, so the class is the one of the github.com login

### Requirement: Doctor: the Plugin files line

`doctor` SHALL compare the files of the plugin folder that the running calmer.mjs is in, which is the root that launched the hook, with integrity.json; a changed or missing file is red with its path, and a development checkout is "not checked". On OMP this is the proof of the pin. `doctor` does not compare an installed commit sha with the tag. It is a tripwire and not integrity protection.

**Decisions**: D433, D462, D520, D917

#### Scenario: A changed plugin file is red
- **GIVEN** an installed plugin file whose hash differs from integrity.json
- **WHEN** `doctor` runs
- **THEN** the line is red and names the path

### Requirement: Doctor: the deny proof

`doctor` SHALL be yellow for a running client version that has no `state/deny-proved.<client>` proof, and red while `state/deny-ignored.<client>` exists.

**Decisions**: D455, D726

#### Scenario: A new client version has no proof
- **GIVEN** a client version with no proof stamp
- **WHEN** `doctor` runs
- **THEN** the line is yellow

### Requirement: Doctor: a changed tool list and a dropped PATH entry

`doctor` SHALL show a yellow line when the Codex tool list differs from the list in clients.json, which also fails the drift group of `contract:check`. It SHALL warn when `plugins/calmer/skills/calmer/scripts/core/exec.mjs` dropped a relative PATH entry, or an entry below the repo, a worktree or the temp folder, so that a planted `git`, `gitleaks` or `node` is never run.

**Decisions**: D451

#### Scenario: A planted bin folder is reported
- **GIVEN** a PATH entry below a worktree
- **WHEN** `doctor` runs
- **THEN** it warns that the entry was dropped

### Requirement: Doctor: the dropped PATH entries include the worktrees roots

For the dropped PATH entry check, a worktree SHALL be any folder below a worktrees root of the Calmer home: the folder recorded as `worktrees.root` and the `worktrees/` folder inside the home, which a worktree made before the root was recorded still uses. The line SHALL name each dropped entry.

**Decisions**: D852

#### Scenario: A bin folder below the recorded worktrees root is reported
- **GIVEN** a home config that records `/Users/u/Calmer/worktrees` as the worktrees root and a PATH entry `/Users/u/Calmer/worktrees/github.com/o/r/fix-1/bin`
- **WHEN** `doctor` runs
- **THEN** it warns and the line names that entry

#### Scenario: A bin folder below the legacy folder is still reported
- **GIVEN** a home config that records a worktrees root elsewhere and a PATH entry below `worktrees/` inside the Calmer home
- **WHEN** `doctor` runs
- **THEN** it warns that the entry was dropped

### Requirement: Doctor: the worktrees root in use and its overlap with the home

`doctor` SHALL print one line that names the worktrees root in use and says whether it is the root recorded in the Calmer home config or the `worktrees/` folder inside the home because no root is recorded. It SHALL fail that line when the root is the Calmer home, lies inside it or holds it, naming the root, the home and the command that sets another folder, and SHALL never edit the config.

**Decisions**: D852, D895

#### Scenario: The root in use is named
- **GIVEN** a home config that records `/Users/dev/Calmer/worktrees`
- **WHEN** `doctor` runs in a repository with an origin
- **THEN** the line says that worktrees live in that folder and that it is the recorded root

#### Scenario: An overlapping root is red
- **GIVEN** a home config that records a folder inside the Calmer home as the worktrees root
- **WHEN** `doctor` runs in a repository with an origin
- **THEN** the line is red and names that folder, the home and `calmer config set --scope global worktrees.root`

### Requirement: Doctor states each limit as exactly as its probe shows

`doctor` SHALL state each limit in the same words as the README and the approved copy, and a limit sentence that a probe shows to claim more or less than its check does SHALL be changed in `doctor`, in the README, in the approved copy and in the limits fixture together.

**Decisions**: D1095

#### Scenario: A limit line that drifted
- **GIVEN** a `doctor` limit line that differs from the README sentence or from the approved copy
- **WHEN** the tests of the README and of `doctor` run together
- **THEN** they fail and name the line

#### Scenario: The publish-file and git-word limits are the probed words
- **GIVEN** the sentences of RV-1261 and RV-1262
- **WHEN** `doctor` runs on a machine with every client
- **THEN** it prints each of them in the characters of the README, backticks and final period included, and a test fails when a README limit bullet that was not on the list of older bullets differs from every `doctor` line in one character

#### Scenario: The limits of round 6 are the probed words
- **GIVEN** the sentences of RV-1263 to RV-1268
- **WHEN** `doctor` runs on a machine with every client
- **THEN** it prints each of them in the characters of the README, and the sentence that says that Codex hooks mask no result is printed once, by the line that reports a client that ignores a replaced result

### Requirement: Doctor: the broken-hook, nested-client and OMP fallback limits

`doctor` SHALL state, in the words of the README, which calls still deny when the hook is broken and which pass, what a client with another HOME or settings folder passes, and what the OMP fallback list judges while the hook has not loaded; the OMP line is shown only on a machine with OMP.

**Decisions**: D1010, D1295

#### Scenario: The fallback limits are printed

- **GIVEN** a machine with OMP
- **WHEN** `doctor` runs
- **THEN** it prints the lines of RV-1239, RV-1240 and RV-1241, and on a machine without OMP it does not print the OMP line

### Requirement: Doctor: an account with no entry hides no row and shows no raw error

For an account with no entry in the account database, `doctor` SHALL keep the red account row with its install line and exit 1, and SHALL skip each check that cannot run without the account, with the reason that the account database has no entry for this account. No row SHALL show a raw system error. `--all` shows a skipped check.

**Decisions**: D1344

#### Scenario: No entry in the account database

- **GIVEN** an account with no entry in the account database
- **WHEN** `doctor` runs with `--all`
- **THEN** it prints the red account row with the install line, exits 1, names `change-host`, `init-harness` and `work-items` as skipped for that reason, and prints no system error text

### Requirement: Doctor: a terminal run writes the git config record

`doctor` SHALL write the `git-config-files` record when it runs in a terminal that no agent started and git names at least one config file, so that the authority row is not red for a missing record after `init` and `doctor`. A run that an agent started SHALL write no record.

**Decisions**: D1345

#### Scenario: Doctor in a terminal writes the record

- **GIVEN** no `git-config-files` record
- **WHEN** `doctor` runs in a terminal
- **THEN** the record exists and the authority row reports the files that git reports, and a run outside a terminal leaves the record missing
