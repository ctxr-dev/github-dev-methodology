# Settled points and change tables of earlier revisions, part 3 of 3

Archive of the plan (§E of the plan history, revision 45): the points that earlier revisions settled and the change tables of those revisions. Cut at row and paragraph boundaries; a table that continues from the previous part repeats its header. Not converted: no plan units, no coverage.

|Topic|Revision 40|Revision 41|Decision section|
|---|---|---|---|
|Private-strings inputs|`$HOME`, the user name and the git `user.*` values came from the environment of the CLI|They come from the account database, and the recorded git runs with a clean environment|Gate 1 twelfth pass (rev 40)|
|`CDPATH` ask|An operand that did not start with `/` asked|An operand that starts with `/`, `./`, `../` or `~`, or is `.` or `..`, no longer asks|Gate 1 twelfth pass (rev 40)|
|Readings|The index of point 17 ended at (bv)|It also names (bw) and (bx)|Gate 1 twelfth pass (rev 40)|
|Step 0 copy list|Items (32), (51) and (56) to (71)|Items (32), (51) and (56) to (73)|Gate 1 twelfth pass (rev 40)|
|Next pass|The twelfth pass, with the locks reviewer covering appendix §D5 beyond its switch and matrix rows|The thirteenth pass, a full pass|Gate 1 twelfth pass (rev 40)|

**Settled in revision 42 (no longer open).** "Gate 1 thirteenth pass (rev 41a)" settles the orchestrator's decisions of the thirteenth pass. The home is read from the sentinel `~/.calmer.configured` only, and `CALMER_HOME` is read by `init` alone, in a terminal. No hook honours `CALMER_GUARD` or `CALMER_SECRETS`: the two switches are the file `state/switch.json`, written by `calmer config guard off` and `calmer secrets off`, which refuse under a client ancestor and last one hour by default and 24 hours at most. `clientAncestor()` decides only the refusals of the terminal-only commands. The nested-clients row also names `HOME=` and `XDG_CONFIG_HOME=`. A `cd` or `pushd` with two operands asks. A `ps` that differs from a fixed-folder record is yellow. `dev:bootstrap` writes the missing records by the first-record test. A machine with no `ps` gets an install line and a red `doctor` line. `user.name` and `user.email` come from the files of the system, the user and the repository of the session. Revision 42a settles the open points of revision 42: every write of the sentinel by an agent, with any tool or verb, is an always-deny under the row that covers its removal, and only `calmer init` in a terminal writes it (`doctor` and `config set` never do); the reason of the gate commands and the command placement are accepted as they stand. The readings that go beyond the decision text are 17(by) to 17(cb) of appendix §F3, which the owner confirms with the accepted risks.

**Change table of revision 42 (revision 41 to revision 42).**

|Topic|Revision 41|Revision 42|Decision section|
|---|---|---|---|
|Home of a hook|`CALMER_HOME` named the home for the hooks and the CLI|The sentinel `~/.calmer.configured` holds the `realpath` of the home and every hook, the launcher and the CLI read the home from it only; `init` in a terminal reads `CALMER_HOME` to pick it|Gate 1 thirteenth pass (rev 41a)|
|Writes of the sentinel|An Edit or a Write of the sentinel asked, and `init`, `config set` and `doctor` wrote it|Every write of it by an agent, with any tool or verb, is an always-deny under the row that covers its removal; only `calmer init` in a terminal writes it, and `config set` and `doctor` refuse or report|Gate 1 thirteenth pass (rev 41a)|
|The two switches|`CALMER_GUARD=off` and `CALMER_SECRETS=off` in the launch environment, honoured when no client stood above the client of the hook|`calmer config guard off` and `calmer secrets off`, typed in a terminal, write `state/switch.json` with an end time (default one hour, at most 24); no hook reads the variables|Gate 1 thirteenth pass (rev 41a)|
|`clientAncestor()`|It decided whether a switch counted and who could run the terminal-only commands|It decides only the refusals of the terminal-only commands, which fail to the safe side|Gate 1 thirteenth pass (rev 41a)|
|Nested-clients row|`CLAUDE_CONFIG_DIR=`, `CODEX_HOME=`, `PI_CODING_AGENT_DIR=` and the three Calmer variables|Also `HOME=` and `XDG_CONFIG_HOME=`, as a leading word or an `env` operand|Gate 1 thirteenth pass (rev 41a)|
|`cd` and `pushd`|One operand was judged|Two operands after the options take the unresolvable ask|Gate 1 thirteenth pass (rev 41a)|
|`ps` record|The first record took `/bin/ps`, then `/usr/bin/ps`; `doctor` was red for any difference with the PATH|A PATH `ps` that differs from a fixed-folder record is yellow; red only for an entry that came from the PATH; `dev:bootstrap` writes the missing records by the same rule; an install line and a red line when `ps` is missing|Gate 1 thirteenth pass (rev 41a)|
|Git identity of the private-strings check|The recorded git read `user.*` with a clean environment|`user.name` and `user.email` come from the system and global files and from the local file of the repository of the session, never from the managed clone or a worktree|Gate 1 thirteenth pass (rev 41a)|
|Gate commands|`e2e:clients` and `evals` refused because a nested client ignored the switches|They refuse because they start real clients and, for the evals, real model calls on the owner's account|Gate 1 thirteenth pass (rev 41a)|
|Readings|The index of point 17 ended at (bx)|It also names (by), (bz), (ca) and (cb); (bt), (bu) and (bw) are rewritten|Gate 1 thirteenth pass (rev 41a)|
|Step 0 copy list|Items (32), (51) and (56) to (73)|Items (32), (51) and (56) to (76)|Gate 1 thirteenth pass (rev 41a)|
|Next pass|The thirteenth pass, a full pass|The fourteenth pass, a full pass|Gate 1 thirteenth pass (rev 41a)|

**Settled in revision 43 (no longer open).** "Gate 1 fourteenth pass (rev 42a)" settles the orchestrator's decisions of the fourteenth pass. A terminal `init` honours `CALMER_HOME` only for a folder that is empty or missing, refuses one that already holds a `config.json` that it did not write, asks y/N before it uses a home other than `~/.calmer` and migrates a `configured 2` sentinel to `~/.calmer` only. An agent write of `state/switch.json` is an always-deny, like a write of the sentinel. The sentinel is found through the account database and never through `$HOME`; the harness passes the home as a parameter and starts a client through a sandbox copy of the product. The identity read of the private-strings check follows includes. The owner runs `npm run dev:calmer -- init` once, right after the first `dev:bootstrap`, and `dev:omp` refuses while the sentinel is missing. The reading that goes beyond the decision text is 17(cc) of appendix §F3, which the owner confirms with the accepted risks.

**Change table of revision 43 (revision 42 to revision 43).**

|Topic|Revision 42|Revision 43|Decision section|
|---|---|---|---|
|Where the sentinel is found|Through `$HOME`; the tests set a temporary `HOME`|Through the account database (`os.userInfo().homedir`, the `~<user>` expansion in the launcher); the tests pass the home as a parameter and start clients through a sandbox copy|Gate 1 fourteenth pass (rev 42a)|
|Home chosen by `init`|A terminal `init` read `CALMER_HOME` for any folder|Only for a folder that is empty or missing; a folder that holds a `config.json` is refused; a y/N question for a home other than `~/.calmer`; a `configured 2` sentinel migrates to `~/.calmer` only|Gate 1 fourteenth pass (rev 42a)|
|Switch file|An Edit or a shell write of `state/switch.json` asked|Any agent write, with any tool or verb, is an always-deny with the terminal instruction; `calmer config guard on` stays available|Gate 1 fourteenth pass (rev 42a)|
|Stated limit of the switches|A detached program, or a program that writes the file|Also the home pointer: a planted `CALMER_HOME` would carry a planted switch|Gate 1 fourteenth pass (rev 42a)|
|Git identity of the private-strings check|`user.*` read from the system, global and local files without includes|Read with `--includes` and with `-C` set to the repository of the session|Gate 1 fourteenth pass (rev 42a)|
|Dev flow|The `init` of the agent at the first OMP install was to write the sentinel|The owner runs `npm run dev:calmer -- init` once after the first `dev:bootstrap`; `dev:omp` refuses while the sentinel is missing; the `init` of the agent sets repository layers only; the rollback and copy item (77) name `npm run dev:calmer -- <command>`|Gate 1 fourteenth pass (rev 42a)|
|Readings|The index ended at (cb)|It also names (cc)|Gate 1 fourteenth pass (rev 42a)|
|Step 0 copy list|Items (32), (51) and (56) to (77)|Items (32), (51) and (56) to (78)|Gate 1 fourteenth pass (rev 42a)|
|Next pass|The fourteenth pass, a full pass|The fifteenth pass, a full pass|Gate 1 fourteenth pass (rev 42a)|

**Settled in revision 44 (no longer open).** "Gate 1 fifteenth pass (rev 43)" settles the orchestrator's decisions of the fifteenth pass. The SessionStart line and `doctor` always list the resolved answer of the five lock keys and write every answer that is not `ask` or `never` in capitals, and copy item (51) names `calmer init` run by a detached program on a machine that is not yet set up as a stated limit. The `state` folder of the home joins the always-deny row of the sentinel. A throw of the account lookup is a node-stage failure, and `doctor` names the missing account entry. On the host the home tests check only the answer of the lookup, the process legs run in the Linux legs, and one builder, `tests/helpers/sandbox-copy.mjs`, makes the sandbox copy and joins the owner-merge list. The identity of the private-strings check is read with `--get-all`. Copy item (78) names the recovery from a lost sentinel. No reading goes beyond the decision text.

**Change table of revision 44 (revision 43 to revision 44).**

|Topic|Revision 43|Revision 44|Decision section|
|---|---|---|---|
|Line of the five answers|The SessionStart line and `doctor` named the card for display|They always list the resolved answer of the five lock keys, with every answer that is not `ask` or `never` in capitals (copy item (79))|Gate 1 fifteenth pass (rev 43)|
|Stated limit of `init`|Copy item (51) named the off-commands of a detached program|It also names `calmer init` run by a detached program on a machine that is not yet set up; the README row and acceptance item 18 follow it|Gate 1 fifteenth pass (rev 43)|
|The `state` folder of the home|Only the sentinel, the switch file and the home root were always-deny targets|The `state` folder as a whole is a target of the always-deny row; a file below it keeps its ask|Gate 1 fifteenth pass (rev 43)|
|Account lookup|No failure path was stated for an account with no database entry|A throw is a node-stage failure; `doctor` names the missing account entry (copy item (74)); the matrix runs as a named user with a home|Gate 1 fifteenth pass (rev 43)|
|Tests on the host|C94 and M156 read a sentinel through the shipped lookup|They check only the answer of the lookup; the process legs and the tarball e2e run in the Linux legs; macOS spawns only the sandbox copy|Gate 1 fifteenth pass (rev 43)|
|Sandbox copy|Described, not bound to a tree|One builder, `tests/helpers/sandbox-copy.mjs`, makes it from the `git archive` export; a T1 test; owner-merge list|Gate 1 fifteenth pass (rev 43)|
|Git identity of the private-strings check|Read with `--includes` and `-C`|Also read with `--get-all`|Gate 1 fifteenth pass (rev 43)|
|Lost sentinel|Open: `init` refused the old home|Copy item (78) names the recovery|Gate 1 fifteenth pass (rev 43)|
|Step 0 copy list|Items (32), (51) and (56) to (78)|Items (32), (51) and (56) to (79)|Gate 1 fifteenth pass (rev 43)|
|Next pass|The fifteenth pass, a full pass|The sixteenth pass, a full pass with a fresh outbound reviewer|Gate 1 fifteenth pass (rev 43)|

**Settled in revision 45 (no longer open).** "Planning ends" settles the end of the plan: revision 44 is the final security revision, the one simplicity review is applied as cuts only, and the open points of revision 44 are settled (the capitals for `scoped`, `core/paths.mjs` as the node lookup module, the one cut review in place of a pass-16 simplicity reviewer). The remaining lock gaps are found in the code at Gate 2, where each finding is a test.

**Change table of revision 45 (revision 44 to revision 45).**

|Topic|Revision 44|Revision 45|Decision section|
|---|---|---|---|
|Examples in rules and cases|Examples stood in both the rules of §6 and the cases|Removed the example sentences and lists that a case repeats word for word. The other clauses that the span count flags are the rules' own statements (file names, states, behaviours) that the cases name again, so they stay|Planning ends|
|Test cells of slice rows K and H1|The cells listed the rules of §6 again|Removed the parenthetical test details whose every code span stands elsewhere in the plan or the appendix; the rule names, the file prefixes and the case and mutant lists stay, because no check shows that every rule keeps an owner|Planning ends|
|Rejected alternatives of §6|33 "Rejected:" clauses stood in the rules|They stand in §R of this file; the rules keep the statement, the price, the stated limits and the case and mutant ids|Planning ends|
|Review-loop text|The status paragraph, the gate 1 row, the needs of wave -1, §1, §14, §18, open points 8(a) and 8(b) and point 17 described a loop of passes until two in a row were clean; readings 17(aa), 17(ao), 17(az) and 17(bc) described it|Revision 44 is the final security revision and planning ends; wave -1 is next; the four readings are archived in §R|Planning ends|
|The always-deny row of the sentinel|Written in full in the row, in Protected paths and in the rule of vanished settings|The row is the one full statement; the other two keep a pointer and their price|Planning ends|
|Case legs repeated in another case|The same input stood in two cases|Removed the one leg that stood word for word in two cases (C224 now cites C229); the other pairs share code spans but assert different things, so they stay|Planning ends|
|Test list of §6|Listed inputs that the rows and cases already hold|Removed the code spans that the table rows or the parts B to E already hold, wherever the sentence still reads; the other spans stay|Planning ends|
|Codex notes on `ask` cases|Each `ask` case and some rule sentences repeated "(Codex: deny …)"|The note is dropped where the decision is `ask`; the native-forms bullet of §6 and `oracle.json` map `ask` to a Codex deny|Planning ends|
|The push record|Described in full in §6 and in appendix §D4|§6 keeps the deadline deny and a pointer; the anti-forgery clauses stand once, in §D4|Planning ends|
|"Runs wherever Calmer is configured"|Said in the rule, in the always-deny rows and in self-protection|Self-protection no longer repeats the definition|Planning ends|
|Probe record of option prefixes|The bullet held the probes of git 2.56.1|It keeps the wave-0 probe and the generated `git-options.json`|Planning ends|
|`XDG_CONFIG_HOME` in the banner|Named only when its git config file sets `core.hooksPath`, read with `--includes`|Named whenever it is set, because a banner line denies nothing; C231, M119 and slice row I follow|Planning ends|
|Refs as files|A bullet listed `<gitdir>/refs/calmer/**` and `<gitdir>/refs/heads/**` as files of `remote-refs.json`|The Data list of protected paths already holds `<gitdir>/refs/**`; C99 cites it|Planning ends|
|Next pass|The sixteenth pass, a full pass with a fresh outbound reviewer|None: planning ends, and wave -1 is next|Planning ends|
