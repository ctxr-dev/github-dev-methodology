## Purpose

The hook layer of Calmer's locks for Claude Code and Codex: one fail-closed launcher, its line protocol with node, the inline wrapper and the generated fallback that keep a broken hook from locking ordinary work, the stamps, the switch read and the timing numbers.

## ADDED Requirements

### Requirement: Launcher: one shell file serves every client

The launcher SHALL be one `sh` file started in exec form as `launcher.sh --client <id>`. It SHALL fail closed and print only with `printf '%s\n'`, never `echo`. Its test SHALL run under `dash`, `bash` and the platform `sh` with reasons that hold `\n`, `\c`, `\\`, `%` and `\u001b`.

**Decisions**: D312, D349, D356

#### Scenario: A hostile reason survives every shell
- **GIVEN** a reason that holds `\n`, `\c`, `\\`, `%` and `\u001b`
- **WHEN** the launcher test runs under `dash`, `bash` and the platform `sh`
- **THEN** the launcher prints the same bytes under each shell

### Requirement: Launcher: an unconfigured machine exits before node

The launcher SHALL look for the sentinel in the home that the account database gives, through the shell `~<user>` expansion for the name that `/usr/bin/id -un` prints, and never through `$HOME`. With no sentinel it SHALL exit 0, write nothing and start no node. A test SHALL show identical decisions with and without this step.

**Decisions**: D208, D555, D742

#### Scenario: A planted HOME does not move the sentinel
- **GIVEN** a sentinel planted under `/tmp/h` and `HOME=/tmp/h` in the hook's environment
- **WHEN** a call reaches the launcher
- **THEN** the launcher reads the sentinel of the account's home and not the planted one

### Requirement: Hook: node runs on every call of a configured machine

With a sentinel, node SHALL run on every call, Edit, Write and MCP calls included, and decide; no shell prefilter exists. The not-configured exit of the launcher is the only early exit.

**Decisions**: D326, D335

#### Scenario: A write call reaches node
- **GIVEN** a configured machine
- **WHEN** an Edit call is made
- **THEN** node judges it and the launcher does not skip it

### Requirement: Launcher protocol: node answers with one JSON line and END

Node SHALL print exactly one line, `{"d":"allow"}`, `{"d":"deny","r":"<reason>"}` or `{"d":"ask","r":"<reason>"}`, then `END`. The launcher SHALL read those two lines, match the answer by its prefix, decode no field and stop. Any other output is a node-stage failure. It SHALL exit 0 with empty standard output only for `allow`.

**Decisions**: D345, D349, D685, D695

#### Scenario: A second answer is ignored
- **GIVEN** node prints a deny line, `END` and then an allow line
- **WHEN** the launcher reads the output
- **THEN** the first answer stands and the call is denied

#### Scenario: A missing END is a failure
- **GIVEN** node exits after an allow line with no `END`
- **WHEN** the launcher reads the output
- **THEN** the launcher takes the node-stage failure path and never allows

### Requirement: Launcher protocol: the deny form is the client's own

The launcher SHALL decide in the one form that the client's `ClientAdapter.denyForm` names: `exit2` (exit 2 and the line `calmer: <reason>` first on standard error) or `json` (a JSON deny on standard output with exit 0), never both. A test SHALL require that the launcher emits exactly that form for each client.

**Decisions**: D318, D334, D345

#### Scenario: Claude ignores standard output of an exit 2
- **GIVEN** a client whose `denyForm` is `exit2`
- **WHEN** the launcher denies a call
- **THEN** it writes `calmer: <reason>` first on standard error and no JSON on standard output

### Requirement: Hook reasons: a rule id and fixed wording only

Node's answer writer SHALL `\u`-escape every character outside printable ASCII and cut the reason at `REASON_MAX`, 400 characters. A reason SHALL be the rule id and the fixed wording of copy.json. Its slots SHALL take only a bounded integer, an escaped and capped label, an id of an existing record or a name from the closed action list. No fragment of the call is echoed.

**Decisions**: D349, D351, D693, D701, D703

#### Scenario: A reason cannot forge an answer
- **GIVEN** a label that holds a newline, `END` and `{"d":"allow"}`
- **WHEN** node writes a deny that carries the label
- **THEN** the output is one line with the characters escaped, and the call stays denied

### Requirement: Hook: a node-stage failure takes the broken-launcher path

A node-stage failure (node missing from the hook's PATH, too old, a crash or a signal before `END` other than the watchdog's own stop, a failed home lookup, output of any other shape) SHALL overwrite `state/hook-failed.<client>` with the time, best effort, and make the launcher exit 70 with no `calmer:` line. A deny or ask that node answered is never a failure.

**Decisions**: D333, D428, D695

#### Scenario: Node is missing from the PATH
- **GIVEN** a PATH that holds no node
- **WHEN** a call reaches the launcher
- **THEN** the launcher exits 70 and the failure file holds the time of the failure

### Requirement: Launcher: the watchdog of the node stage

On the PreToolUse entry the launcher SHALL run a watchdog of about 50 s, which is more than the 40 s deadline of node and less than the entry's `timeout` of 60 s. The watchdog's output SHALL go to `/dev/null`; the launcher SHALL kill it after it has checked that the pid is still its own `sleep`, and SHALL answer at once after `END`. When the watchdog stops node, the launcher SHALL stamp `state/hook-failed.<client>` and deny with the too-slow reason, never allow.

**Decisions**: D340, D346, D696, D1095

#### Scenario: A healthy call returns at once
- **GIVEN** node answers within the deadline
- **WHEN** the real launcher runs through a pipe
- **THEN** it returns in under one second and leaves no child that holds the hook's output open

#### Scenario: A node that never answers is denied as too slow
- **GIVEN** a node that does not answer
- **WHEN** the watchdog of the launcher stops it on Claude, Codex or OMP
- **THEN** the call is denied with the too-slow reason (exit 2 in the exit-2 form), the failure file holds the time, and the launcher does not exit 70

### Requirement: OMP: a check that outlives its watchdog blocks the call as too slow

The OMP extension SHALL block a call whose check has not answered when its watchdog of about 50 s ends, with the too-slow reason, stamp `state/hook-failed.omp`, and never allow it. A synchronous `decide` cannot be cut by that timer, so only the caps of the judge keep it inside the watchdog; the README and `doctor` state this limit.

**Decisions**: D1020, D1095, D1096

#### Scenario: A late OMP check is blocked as too slow
- **GIVEN** a check that has not answered when the watchdog ends
- **WHEN** the OMP extension handles the call
- **THEN** it returns a block with the too-slow reason and `state/hook-failed.omp` holds the time

### Requirement: Hook: deadline and size of a PreToolUse input

Node SHALL anchor one deadline of about 40 s at the start of its process, as a backstop for the reads that wait, and set an input-size limit of about 24 MB that applies to PreToolUse only. Above the limit a write or send-class tool (every tool but `Read`, `Grep` and `Glob`, MCP tools included) gets `ask` with "too large to check", and Codex gets `deny`; the other tools pass. A late judgement gets `ask` with "too slow to check"; the answer is always node's own.

**Decisions**: D350, D356, D702, D1021

#### Scenario: A 60 MB MCP body is never allowed
- **GIVEN** a PreToolUse payload of 60 MB for an MCP tool
- **WHEN** the real wrapper and launcher run
- **THEN** the call is asked (Codex: denied) inside the hook's `timeout` and never allowed

### Requirement: Hook: the work of the judge is bounded before it starts

The hook SHALL answer "too large to check" before it judges a shell text of more than 65,536 characters or a call that names more than 512 files (patch and file-tool paths). A shell text over the limit SHALL be denied on every client, never asked, as it may be a send. For files Claude asks (denies with the terminal reason in a mode that cannot ask), Codex denies, OMP asks. A text of exactly 65,536 characters and a patch of exactly 512 files SHALL be judged. These two limits are a stated limit.

**Decisions**: D1020, D1024, D1258, D702

#### Scenario: A shell text over the limit is never judged
- **GIVEN** a shell text of 65,537 characters, and one of exactly 65,536 characters
- **WHEN** each is sent to the hook of Claude, Codex and OMP
- **THEN** the first is denied, never asked, with "too large to check" in seconds, whatever its shape, and the second is judged

#### Scenario: A patch that names too many files is never judged
- **GIVEN** a Codex patch that adds 600 files, and one that adds 500
- **WHEN** each is sent to the hook
- **THEN** the first is denied with "too large to check" and the second is judged

#### Scenario: Claude in a mode that cannot ask denies a call with too many files
- **GIVEN** a call that names 513 files in `bypassPermissions` mode
- **WHEN** the hook of Claude answers
- **THEN** it denies with the terminal reason of the rule `too-large`

#### Scenario: An inline send body over the limit is denied, never asked
- **GIVEN** `gh issue comment 5 -b` with a body that takes the shell text over 65,536 characters
- **WHEN** the hook of Claude (in any mode), Codex and OMP answers
- **THEN** each denies with "too large to check", and none asks

### Requirement: Hook: the shell text limit counts characters

The limit of 65,536 characters on a shell text SHALL count code points, so a text of 65,536 characters is judged also when each character takes two UTF-16 units (emoji), and a text of 65,537 characters is "too large to check" in any script.

**Decisions**: D1256

#### Scenario: A shell text of emoji is counted by character
- **GIVEN** a shell text of exactly 65,536 emoji, and one of 65,537
- **WHEN** each is sent to the hook of Claude, Codex and OMP
- **THEN** the first is judged and the second is "too large to check"

### Requirement: Hook: a malformed shell payload is denied on every client

A shell call whose command is not a non-empty string, and any call whose working folder is not a non-empty string, SHALL be denied with the payload canary reason on Claude, Codex and OMP, before the judge runs. An OMP eval whose `command_text` is the empty string holds no shell command and SHALL be judged.

**Decisions**: D1023, D702

#### Scenario: A command that is not a string is denied everywhere
- **GIVEN** a shell payload whose command is missing, `null`, a number, an array or an object
- **WHEN** each is sent to the hook of Claude, Codex and OMP
- **THEN** each is denied with the payload canary reason and none is allowed

#### Scenario: A working folder that is not a string is denied
- **GIVEN** a shell payload with `echo hi` and a `cwd` that is missing, `null`, empty or a number
- **WHEN** each is sent to the hook of every client
- **THEN** each is denied with the payload canary reason

#### Scenario: An OMP eval with no shell command is judged
- **GIVEN** an OMP `eval` call whose `command_text` is the empty string
- **WHEN** the hook judges it
- **THEN** it is allowed, and `echo hi` is allowed on every client

### Requirement: Hook: provider data comes from the composition root

The hook SHALL take the static guard patterns and the scope facts of a `scoped` lock decision from the production registry that `plugins/calmer/skills/calmer/scripts/bootstrap.mjs` exports, and no file under `plugins/calmer/skills/calmer/scripts/clients/` SHALL import a provider file. The hosts that a provider owns SHALL come from `provider.github.hosts` of the effective configuration.

**Decisions**: D222, D036, D350

#### Scenario: A scoped merge reads its scope facts once
- **GIVEN** `permissions.merge` is `scoped` and a registry whose host entry owns the host of the repository
- **WHEN** the hook judges `gh pr merge 5` with a match-head commit
- **THEN** the provider is created once with one transport, and a pull request that holds the scope is allowed

### Requirement: Hook: the scope read is lazy and ends before the deadline

The hook SHALL create the provider only when a `scoped` decision asks for scope facts, with one transport that makes no call before the read. The read SHALL get a `maxWaitMs` that is the time left before the deadline of the hook minus a margin of 1 s, and never more than 30 s, so that a slow read makes the lock ask with its own reason and not "too slow to check".

**Decisions**: D222, D350

#### Scenario: A call that no scoped lock judges builds no provider
- **GIVEN** a registry and the call `ls`
- **WHEN** the hook judges it
- **THEN** no provider is created and no request is made

#### Scenario: A slow read is dropped near the deadline
- **GIVEN** a hook whose 40 s deadline is nearly spent and a scope read that takes longer than the time left minus 1 s
- **WHEN** a `scoped` merge asks for the scope facts
- **THEN** the read is dropped and the lock asks, and the same read finishes when time is left

### Requirement: Launcher contract: one table for the exit codes and tokens

The exit codes of the launcher (0, 2 with the `calmer:` line, 70, every other code as broken), the protocol tokens, `REASON_MAX` and the list of cleared variables SHALL live in launcher-contract.mjs only. Node's answer writer, hook-wiring.mjs and the `COMPATIBILITY.md` generator SHALL import it, and the launcher test SHALL run launcher.sh against every exit and shape of the table.

**Decisions**: D345, D356, D663, D699

#### Scenario: A changed exit code fails a test
- **GIVEN** the table changes an exit code
- **WHEN** the launcher test runs
- **THEN** it fails until the wrapper and the document are regenerated

### Requirement: Launcher hardening: the recorded node runs

The launcher SHALL run the node that `state/node-path` records and never the node that PATH finds. `calmer init`, `calmer doctor` and `npm run dev:bootstrap` SHALL write the record only when it is missing and only from a terminal; they never replace it silently and the hook writes none. A missing, unreadable or non-executable record is a node-stage failure.

**Decisions**: D451, D455, D462

#### Scenario: A stub node on the PATH is not run
- **GIVEN** a stub `node` first on the hook's PATH that writes a marker file
- **WHEN** a call reaches the launcher
- **THEN** the recorded node answers and the marker file is not written

### Requirement: Launcher hardening: launch variables are cleared

Before it starts node the launcher SHALL clear `NODE_OPTIONS`, `NODE_PATH`, `NODE_EXTRA_CA_CERTS`, `LD_PRELOAD` and `DYLD_INSERT_LIBRARIES`. The list lives in launcher-contract.mjs, and a test compares it with the launcher.

**Decisions**: D451, D455

#### Scenario: NODE_OPTIONS never reaches node
- **GIVEN** `NODE_OPTIONS=--import=file:///tmp/e.mjs` in the hook's environment
- **WHEN** the launcher starts node
- **THEN** node starts without it

### Requirement: Home: the hooks read the home from the sentinel only

The launcher, the hook and the OMP extension SHALL take the Calmer home from the sentinel and from nothing else. They read neither `CALMER_HOME`, nor `CALMER_GUARD`, nor `CALMER_SECRETS`, and no `HOME` word or export moves the sentinel.

**Decisions**: D547, D555, D742

#### Scenario: An environment home changes nothing
- **GIVEN** `CALMER_HOME` set to a planted folder in the environment of a call
- **WHEN** a hook judges the call
- **THEN** it reads the home that the sentinel names

### Requirement: Launcher: a sentinel or a node record that cannot be read is a node-stage failure

The launcher SHALL read the sentinel and the node record inside a brace group whose standard error goes to `/dev/null`, so that a sentinel that is a symlink to nothing, or a missing node record, ends in exit 70 and prints nothing on standard error. The message of the shell never reaches the client.

**Decisions**: D1241

#### Scenario: A dangling sentinel link and a missing node record print no shell message
- **GIVEN** a sentinel that is a symlink to a path that does not exist, or a sentinel with no node record in the state folder
- **WHEN** the launcher runs a PreToolUse call in `dash`, `bash` or `sh`
- **THEN** it exits 70 with empty standard output and empty standard error

### Requirement: Stamps: one number per file, written after END

After it has read `END` the launcher SHALL write, best effort, one file per fact in `<home>/state/`, each holding one time as a number, by a temporary file and a rename: `hook-pre.<client>` only after an `allow`, `hook-doctor.<client>` instead of it when node marked the call `{"d":"allow","k":"doctor"}`, and `hook-post.<client>` for the result entries. A failed write never changes a decision and a corrupt file reads as absent.

**Decisions**: D346, D349, D695

#### Scenario: A denied call leaves no pre stamp
- **GIVEN** a call that node denies
- **WHEN** the launcher answers
- **THEN** it writes no `hook-pre.<client>` file

#### Scenario: A decoy does not stamp doctor
- **GIVEN** the call `echo calmer doctor; ls`
- **WHEN** node judges it
- **THEN** node does not mark it as a doctor call

### Requirement: Stamps: the OMP extension writes the same files

The OMP extension SHALL write the stamp and failure files by the same rules as the launcher. One fixture of stamp and failure-file cases (one number per file, an atomic write, `pre` only for an `allow`, the doctor stamp, a later failure overwriting the failure file) SHALL run against `launcher.sh` and against the extension, and `doctor` SHALL read what both write.

**Decisions**: D349, D695

#### Scenario: Both writers pass one fixture
- **GIVEN** the stamp fixture
- **WHEN** it runs against the launcher and the extension
- **THEN** both leave files that `doctor` reads alike

### Requirement: Switch: the hook honours the switch file only inside its end time

The hook SHALL read `<home>/state/switch.json`, `{"v": 2, "guard": {"until": <ISO time>}, "secrets": {"until": <ISO time>}}` with each switch key optional, once per call, and honour a switch only while its `until` time lies in the future and not more than 24 hours ahead. A passed time, a time further ahead, a file that does not parse, a file whose `v` is not 2 and an unknown key leave the switch off, so the locks stay on. A switch needs no restart.

**Decisions**: D547, D739

#### Scenario: A far-future time is ignored
- **GIVEN** a switch file whose end time is 48 hours ahead
- **WHEN** the hook reads it
- **THEN** the locks stay on

### Requirement: Probe: calmer probe is always denied and proves the deny

`calmer probe` SHALL be a no-op that the hook always denies. When the hook denies the bare form (the call text `calmer probe` or its long form with the script path, and nothing else) it SHALL write `state/deny-proved.<client>` with the client's version and the call id; the result hook SHALL write `state/deny-ignored.<client>` and remove the proof when it sees a result for that call.

**Decisions**: D455, D462, D726

#### Scenario: A client that runs the denied probe is caught
- **GIVEN** a client that runs the probe despite the deny
- **WHEN** the result hook sees its result
- **THEN** it writes the deny-ignored stamp and removes the proof

### Requirement: SessionStart: the lines the launcher adds count inside the cap of the context

The SessionStart answer SHALL hand the request to run `calmer probe` (while the client's version has no proof) and the drift notice with its answer line to the context builder as lines that follow the lock sentence, so that the whole answer stays within the 8,000 characters that the session context allows. When the repository is not set up the answer SHALL stay empty and no drift check SHALL run.

**Decisions**: D077, D750

#### Scenario: A full context with a notice and a probe request
- **GIVEN** launch lines that fill the context to about 8,000 characters, a client version with no proof and a changed tool that has a drift notice
- **WHEN** the SessionStart hook answers
- **THEN** the answer is at most 8,000 characters, it ends with the probe request, the notice and its answer line in that order, and the header and the lock sentence are whole

#### Scenario: A repository that is not set up
- **GIVEN** a repository that is not set up
- **WHEN** the SessionStart hook answers
- **THEN** the answer is empty and no drift check ran

### Requirement: Wiring: a catch-all matcher with explicit timeouts

hook-wiring.mjs SHALL generate the Claude hook file with a catch-all PreToolUse matcher that excludes `Read`, `Grep` and `Glob` where the client's matcher can say so, a `timeout` of 60 s on every entry, and the SessionStart matcher `startup|resume|clear|compact` (Codex adds `fork`). Every hook command SHALL carry `--client`, because OMP exports `CLAUDECODE=1`. No rule SHALL name the three read tools.

**Decisions**: D341, D696, D698, D751

#### Scenario: A read-side rule behind the exclusion fails a test
- **GIVEN** a pattern row that names `Read`
- **WHEN** the matcher test runs
- **THEN** it fails

#### Scenario: Every entry outlasts the launcher
- **GIVEN** the generated Claude and Codex hook files
- **WHEN** the `timeout` of each entry is read
- **THEN** it is 60 s, which is more than the 50 s watchdog of the launcher and the 40 s deadline of node

### Requirement: Wiring: every generated file is in the staleness test

hook-wiring.mjs SHALL export `outputs[]` for the Claude hook file, the Codex hook file, fallback.json and stage1.generated.mjs, so that the staleness test covers them, and the hand-written OMP extension SHALL hold no generated text. Codex uses the same catch-all when it accepts one, else the list generated from the dump (`Bash`, `apply_patch`, `mcp__.*`).

**Decisions**: D318, D334

#### Scenario: A stale output fails
- **GIVEN** a changed pattern row and no regeneration
- **WHEN** the staleness test runs
- **THEN** it fails and names the output

### Requirement: Wiring test: the hook runs from the expanded plugin root

A wiring test SHALL expand `${CLAUDE_PLUGIN_ROOT}` and `${PLUGIN_ROOT}`, assert that the script exists and run it with standard input `gh pr merge 1`, expecting a deny. It SHALL then delete the script and run `ls` (passes) and `git push origin feature` (denied).

**Decisions**: D312

#### Scenario: The deleted script is denied only on the list
- **GIVEN** the plugin root with the script deleted
- **WHEN** the wrapper runs `ls` and then `git push origin feature`
- **THEN** the first passes and the second is denied

### Requirement: Timing: the p95 budgets of the hooks

On Claude Code the PreToolUse hook and the result hook SHALL each stay at p95 of at most 150 ms with a real process start, and their sum per call at most 300 ms, as the performance gate measures it. A miss goes to the owner. The p95 budgets hold on a quiet machine and a loaded machine can exceed them, which the README and `doctor` SHALL state. The time limits of the hook chain are ceilings, not costs; speed is measured by the performance gate and by no limit or test timeout.

**Decisions**: D330, D335, D696

#### Scenario: A measured miss is reported
- **GIVEN** a measured p95 above 150 ms
- **WHEN** the wave-0 timing check runs
- **THEN** the miss is reported to the owner

#### Scenario: A loaded machine can miss the budget
- **GIVEN** a machine under load (wave-0 fixtures tests/fixtures/live/clients/claude-timing.json and tests/fixtures/live/clients/codex-timing.json)
- **WHEN** the hooks are timed
- **THEN** a p95 above the budget can occur, and the README and `doctor` state that the budgets hold on a quiet machine

#### Scenario: A slow machine still gets an answer
- **GIVEN** a machine ten times slower than a fast one
- **WHEN** a hook runs and each step takes ten times its usual time
- **THEN** it answers inside its limits: the deadline of node of 40 s ends before the launcher watchdog of 50 s, which ends before the client `timeout` of 60 s, a call above the caps of the judge is answered before the judge starts, and a limit that is reached asks (Codex: denies) and never allows

### Requirement: Hook: the decision gets the git, lease, ref and preview facts from the hook

The hook SHALL give `decide` the members `gitFacts`, `lease`, `refFacts` and `previewGate` from the existing seams, and a member that a caller passes SHALL be kept. Each SHALL be read on the first lock row that asks for it, so a call that no lock judges starts no git process.

**Decisions**: D222, D350

#### Scenario: A scoped commit in the leased worktree is allowed
- **GIVEN** all five locks `scoped` and a working folder that is the leased worktree of this session on `feat/x`
- **WHEN** the hook judges `git commit -m x` on Claude and on Codex
- **THEN** both answers are allow, and the same call from the main checkout, under the lease of another session, on a detached head or on the default branch is an ask (Codex: a deny)

#### Scenario: A call that no lock judges starts no git read
- **GIVEN** the calls `ls`, `git status` and `git branch --list`
- **WHEN** the hook judges them
- **THEN** no git process reads a folder, a branch or a lease

### Requirement: Hook: a fact that cannot be read never allows

A git read SHALL run without hooks and with a timeout of at most 30 s that also ends before the one deadline. A read that cannot finish, a folder that git cannot read, a lease that is not found or a preview that cannot be read SHALL give the answer that the row gives for a fact that cannot be read: an ask (Codex: a deny), and for an apply the deny with the reason of the gate.

**Decisions**: D222, D350

#### Scenario: An unreadable folder or a spent deadline asks
- **GIVEN** a scoped commit whose folder git cannot read, or whose deadline has no time left for a git read
- **WHEN** the hook judges it
- **THEN** the answer is an ask (Codex: a deny)

#### Scenario: An apply with no stored preview gets the reason of the gate
- **GIVEN** no stored preview for the id of the call
- **WHEN** the hook judges `calmer cleanup --apply <id>`
- **THEN** the answer is a deny with the reason of the preview gate and no error is thrown

### Requirement: Hook: the read of the working repository is bounded and never reads as not set up

The git read that names the repository of the working folder, which the hook makes before it judges any call, SHALL follow the rule of every git read: hookless, at most 30 s and ended before the one deadline. When it cannot finish, or no time is left to start it, the hook SHALL give the late answer of the hook (an ask, Codex: a deny) and SHALL NOT treat the folder as a repository that is not set up.

**Decisions**: D222, D350

#### Scenario: A repository read that is cut gives the late answer
- **GIVEN** a repository whose locks are `scoped` and a repository read that times out or has no time left
- **WHEN** the hook judges `git commit -m x`
- **THEN** the hook gives its late answer and does not allow the call as a call in a repository that is not set up

### Requirement: Hook: the lease and the default branch come from the lease files and origin/HEAD

The lease of a folder SHALL be a `held` lease of this session whose path and common directory are those of the folder. The default branch SHALL come from `refs/remotes/origin/HEAD` only, never from the guess of a name. The lease state of a ref SHALL come from every live lease of the repository, whoever holds it.

**Decisions**: D222, D350

#### Scenario: A delete of the leased branch follows the leased-ref rule
- **GIVEN** a leased branch `feat/x` with no saved copy of its tip, and a branch that another session leased
- **WHEN** the hook judges `git branch -D` of each
- **THEN** both answers are a deny that names `calmer cleanup`, and the first is an allow once the saved copy of the tip exists

#### Scenario: A repository with no origin/HEAD has no default branch
- **GIVEN** a repository whose `refs/remotes/origin/HEAD` is unset and whose `origin/main` exists
- **WHEN** the hook judges a scoped commit in a leased worktree
- **THEN** the answer is an ask (Codex: a deny)

### Requirement: Hook: the remote that a push names is read from git

The facts of a leased folder SHALL carry a reading of the remote that a push names: the fetch address of `origin` and every push address of the operand, with the rewrite settings of git applied (`git remote get-url --push --all`). An operand that is no remote name has no push address, and a failed read leaves the address null. A push address is never replaced by the fetch address, and the fetch address of `origin` alone names the repository of the lease.

**Decisions**: D222, D1121

#### Scenario: A remote with a second push address is read in full
- **GIVEN** a remote that has two `pushurl` settings and an `origin` whose `pushurl` points to another repository
- **WHEN** the hook reads the remote of a push
- **THEN** both push addresses are in the reading, the address of `origin` is its fetch address, and an operand that names no remote has no push address

### Requirement: Hook: a preview is bound to the repository that it was made for

The gate SHALL bind a contribution preview to the upstream repository and every other preview to the repository of the working folder and the session of the payload. A preview of another session or repository is denied with the reason of the gate.

**Decisions**: D222, D350

#### Scenario: A preview of another session or repository is denied
- **GIVEN** a stored preview made for another session or another repository
- **WHEN** the hook judges `calmer cleanup --apply <id>` for it
- **THEN** the answer is a deny with the reason of the preview gate

### Requirement: Hook: the removal of a leased worktree or of the main checkout is judged against real roots

The hook SHALL give the decision context the roots that the row `worktree-removal` judges against: the path of every held lease as a leased root, and the main checkout of the repository that holds the working folder as the main root. It SHALL read them from the lease store alone, so that a call which no lock judges starts no git read, and SHALL give the context the home of the user so that a `~/` word resolves. A root fact that throws SHALL give the decide-error deny of the engine.

**Decisions**: D216, D925, D926, D927

#### Scenario: A removal of a leased worktree asks whoever holds the lease
- **GIVEN** a held lease of another session for a work copy of the repository
- **WHEN** the hook judges `rm -rf`, `rmdir`, `find -delete` or `git worktree remove` aimed at that work copy
- **THEN** the answer is an ask (Codex: a deny)

#### Scenario: A removal of the main checkout asks from inside it and from a leased work copy
- **GIVEN** a working folder that is the main checkout or a leased work copy of it
- **WHEN** the hook judges `rm -rf` of the root of the main checkout
- **THEN** the answer is an ask (Codex: a deny)

#### Scenario: A folder below a root and a read pass
- **GIVEN** a held lease for a work copy
- **WHEN** the hook judges `rm -rf node_modules` or `ls`
- **THEN** the answer is an allow

### Requirement: Hook: a lock is judged by the repository the call names

The hook SHALL judge a lock action by the repository that the call names (`git -C`, `-R`, a PR URL, `GH_REPO`, `/repos/{o}/{r}`), not by the folder of the payload: a set-up target uses its own layer, a target that is not set up the global locks (the upstream of Calmer is the exception, see the next requirement), and a call that names two the stricter. A target that cannot be read SHALL be judged by the stricter of the folder of the payload and the defaults.

**Decisions**: D147, D208, D1063, D1064, D1065

#### Scenario: A call that names a set-up repository is judged by its locks from any folder
- **GIVEN** a set-up repository whose commit, push, merge and auto-merge locks are Never, and a session folder that is a plain folder or another repository
- **WHEN** the hook judges `gh pr merge 5 -R acme/widgets`, a PR URL, `GH_REPO=acme/widgets gh pr merge 5` or `git -C <the repository> commit -m x`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: A target that cannot be read is never judged looser than the session folder
- **GIVEN** a session folder whose merge lock is Never
- **WHEN** the hook judges `gh pr merge 5 -R "$REPO"`
- **THEN** the answer is a deny

### Requirement: Hook: a raw write to the upstream is also judged by the session folder

The hook SHALL judge a call that names the upstream of Calmer, `github.com/ctxr-dev/calmer`, by the global locks, the folder of the payload and the defaults while the user has no active layer for it, and the strictest answer SHALL stand. A raw write to it asks (Codex and OMP: deny with the terminal instruction) and a read of it passes. A `gh` call that names no repository is judged the same when the remotes of its folder, read as `gh` reads them (`gh repo set-default` first), name the upstream.

**Decisions**: D208, D296, D1065, D1208

#### Scenario: A raw write to the upstream asks from a repository that is set up
- **GIVEN** a set-up repository whose pull request lock is Ask, and no layer for `ctxr-dev/calmer`
- **WHEN** the hook judges `gh pr create --repo ctxr-dev/calmer --head alex:fix/x --title x --body y`, the same with `-R`, `--repo=`, `GH_REPO` or a head with no owner, or `gh pr merge 7 -R ctxr-dev/calmer`
- **THEN** the answer is an ask on Claude and a deny with the terminal instruction on Codex and OMP

#### Scenario: A bare write from the managed clone of the upstream asks
- **GIVEN** a clone of `ctxr-dev/calmer` or a worktree of it, no global lock and no layer for it
- **WHEN** the hook judges `gh pr merge 7` or `gh pr create --title x --body y` there
- **THEN** the answer is an ask on Claude and a deny with the terminal instruction on Codex and OMP

#### Scenario: A read of the upstream and a write to another repository are not asked about
- **GIVEN** the same repository and no layer for `ctxr-dev/calmer` or `someone/else`
- **WHEN** the hook judges `gh pr view 7 -R ctxr-dev/calmer` or `gh pr create --repo someone/else --head alex:fix/x --title x --body y`
- **THEN** the answer is an allow

### Requirement: Hook: the host and the name of a repository are read with one fold

The hook SHALL read the repository that a raw `gh` write names (arguments, `GH_HOST`, the clone origin, the `gh` default) with the host fold and decoded path of D1204: a subdomain of `github.com`, a port, a user and a trailing dot are `github.com`, an escaped character is that character, and the former name of the upstream is the upstream. A host that only starts or ends like `github.com` is another host. A `gh` default that is no repository leaves the clone to its remotes.

**Decisions**: D1206

#### Scenario: A gh default on another spelling of the upstream is the upstream
- **GIVEN** a clone of a fork whose `gh` default is `www.github.com/ctxr-dev/calmer`, `github.com:443/ctxr-dev/calmer`, `ctxr-dev%2Fcalmer` or the former name of the upstream, and a layer of the upstream that holds every lock at Never
- **WHEN** the hook judges `gh pr create --title x --body y --head alex:fix/x` there
- **THEN** the answer is a deny that names the Never setting on Claude, Codex and OMP, and the same call with a default on `github.com.evil.example` or `evilgithub.com` is not judged by that layer

### Requirement: Hook: every path field of a tool call is judged
The hook SHALL judge every path that a tool call names in `file_path`, `notebook_path`, `path`, `file`, `rename` or `paths` (a list, the JSON text of a list, or one path), in the new name of an lsp `rename_file`, and in the `[path#tag]` and `MV` lines of an OMP hashline edit. A tool that is not a file tool hands each path to the engine as a scope. A `paths` value of another shape SHALL ask (Codex: deny). A path in a field outside this list is a stated limit.

**Decisions**: D1101, D1102

#### Scenario: A list of paths that names a protected file is judged
- **GIVEN** an OMP `ast_edit` call whose `paths` is a list that names `<home>/.omp/agent/extensions/e.ts`, the same list as JSON text, and a list that names the switch file
- **WHEN** each call is sent to the hook of Claude, Codex and OMP
- **THEN** the first two are asked (Codex: denied), the third is denied, and a list of ordinary files is allowed

#### Scenario: A folder or a glob above protected files is judged as the files
- **GIVEN** an OMP `ast_edit` call whose scope is `<home>/.omp`, `<home>/.omp/agent/**/*.ts` or `<home>/.calmer/state`
- **WHEN** each call is sent to the hook
- **THEN** the first two are asked (Codex: denied) and the third is denied

#### Scenario: A value that is not a path is never passed
- **GIVEN** an `ast_edit` call whose `paths` is a number, an object or a list that holds a list, and an lsp symbol `rename` with a `new_name`
- **WHEN** each call is sent to the hook
- **THEN** the first three are asked (Codex: denied), and the symbol rename names no file

### Requirement: Hook: the repository a call really targets is read from its folder and repository variables, and a target that cannot be read is held
The hook SHALL judge a `gh` or `git` call by the repository it targets: the folder that `GIT_DIR`, `GIT_WORK_TREE`, `GIT_COMMON_DIR`, `--git-dir` or `--work-tree` names, or the repository that `GH_REPO` names. A target the shell builds, `GIT_CONFIG_*`, `HOME`, `XDG_CONFIG_HOME` and a call the reader cannot read to the end SHALL hold the call like one to the upstream. No limit on the length of a call applies. A send checks private names against the same target.

**Decisions**: D1281

#### Scenario: A variable that names the upstream clone holds the call
- **GIVEN** a session in a clone of a repository of the user, a clone of the upstream, and a layer that holds every lock at Ask
- **WHEN** `GIT_DIR=<upstream clone>/.git gh pr merge 7`, `env GH_REPO=ctxr-dev/calmer gh pr merge 7` and `GIT_DIR="$FOLDER" gh pr merge 7` are sent to the hook of Claude, Codex and OMP
- **THEN** each answer is as strict as the answer for `gh pr merge 7` from the upstream clone, and `GIT_DIR=<other clone of the user>/.git gh pr merge 7` is allowed

#### Scenario: A long call is judged by its target like a short call
- **GIVEN** a session in a clone of a repository of the user, a clone of the upstream, another clone of the user, and a layer that holds every lock at Ask
- **WHEN** `GIT_DIR=<upstream clone>/.git gh pr merge 7` and `GIT_DIR=<other clone of the user>/.git gh pr merge 7`, each followed by a `--body` of 20,000 characters, are sent to the hook of Claude, Codex and OMP
- **THEN** the first answer is as strict as the answer for `gh pr merge 7` from the upstream clone, and the second is allowed

#### Scenario: A send in a call that cannot be read to the end is checked like a send to the upstream
- **GIVEN** a session in a clone of a repository of the user and a text that holds the name of a private repository
- **WHEN** `gh issue comment 7 -b "<text>"; echo 'x` and the same send followed by an `echo` with a nest of forty `$(echo ` levels are sent to the hook
- **THEN** each send is stopped for the private name like a send to the upstream, and the same send followed by `echo $(echo x)` is clean

### Requirement: Hook: a call aimed at a folder, and a send from a folder, are judged by every repository that the folder resolves to
The hook SHALL judge a `gh` call that a folder variable aims at a clone, and a send of a private name from a clone, by every repository the clone resolves to: each remote address, each push address and the gh default repository. A clone that the upstream is reachable from SHALL hold the call like the same call from inside it. A clone with no way to the upstream SHALL leave the call allowed.

**Decisions**: D1307

#### Scenario: A variable that aims a call at a clone the upstream is reachable from holds the call
- **GIVEN** a session in a clone of a repository of the user, a layer that holds every lock at Ask, and three clones: a fork with a remote named upstream, a clone with only a remote named upstream, and a clone whose gh default repository is the upstream
- **WHEN** `GIT_DIR=<clone>/.git gh pr merge 7`, `GIT_WORK_TREE=<clone> gh pr merge 7` and `env GIT_DIR=<clone>/.git gh pr merge 7` are sent to the hook of Claude, Codex and OMP
- **THEN** each answer is as strict as the answer for `gh pr merge 7` from that clone, and the same calls aimed at clones with no way to the upstream are allowed

#### Scenario: A private name is stopped from a clone whose gh default repository is the upstream
- **GIVEN** a session in a clone whose gh default repository is the upstream, and a text that holds the name of a private repository
- **WHEN** `gh issue comment 7 -b "<text>"` is sent to the hook of Claude, Codex and OMP
- **THEN** each send is stopped for the private name like a send that names the upstream, and the same send from a clone with no way to the upstream is not stopped for the name

### Requirement: Hook: a push is judged by the repository it pushes to
The hook SHALL judge a `git push`, `git send-pack` and `git http-push` by every repository that its push addresses reach: those of the remote the call names, or else of the remote git pushes to (`branch.<name>.pushRemote`, `remote.pushDefault`, `branch.<name>.remote`, then `origin`), read with `git remote get-url --push --all` and the rewrite settings of git, in the folder of the call (`git -C` included). A remote the shell builds SHALL hold the call like one to the upstream.

**Decisions**: D1307

#### Scenario: A push from a fork to the upstream is judged by the layer of the upstream
- **GIVEN** a layer for `ctxr-dev/calmer` that holds the push lock at Never, and forks of the user whose remote named upstream, push address of origin, `remote.pushDefault` or `branch.<name>.pushRemote` is the upstream
- **WHEN** `git push upstream HEAD:refs/heads/x`, `git push <the upstream address> HEAD:refs/heads/x`, `git -C <fork> push upstream HEAD:refs/heads/x` and a bare `git push` are sent to the hook of Claude, Codex and OMP
- **THEN** each answer is a deny, and `git push origin HEAD:refs/heads/x` and a bare `git push` with `remote.pushDefault` set to the fork are allowed

#### Scenario: With no layer for the upstream a push to it is a raw write to it
- **GIVEN** no layer for `ctxr-dev/calmer`, and a fork with a remote named upstream
- **WHEN** `git push upstream HEAD:refs/heads/x` or `git push "$UP" HEAD:refs/heads/x` is sent to the hook
- **THEN** the answer is an ask on Claude and a deny with the terminal instruction on Codex and OMP
