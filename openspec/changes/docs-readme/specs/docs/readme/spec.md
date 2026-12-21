## Purpose

The README is the owner's install manual and the user's first honest account of what Calmer does, writes and cannot stop; this capability defines its structure, the per-client install pages and the stated limits, so that every claim in them can be checked against the repository.

## ADDED Requirements

### Requirement: The README names the product and the supported host

The README SHALL be titled "Calmer — makes parallel AI agent work calmer" and SHALL say that GitHub is supported now and other hosts come later.

**Decisions**: D101

#### Scenario: The first lines

- **GIVEN** `README.md`
- **WHEN** its title and first section are read
- **THEN** the title is "Calmer — makes parallel AI agent work calmer" and GitHub is named as the supported host

### Requirement: The README is self-contained and links one page per client

`README.md` SHALL be self-contained and stay under 300 lines by linking one page per client, `docs/install/<client>.md`, each under 300 lines.

**Decisions**: D007, D135

#### Scenario: A page over the cap

- **GIVEN** an install page of 301 lines
- **WHEN** the docs guard runs
- **THEN** it fails and names the page

### Requirement: Each client page holds the commands, the init walk-through and the home

Each client page SHALL hold the exact commands of that client, the init walk-through with the three places (your defaults, organization and project), the home tree with the line that the Calmer home must not live on NFS or a cloud-synced folder, and the line that Calmer needs the `ps` program and an account with an entry in the account database and a home folder.

**Decisions**: D391, D536, D990

#### Scenario: A client page

- **GIVEN** the install page of any of the three clients
- **WHEN** it is checked
- **THEN** it holds the walk-through, the home tree, the NFS line and the `ps` line

### Requirement: Doctor proves the ps lookup, not the presence of a file named ps

The doctor check `docs-readme.ps` SHALL run the same client-ancestor lookup as `calmer init`, starting at the doctor's own process with the `ps` that init would record, and SHALL report a warning that names BusyBox and procps when that lookup cannot answer, and not report the `ps` program as met because a file of that name is on the PATH.

**Decisions**: D536, D1171

#### Scenario: BusyBox ps on a machine with no process table

- **GIVEN** a `ps` that exits 1 when it is given `-p` and no readable `/proc`
- **WHEN** `calmer doctor` runs
- **THEN** the `ps` line is a warning that names BusyBox and procps, and with a readable `/proc` the line is ok

### Requirement: Install and update use the tag and each client's own commands

The README SHALL list each client's own install and uninstall commands, installing the plugin from the GitHub tag `v<package version>` so that npm and GitHub-source installs run identical code (Codex with `auto_update=false` and a pinned `ref`, OMP with the object-form pin naming the tag and not `main`), the npm path for the command line (`npm i -g @ctxr/calmer` or `npx @ctxr/calmer`) beside each client's command, and updating with a pinned ref.

**Decisions**: D007

#### Scenario: The OMP command

- **GIVEN** the OMP install command in the README
- **WHEN** it is read
- **THEN** it names the tag ref and not `main`

#### Scenario: Codex

- **GIVEN** the Codex install command
- **WHEN** it is read
- **THEN** it sets `auto_update=false` and a pinned `ref`

### Requirement: The README puts the OMP marketplace step first

The README SHALL give `marketplace add` before the plugin install on OMP and SHALL say that an install without it falls back to the npm registry, which is not the tagged GitHub source.

**Decisions**: D007

#### Scenario: The OMP steps

- **GIVEN** the OMP install steps in the README
- **WHEN** they are read in order
- **THEN** `marketplace add` comes first and the npm fallback of an install without it is stated

### Requirement: The README gives a verify step and a residue list for uninstall

The README SHALL give the verify step, "ask your agent to run `calmer doctor` and show the output verbatim", and for each client its own uninstall command with the residue list for both install paths: the Codex rules file that `init` wrote, `~/.calmer` and its sentinel, the pins under `refs/calmer/pruned` (`calmer cleanup` never removes them), and the worktrees that `cleanup` kept, with a line to run `calmer cleanup` first, which removes merged worktrees with no unsaved work.

**Decisions**: D007, D214, D990

#### Scenario: A user who wants no trace

- **GIVEN** the README's uninstall section
- **WHEN** it is followed
- **THEN** it says to run `calmer cleanup` first and lists the three residues

### Requirement: The README explains the two switches and their stated limit

The README SHALL show the two switch commands, `calmer config guard off` and `calmer secrets off`, as terminal commands that last one hour by default and 24 hours at most, with their stated limit: a program that detaches itself can run them or `calmer init` on a machine that is not yet set up.

**Decisions**: D547

#### Scenario: The switch section

- **GIVEN** the README
- **WHEN** the switch section is read
- **THEN** both commands, the default and maximum time and the stated limit are present

### Requirement: The README recommends a separate agent token and calls integrity.json a tripwire

The README SHALL hold a section that recommends a separate fine-grained agent token with no merge right and no default-branch write (naming the extra right of the `scoped` merge card and the ruleset that requires a pull request and the checks) and SHALL say that integrity.json is a tripwire and not a proof; `doctor` shows the token class.

**Decisions**: D433, D463

#### Scenario: The token section

- **GIVEN** the README
- **WHEN** the token section is read
- **THEN** it recommends a separate token, names the merge right of `scoped` and says the recommendation is not a requirement

### Requirement: The honest limit opens with what the locks are

The README's honest-limit section SHALL open by saying that the locks are a guard rail and not a security boundary, and SHALL name the agent token and the rulesets as the barrier against an agent that gets past the hooks.

**Decisions**: D433, D463

#### Scenario: The first lines of the limit section

- **GIVEN** the honest-limit section
- **WHEN** its opening is read
- **THEN** it says guard rail first and names the token and the rulesets

### Requirement: The README states the limits of the locks

The README SHALL state that on Codex a write above the input-size limit has no yes-path and that the user writes the file in a terminal; that on every client a hung node lets file edits through; that a file or ref can change between the check and the command; that a program can run a command in ways the text of a call does not show; and that another plugin's parallel result hook is outside Calmer.

**Decisions**: D347, D486, D491, D512, D549

#### Scenario: A listed limit is missing

- **GIVEN** a README with no line about the hung node
- **WHEN** the docs guard compares it with the limit list
- **THEN** it fails and names the missing limit

### Requirement: The README states the limits of the Codex locks

The README SHALL state that Codex skips a hook that has no trust record until the owner trusts it in `/hooks` and fails open on a hook error; that Codex runs no hook for a hosted tool, a direct call of an MCP App or the input of `write_stdin`, and the hook does not see the `workdir` of a shell call; and that Codex hooks mask no result and Calmer sends no other reply that hides one.

**Decisions**: D347, D450

#### Scenario: An untrusted Codex hook

- **GIVEN** a README with no line that Codex skips an untrusted hook until the owner trusts it
- **WHEN** the docs guard compares it with the limit list
- **THEN** it fails and names the missing limit

#### Scenario: Codex output

- **GIVEN** a README that says Codex shell output is masked
- **WHEN** the docs guard compares it with the limit list
- **THEN** it fails (wave-0 fixture tests/fixtures/live/clients/codex-hooks.json)

### Requirement: The README states the limits of failed calls and on-disk copies

The README SHALL state that the output of a failed call is not masked on Claude Code and Codex, and that a client keeps an unmasked copy of a large result on disk (Claude `tool-results/<id>.txt`, OMP session artifacts and `details`), so a secret in the part of a long output that the client cut stays in that copy and the model reads it only through a masked Read result.

**Decisions**: D347, D310

#### Scenario: A failed call and a cut output

- **GIVEN** a README with no line on the unmasked copy of a large result
- **WHEN** the docs guard compares it with the limit list
- **THEN** it fails and names the missing limit

### Requirement: The README states the limits of permission modes, OMP and client switches

The README SHALL state that Claude's `bypassPermissions` and `acceptEdits` get a deny where Claude would ask; that on OMP an `eval` cell runs shell commands that no `tool_call` event shows and an extension that loads after Calmer (`-e, config.yml`) can change a call after Calmer allowed it, the barrier being the server-side token and rulesets; and that a client switch in a file or managed policy (OMP `disabledExtensions`, a project `extensions` list) is not visible to the guard.

**Decisions**: D463, D499

#### Scenario: An OMP eval cell

- **GIVEN** a README with no line that an OMP `eval` cell is outside stage 1
- **WHEN** the docs guard compares it with the limit list
- **THEN** it fails and names the missing limit

### Requirement: The README states that the timing budgets hold on a quiet machine

The README SHALL state that the hook timing budgets hold on a quiet machine and that a loaded machine can exceed them.

**Decisions**: D335

#### Scenario: A loaded machine

- **GIVEN** a README with no line on the timing budgets and load
- **WHEN** the docs guard compares it with the limit list
- **THEN** it fails and names the missing limit

### Requirement: The README states the limits of secret masking

The README SHALL state that the text filter does not catch lookalike letters or the invisible letters and marks of its approved sentence, and that only a reply refuses the blank Braille cell; that the push scan trusts the local remote-tracking refs and the cleared records, which anything that runs as the user can change once it is past the protected-path ask, and does not check a value that exists only in the environment; and that GitHub push protection and `calmer secrets scan` are the cover.

**Decisions**: D347, D1143

#### Scenario: The push scan limit

- **GIVEN** the README
- **WHEN** the secret-masking limits are read
- **THEN** the push scan trust, the environment-only value and the two covers are stated

#### Scenario: The text filter limit

- **GIVEN** the README
- **WHEN** the secret-masking limits are read
- **THEN** the invisible code points of the approved sentence RV-1237 and the Braille rule are stated in its words

### Requirement: The README states the floor of a private name

The README SHALL state that the private-strings check finds a name from the machine of the user only as a token of six or more characters that no letter touches, so a private name of five or fewer characters and a longer name with a letter glued to it, such as `ACMECORPs`, are not found, how the failing output hides a name, and that a home path, a host, an owner and repository pair and an address are found at any length.

**Decisions**: D910, D1220

#### Scenario: The floor

- **GIVEN** the README
- **WHEN** the secret-masking limits are read
- **THEN** the floor of six characters, the rule that no letter touches a name and the names that are found at any length are stated in the words of the approved sentence RV-1170

### Requirement: The README states that the roadmap profile rolls no row up

The README SHALL state that the `initiative-roadmap` profile does not roll rows up under a feature or an epic, that Calmer prints no summary of the issues and pull requests under one, and that each child is read on its own, in the words of the approved sentence RV-1172.

**Decisions**: D1248

#### Scenario: The roll-up limit

- **GIVEN** the README
- **WHEN** the limits are read
- **THEN** the roadmap roll-up limit is stated in the words of the approved sentence RV-1172

### Requirement: The README states that the main checkout is asked about only for a repository that holds a live lease

The README SHALL state that Calmer asks before the main checkout of a repository is removed or moved only for a repository that holds a live lease and only when the call runs inside that repository or one of its leased worktrees, and that the main checkout of a repository with no live lease and the .git folders are not asked about from any folder, in the words of the approved sentence RV-1173.

**Decisions**: D927, D1252

#### Scenario: The live-lease condition

- **GIVEN** the README
- **WHEN** the limits are read
- **THEN** the main checkout limit and its live-lease condition are stated in the words of the approved sentence RV-1173

### Requirement: The README states that a shell text that is too large to check is refused

The README SHALL state that a call with more than 512 files is too large for Calmer to check and is not read (you are asked, and Codex refuses it), and that a call with more than 65,536 characters of shell text is too large for Calmer to check and is refused on every client, in the words of the approved sentence RV-1190.

**Decisions**: D1258

#### Scenario: The shell text limit

- **GIVEN** the README
- **WHEN** the limits are read
- **THEN** the too-large limit is stated in the words of the approved sentence RV-1190

### Requirement: The README states the limit of the path scrub of a contribution

The README SHALL state that the failing output of a contribution hides a path outside the home of the user whole only when it is in quotes, when a line number or a closing bracket follows it, or when its last name ends in a file extension at the end of a line or before a colon, a comma or a semicolon, and that a path outside the home with a space in its last name that none of these closes can keep the part of the name after the space, in the words of its approved sentence.

**Decisions**: D1166

#### Scenario: The unclosed path

- **GIVEN** the README
- **WHEN** the secret-masking limits are read
- **THEN** the three closers and the part of the last name that can stay are stated in the words of RV-1136

### Requirement: The README states that a word with one slash or one backslash is not hidden from the failing output

The README SHALL state that the failing output of a contribution does not hide a word with one slash or one backslash and nothing in front of it that marks a path, such as `clients/ACMECORP` or `ACMECORP\a.js`, and that a folder name in such a path can stay, in the words of its approved sentence.

**Decisions**: D1217

#### Scenario: The single-separator word

- **GIVEN** the README
- **WHEN** the secret-masking limits are read
- **THEN** the word with one slash or one backslash and the folder name that can stay are stated in the words of RV-1235

### Requirement: The README states that typed pushes and data age are not covered

The README SHALL state that a push typed by the user is not scanned, and that the secret and pattern data age between releases.

**Decisions**: D347, D615

#### Scenario: The two further limits

- **GIVEN** the README
- **WHEN** the secret-masking limits are read
- **THEN** it says a push typed by the user is not scanned and the data ages between releases

### Requirement: The README holds a generated table of what Calmer writes

The README SHALL hold the table "What Calmer writes", generated from the footprint test whose allowlist lists every state file of the home tree, with a row each for the home, the sentinel, the user repository's `.git`, the user repository's files, client config, GitHub, and the Calmer upstream on GitHub, and the line that uninstalling leaves plain git and home files.

**Decisions**: D118

#### Scenario: A state file not in the tree

- **GIVEN** a command that writes a state file the home tree does not list
- **WHEN** the footprint test runs
- **THEN** it fails

#### Scenario: A table that drifted

- **GIVEN** a README table that differs from the generated one
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The local rows of the table name the exact writes

The table SHALL state, for the home folder, the sentinel `~/.calmer.configured`, the user repository's `.git`, the user repository's files and client config, exactly what Calmer writes there, by which command and under which condition.

**Decisions**: D118, D547

#### Scenario: The rows

- **GIVEN** the table
- **WHEN** its local rows are read
- **THEN** the home folder holds the tree and every state file (the managed clone and the bundles of a contribution only after an explicit yes at `contribute start`) from the first `init` or `config set`; the sentinel is one line with the home path and no secret, written by `calmer init` in a terminal, once; the repository `.git` holds worktree metadata, the lock reason and local-only `refs/calmer/pruned/*`, written by `work` and `cleanup`; the repository files hold nothing except `.github/ISSUE_TEMPLATE/*` after an explicit yes at Q2.3; client config holds `~/.codex/rules/calmer.rules` after a preview and a yes

#### Scenario: A default install

- **GIVEN** a user who answered no at Q2.3
- **WHEN** they read the table
- **THEN** it says that no file is written in their repositories

### Requirement: The GitHub rows of the table name the exact writes

The table SHALL state that on GitHub Calmer does only what a command of the active profile does, through the request layer, on explicit commands, and that in the Calmer upstream it writes a fork under the user's login, one push to it and one pull request or issue in `ctxr-dev/calmer`, only through `contribute send --apply` after the preview and a yes, and nothing in the user's own repositories.

**Decisions**: D118

#### Scenario: The upstream row

- **GIVEN** the table
- **WHEN** the upstream row is read
- **THEN** it names the fork, the single push, the single pull request or issue and the command that makes them

### Requirement: The README tells what contribute does from the frozen copy

The README's contribute paragraph SHALL be written from the six contribute texts that `tests/fixtures/copy/approved.md` freezes, so that it does not wait for the contribute change.

**Decisions**: D299

#### Scenario: A paragraph that drifted from the copy

- **GIVEN** a README paragraph that differs from the approved texts
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: Docs use plain language and every cited path and command exists

All docs SHALL be written in English in plain language for readers who know none of Calmer's terms, and the prose-claims gate SHALL check that every cited path and command exists.

**Decisions**: D135, D168

#### Scenario: A doc cites a missing command

- **GIVEN** a doc that names a command that the CLI does not have
- **WHEN** the prose-claims gate runs
- **THEN** it fails and names the doc and the command

### Requirement: The README states each limit in the words of doctor and of the approved copy

The README SHALL state each limit in the same words as `doctor` and the approved copy, and a sentence that a probe shows to claim more or less than its check does SHALL be changed in the README, in `doctor`, in the approved copy and in the limits fixture together.

**Decisions**: D1095

#### Scenario: A limit sentence that drifted

- **GIVEN** a README limit sentence that differs from the `doctor` line or from the approved copy
- **WHEN** the docs tests run
- **THEN** they fail and name the sentence

#### Scenario: The publish-file and git-word limits

- **GIVEN** the README
- **WHEN** the limits are read
- **THEN** the sentences RV-1261 and RV-1262 are stated in their words

#### Scenario: The send-text, folder, variable and Codex limits

- **GIVEN** the README
- **WHEN** the limits are read
- **THEN** the sentences RV-1263, RV-1264, RV-1265, RV-1266, RV-1267 and RV-1268 are stated in their words

### Requirement: The README states what the broken-hook fallback, the nested client and the OMP fallback list pass

The README SHALL state which calls still deny when the hook is broken and which pass, what a client with another HOME or settings folder passes, and what the OMP fallback list judges while the hook has not loaded.

**Decisions**: D1010, D1295

#### Scenario: The fallback limits

- **GIVEN** the README
- **WHEN** the limits are read
- **THEN** the sentences RV-1239, RV-1240 and RV-1241 are stated in their words
