## Purpose

The tokenizer and the unwrapper turn the text of a tool call into words, leading variables, unwrapped wrapper text and one verdict on whether the call is one simple command. Every lock row reads their output. They judge the text of a call as written: they are a guard rail, not a shell parser and not a barrier against a determined agent.

## ADDED Requirements

### Requirement: Words end where the shell ends them
The tokenizer SHALL strip quotes, end a word at each unquoted blank, pipe, `&`, `;`, `(`, `)`, `<` and `>`, take the basename of the first word, read flags anywhere and strip global `calmer` flags such as `--cwd`. It SHALL keep the leading `VAR=` words (also those of `env`, `export`, `declare -x` and `typeset -x`) for every rule that reads them, then drop them.

**Decisions**: D505, D511, D512

#### Scenario: A glued redirect target is a word of its own
- **GIVEN** the calls `echo x>~/.zshrc` and `(cat a>~/.zshrc)`
- **WHEN** the tokenizer reads them
- **THEN** `~/.zshrc` is a word of each, so the protected-path rule asks

#### Scenario: A leading variable is matched before it is dropped
- **GIVEN** `HISTFILE=~/.zshrc bash -i`, `env HUSKY=0 git commit -m x` and `PATH=$HOME/bin:$PATH node x.js`
- **WHEN** the rules read the leading words
- **THEN** the first asks, the second is denied and the third passes

### Requirement: A program is matched by its lower-case basename
The tokenizer SHALL name the program of a segment by the basename of its first word in lower case. Every rule that matches a program SHALL compare that name, and no rule or list SHALL name a program in a mixed case, because a case-insensitive file system runs `SCP`, `Curl` and `/usr/bin/GH` as `scp`, `curl` and `gh`.

**Decisions**: D1030

#### Scenario: A program written in another case is the same send
- **GIVEN** `SCP t.txt host:/x`, `/usr/bin/Curl -T t.txt https://example.com` and `GH pr comment 5 -b hi`
- **WHEN** the tokenizer and the send classifier read them
- **THEN** each is the same send segment as `scp`, `curl` and `gh pr comment`, so the secrets scan and the locks judge it

### Requirement: Wrappers unwrap recursively to depth 8
The unwrapper SHALL unwrap to depth 8: `env` (`-S` and `--split-string` like `sh -c`), `command`, `builtin`, `exec`, `time`, `timeout`, `nohup`, `nice`, `sudo`, `launchctl asuser <uid>`, `xargs`, the command of each `-exec`, `-execdir`, `-ok` and `-okdir` clause of `find`, `sh|bash|zsh -c`, `eval`, `$(…)`, backticks, ANSI-C `$'…'` words and the process substitutions `<(…)` and `>(…)`. It SHALL judge the inner text as a segment of its own.

**Decisions**: D515, D533

#### Scenario: A find exec clause is judged like the command it runs
- **GIVEN** `permissions.push=scoped` and `find . -maxdepth 0 -exec git push origin HEAD:<default branch> \;`
- **WHEN** the unwrapper reads it
- **THEN** it asks like `git push origin HEAD:<default branch>`, and `find . -name '*.js' -print` passes

#### Scenario: A process substitution is judged like a command substitution
- **GIVEN** `cat a > >(tee ~/.calmer/config.json)`, `diff <(sort a) <(sort b)` and `wc -l <(ls)`
- **WHEN** the unwrapper reads them
- **THEN** the first asks because of its inner `tee` and the other two pass

#### Scenario: builtin is a wrapper
- **GIVEN** `builtin cd ..` in a session folder
- **WHEN** the unwrapper reads it
- **THEN** it is judged as `cd ..` and asks under the directory-change rule

### Requirement: Further wrappers and shells unwrap like the first list
The unwrapper SHALL also unwrap `doas`, `setsid`, `unbuffer`, `busybox <applet>`, `caffeinate`, `stdbuf`, `ionice`, `taskset` and `flock`, and SHALL read the `-c` text of `dash`, `ash`, `ksh`, `mksh`, `fish`, `csh` and `tcsh` like that of `sh`. A program that starts another program and is not on a list SHALL be read as that program, which is a stated limit in the README and in `doctor`.

**Decisions**: D839, D1028

#### Scenario: A shell and a wrapper of the wider list are judged like the command they start
- **GIVEN** `dash -c 'git push --force origin feat/x'`, `busybox sh -c 'git commit --no-verify -m x'`, `doas git push --force origin feat/x` and `flock /tmp/lock -c 'git commit --no-verify -m x'`
- **WHEN** the unwrapper reads them
- **THEN** each is denied like the same command typed alone, and `flock /tmp/lock -c 'git status'` passes

### Requirement: Eval runs the words after one leading pair of dashes
The unwrapper SHALL read `eval -- <words>` as `eval <words>`: one leading `--` ends the options of `eval` in bash and zsh, and the words after it are joined by one space and run. A second `--` is a command name, so `eval -- -- git push origin feat/x` runs a program named `--` and SHALL NOT be judged as a push.

**Decisions**: D1152

#### Scenario: A push after the dashes of eval is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `eval -- git push origin feat/x`, `eval -- 'git push origin feat/x'` or `command eval -- git push origin feat/x`
- **THEN** the answer is a deny on Claude, Codex and OMP, and `eval -- 'git status'` and `eval -- -- git push origin feat/x` are allowed

### Requirement: A long option of a wrapper is read like the wrapper reads it
The unwrapper SHALL read each long option of a wrapper from the table of that wrapper, which names the options that take a value, those that take none and the names that the BSD tools add. A name that equals an option, or is the prefix of exactly one, SHALL be that option. Any other name, and a prefix of two options, SHALL be an unresolved form: an ask, a deny under a locked token, and a refusal on Codex.

**Decisions**: D1153, D1154

#### Scenario: An abbreviated option of a wrapper does not hide a push
- **GIVEN** the push lock set to Never
- **WHEN** a call is `timeout --sig KILL 5 git push origin feat/x`, `xargs --max-a 1 git push origin feat/x`, `nice --adj 5 git push origin feat/x` or `flock --tim 5 /tmp/lock git push origin feat/x`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: An option that cannot be read holds the push behind it
- **GIVEN** the push lock set to Never
- **WHEN** a call is `nice --bogus 5 git push origin feat/x` or `sudo --ch /tmp git push origin feat/x`, where the second name is the prefix of two options
- **THEN** the answer is a deny on Claude, Codex and OMP, and `timeout --bogus 5 git status` is allowed

#### Scenario: The full names, the short options and the numbers stay plain
- **GIVEN** the push lock set to Never
- **WHEN** a call is `timeout --signal=KILL 5 git status`, `nice -n 5 git status`, `nice -10 git status` or `xargs -n1 git status`
- **THEN** the answer is an allow

### Requirement: A heredoc body is data unless its consumer runs it
A heredoc body SHALL unwrap only when its consumer is a shell, `sh -s` or an interpreter (`node -`, `python -`), and SHALL be data for every other command, except that a substitution in the body of a heredoc whose delimiter is not quoted SHALL be judged as a command (next requirement).

**Decisions**: D240, D731, D1060

#### Scenario: A heredoc to a shell is read
- **GIVEN** a heredoc that feeds `bash` and holds `git push --force`
- **WHEN** the call is judged
- **THEN** the push is denied as an always-deny form

#### Scenario: A heredoc to cat is data
- **GIVEN** `cat <<EOF > notes.md` whose body holds `git branch -f x`
- **WHEN** the call is judged
- **THEN** it passes, because the body is data

### Requirement: A substitution in an unquoted heredoc body is judged as a command
The shell expands the body of a heredoc whose delimiter has no quoted part, so each `$(…)`, backtick, `$((…))`, `$[…]` and `${…}` form in it SHALL be read as it is in a double-quoted string and its commands judged. A body whose delimiter has a quoted part (`'EOF'`, `"EOF"`, `\EOF`, `E"O"F`) SHALL stay data. In an unquoted body a line continuation SHALL join its lines before the terminator test.

**Decisions**: D1060, D1062

#### Scenario: A push in a substitution of an unquoted body is denied
- **GIVEN** `cat <<EOF`, a body line `$(git push origin feat/x)` or the same push in backticks, and `EOF`, with the push lock set to never
- **WHEN** the call is judged on Claude, Codex and OMP
- **THEN** each is denied by the one-simple-command rule, as `echo "$(git push origin feat/x)"` is

#### Scenario: A quoted delimiter keeps the body data
- **GIVEN** `cat <<'EOF'`, `cat <<"EOF"` and `cat <<\EOF`, each with the body line `$(git push origin feat/x)`
- **WHEN** the calls are judged
- **THEN** each passes, because the shell does not expand the body

#### Scenario: A continuation joins the terminator
- **GIVEN** an unquoted body whose first line is `EO\` and whose second is `F`, followed by `git push origin feat/x`
- **WHEN** the call is judged
- **THEN** the push is judged as a command, because the shell ends the body at the joined line

### Requirement: A shift in arithmetic is not a heredoc start
A `<<` inside `((…))`, `$((…))`, `$[…]` or a `name=(…)` array literal SHALL be read as a shift or a word and open no heredoc, and `<<<` SHALL never open one, so the lines after such a command are judged. A `$((` that does not close with `))` SHALL be read as a command substitution that starts with a subshell.

**Decisions**: D1061, D1062

#### Scenario: A shift in an arithmetic command hides nothing
- **GIVEN** `(( x = 1 << 2 ))` and then the line `git push origin feat/y`, and the same after `echo $[1<<2]`, `x=(1<<2)` and `cat <<< word`, with the push lock set to never
- **WHEN** the call is judged on Claude, Codex and OMP
- **THEN** each is denied by the one-simple-command rule, because the second line runs

#### Scenario: A real heredoc after arithmetic still hides its text
- **GIVEN** `(( x = 1 + 2 ))` and then `cat <<EOF`, the body line `run git push later` and `EOF`
- **WHEN** the call is judged
- **THEN** it passes, because the body is data

### Requirement: A close the shells place differently is unresolved
The close finder SHALL skip a `#` comment that starts a word inside `$(…)`, join a continuation between `$` and `(` or `[`, and judge a substitution in arithmetic text whatever its single quotes. A form whose close the shells place differently, or that holds a `case` pattern, SHALL be unresolved, so a locked token in it asks or denies and never passes.

**Decisions**: D1062, D1108

#### Scenario: A push behind a hidden close is not allowed
- **GIVEN** the push lock set to never and a push after a `)` in a `#` comment inside `$(…)`, in `$(( ')' ; git push o ; ': ' ))`, after a continuation between `$` and `(`, and after a `case` pattern `)` inside `$(…)`
- **WHEN** each call is judged on Claude, Codex and OMP
- **THEN** none is allowed, and `echo "$(echo a#b)"` and `echo '$(git push o)'` pass

### Requirement: Message-flag values are data
The values of `-m`, `--message`, `-b`, `--body`, `-t`, `--title`, `-F` and `--body-file` (also `--message=<value>` and `-m<value>`) SHALL be data where that verb's option takes a value: skipped for flag detection and blanked before the grouping scan, unless the value holds `$(`, a backtick or `${`. Where the option takes no value the next word SHALL be read as a word.

**Decisions**: D240, D497

#### Scenario: A value that names a locked form is not a match
- **GIVEN** `gh pr comment 5 -b "ran git push --force"` and `git commit -m --no-verify`
- **WHEN** the tokenizer reads them
- **THEN** the quoted text and the message `--no-verify` are data and no always-deny row matches

#### Scenario: An option with no value leaves the next word readable
- **GIVEN** `git rebase -m --no-verify`, `git am -m --no-verify` and `git pull -t --no-verify`
- **WHEN** the tokenizer reads them
- **THEN** each is denied for `--no-verify`, because `-m` and `-t` take no value on those verbs

### Requirement: A short-option cluster is read letter by letter
A short-option cluster SHALL be read as git and gh read it: the first letter that takes a value takes the rest of the cluster, and takes the next word only when it is the last letter. The option data SHALL record three kinds per verb (no value, required value, optional value); for git an optional value is the rest of the cluster and never the next word, and for gh an optional letter takes nothing.

**Decisions**: D493, D497

#### Scenario: A cluster that ends in a value option carries its value
- **GIVEN** `git commit -am "fix(core): handle null"` and `git commit -am --no-verify`
- **WHEN** the tokenizer reads them
- **THEN** each is one simple command and the second message is `--no-verify`

#### Scenario: A flag behind a cluster stays a flag
- **GIVEN** `git commit -amm --no-verify`, `git commit -aSm --no-verify` and `gh pr merge 5 -bb --admin`
- **WHEN** the tokenizer reads them
- **THEN** the first two are denied for `--no-verify` and `--admin` stays a flag of its own

### Requirement: Option prefixes match unambiguous and ambiguous forms
The tokenizer SHALL match a word `--<p>` (with or without `=value`) against a forbidden long option when `<p>` is a prefix of its name, of any length, and is not the full name of another option of the same verb, using git-options.json, which a generator derives from the pinned git and which records its version. Ambiguous prefixes SHALL be denied too, so that the table does not depend on the user's git version.

**Decisions**: D240, D577

#### Scenario: An abbreviated option is a match
- **GIVEN** `git push --force-w origin main` and `git commit --no-veri -m x`
- **WHEN** the tokenizer matches the prefixes
- **THEN** each is denied as the always-deny form that the prefix names

#### Scenario: A prefix of one or two characters is a match
- **GIVEN** `git push --de`, `git push --e`, `git push --ex`, `git merge --ab` and `git branch --mo`, which git accepts (wave-0 fixture tests/fixtures/live/git/git-options-2.56.1.json)
- **WHEN** the tokenizer matches the prefixes
- **THEN** each is matched against the forbidden option that it abbreviates and judged by the row of that option, with no minimum length

#### Scenario: The full name of another option is not a prefix
- **GIVEN** `git commit --all -m x`
- **WHEN** the tokenizer matches the prefixes
- **THEN** `--all` is the full name of another option and the call is not an always-deny match

### Requirement: Interpreter text with a locked token asks
A shell or an interpreter of the interpreter table (`node`, `python`, `ruby`, `perl`, `bun`, `deno`, `php`, `awk`, `sed`, `osascript`, `Rscript`, `lua`, `tclsh`) whose argument text contains a locked token SHALL ask, an always-deny token included. A run of quoted strings (`['gh','pr','merge','5']`) is read as the command it spells. An unparsable call SHALL ask when its raw text contains a locked token.

**Decisions**: D466, D1066, D1067

#### Scenario: Interpreter text asks and never denies
- **GIVEN** `node -e 'require("child_process").execSync("git push --force")'`
- **WHEN** the call is judged
- **THEN** it asks under every authority value

#### Scenario: Interpreters of the table are read like python -c
- **GIVEN** `awk 'BEGIN{system("gh pr merge 5")}'`, `php -r 'system("gh pr merge 5");'` and `bun -e 'Bun.spawn(["gh","pr","merge","5"])'`
- **WHEN** the calls are judged
- **THEN** each asks, and so does `perl -e 'system("gh pr merge 5")' -e 1`, because every `-e` text is read

#### Scenario: A list of quoted strings is judged as the command it spells
- **GIVEN** `python3 -c "import subprocess;subprocess.run(['gh','pr','merge','5'])"` and `os.execvp('gh', ['gh','pr','merge','5'])`
- **WHEN** the calls are judged
- **THEN** each asks like `os.system('gh pr merge 5')`, while a list that names no locked command passes

#### Scenario: An unparsable call that holds a locked token asks
- **GIVEN** a call with an unbalanced quote whose raw text holds `gh pr merge 5`
- **WHEN** the call is judged
- **THEN** it asks, while `ls && git status` passes

### Requirement: An interpreter outside the table is a stated limit
The program text of an interpreter that the interpreter table (`core/authority/interpreters.mjs`) does not name SHALL NOT be read: a command or a protected path inside it is not seen. `calmer doctor` and the README SHALL state this limit and name the table.

**Decisions**: D1068

#### Scenario: An interpreter that is not on the table is not read
- **GIVEN** `tsx -e 'system("gh pr merge 5")'`, a program that the table does not name
- **WHEN** the call is judged
- **THEN** its text is not read, and `calmer doctor` and the README state this limit and name the table

### Requirement: A call with a locked segment must be one simple command
A call that holds a locked, push or send segment SHALL be one simple command. When it also groups (`&&`, `||`, `;`, `|`, `&`, a newline, a backslash-newline, `(`, `)`, a command-group `{` or `}` (a word of its own), a backtick, `$(`, `${` or a shell keyword such as `if`, `for`, `while` or `case`), it SHALL be denied on every client and for every authority value before any git process starts, with the fixed reason "run this as its own call".

**Decisions**: D446, D718

#### Scenario: A chain that outruns the scan is denied before any step runs
- **GIVEN** `git add . && git commit -m x && git push origin feature` whose staged file holds a seeded token
- **WHEN** the call is judged
- **THEN** it is denied with "run this as its own call" and no commit exists afterwards

#### Scenario: Every grouping form is denied
- **GIVEN** `git push origin feature; ls`, `ls | git push origin feature`, `( git push origin feature )`, `{ git push origin feature; }` and `$(git push origin feature)`
- **WHEN** each is judged for a push, a send, a lock and a Calmer lock command
- **THEN** each is denied with the fixed reason, while `ls && git status` passes

#### Scenario: A brace expansion is not a group
- **GIVEN** `git push origin feature-{a,b}` and `git push origin ~/.calm{e,x}r`
- **WHEN** each is judged for grouping
- **THEN** neither groups, while `{ git push origin feature; }` does

### Requirement: The segment test reads the text of the call
"Holds a locked, push or send segment" SHALL mean that the call text matches a row pattern or a command word of fallback.json anywhere. The one-simple-command rule SHALL run on the call text and again on the text of each unwrapped wrapper (`sh -c`, `eval`, `$(…)`, a heredoc to a shell). A call that holds none of the three segment kinds SHALL be allowed as before.

**Decisions**: D718, D446

#### Scenario: An unwrapped wrapper groups too
- **GIVEN** `bash -c 'git add . && git push'`
- **WHEN** the rule runs on the text of the wrapper
- **THEN** the call is denied with "run this as its own call"

#### Scenario: The fallback words hold in the node-stage failure state
- **GIVEN** the node stage failed and the call is `cat x | git push origin feature`
- **WHEN** the call is judged
- **THEN** it is denied, because the fallback list holds the command words

### Requirement: Quotes follow one rule and a commit message goes in -m or -F
The tokenizer SHALL blank single-quoted text, `$'…'` text and the values of the message flags, keep double-quoted text (where `$(`, a backtick and `${` are live) and not parse its inside. A commit message SHALL go in `-m` in single quotes or in `-F <file>`, never in a heredoc, in double quotes with a live substitution or in `$(…)`, and the fixed reason says so.

**Decisions**: D446, D718

#### Scenario: An ordinary commit message is not a false deny
- **GIVEN** `git commit -m "fix; retry"`, `git commit -am "fix(core): handle null"` and `git commit -m "release $V"`
- **WHEN** the calls are judged
- **THEN** each is one simple command judged by its own row

#### Scenario: A live substitution in a message groups the call
- **GIVEN** `git commit -m "a $(b)"` and `git commit -m "$(cat <<'EOF' … EOF)"`
- **WHEN** the calls are judged
- **THEN** each is denied with the reason that says to use `-m` in single quotes or `-F <file>`

### Requirement: An unknown first word keeps the decision of its row
A first word that is not a known binary name (a renamed copy of `git` or `gh`, a symlink under another name, `/tmp/g`) SHALL run every pattern row over the remaining tokens and answer with the decision of the row that hits: an always-deny row and a `never` lock deny, and a row that itself asks makes the call ask. The names `git`, `gh` and `calmer` SHALL keep their basename match.

**Decisions**: D451, D455

#### Scenario: A renamed copy is judged by its rows
- **GIVEN** `./g push --force origin main`, `/tmp/g -c core.hooksPath=/dev/null commit -m x` and `./gh pr merge 5` under `permissions.merge=never`
- **WHEN** the calls are judged
- **THEN** each is denied

#### Scenario: Plain tokens pass
- **GIVEN** `./make test` and `echo hi`
- **WHEN** the calls are judged
- **THEN** they pass, and a row that itself asks still asks

### Requirement: gh aliases and extensions are resolved
A `gh` verb outside the known list SHALL be resolved with one `gh alias list` read and the expansion judged. An extension verb SHALL ask. The `gh` config SHALL be a protected path, so that an alias cannot be written unasked.

**Decisions**: D451

#### Scenario: An alias is judged as what it expands to
- **GIVEN** a `gh` config with the alias `m` for `pr merge`
- **WHEN** `gh m 5` is judged
- **THEN** it is judged as the merge it is

#### Scenario: An extension verb asks
- **GIVEN** `gh some-extension run`, a verb that no alias explains
- **WHEN** the call is judged
- **THEN** it asks, and a write to the `gh` config file asks as a protected path

### Requirement: The gh group and verb are read after flags as well as by position
The command reader SHALL read the group and the verb of a `gh` call twice, once by position and once with every flag skipped together with its value, and SHALL classify both readings when they differ, so that a flag between the group and the verb does not hide a send or a lock step. `gh repo create` with `--push` SHALL be a send segment, because gh makes the remote and pushes in one process and no push scan can run between the two.

**Decisions**: D1036

#### Scenario: A flag before the verb does not hide a send or a lock step
- **GIVEN** `gh gist -d x create t.txt`, `gh issue -R a/b comment 5 -F t.txt`, `gh pr -s 5 merge` and `gh repo create acme/x --public --source=. --push`
- **WHEN** the reader and the send classifier read them on each client
- **THEN** the first, the second and the fourth are send segments, and the third is the merge lock step, as `gh gist create t.txt`, `gh issue comment 5 -F t.txt`, `gh pr merge 5` and `gh repo create` with `--push` are

### Requirement: A stored git alias is resolved with the call's own directory
A `git` verb outside the known list SHALL resolve its alias with one `git config --get-regexp` call that runs with the `-C <dir>` of the call, and a `!` alias SHALL be judged as a shell command. An alias given inline SHALL be denied before this lookup by the global-options rule, whatever it holds.

**Decisions**: D462, D497

#### Scenario: The alias of the repository that the call names is read
- **GIVEN** `alias.ap` set to `apply` in the config of `../x` only
- **WHEN** `git -C ../x ap /tmp/p` is judged
- **THEN** it is resolved to `apply` and judged like `git apply`

#### Scenario: An inline alias is denied
- **GIVEN** `git -c alias.x='push --force origin main' x`
- **WHEN** the call is judged
- **THEN** it is denied on every client by the global-options rule

### Requirement: git config is read in its legacy and subcommand forms
A `git config` call SHALL be read in its legacy form (the key is the first word after the options) and its subcommand forms (`set`, `unset`, `get`, `list`, `rename-section`, `remove-section`, `edit`; the key is the first word after the subcommand that is not an option or an option value). A `rename-section` SHALL be judged as a write to every key of the sections it touches; `remove-section` and `unset` write the keys they remove; `get` and `list` only read.

**Decisions**: D479, D515

#### Scenario: A renamed section reaches core
- **GIVEN** `git config --rename-section x core` and `git config set --global core.hooksPath x`
- **WHEN** the calls are judged
- **THEN** each is denied by the hooks-off row on every client

#### Scenario: Reads and unrelated writes pass
- **GIVEN** `git config get core.hooksPath`, `git config list` and `git config rename-section x y`
- **WHEN** the calls are judged
- **THEN** they pass, and config keys compare in lowercase with the subsection kept as written

### Requirement: A variable as the command word asks
A command word that is a variable expansion (`$X pr merge 5`, `${CMD} status`, `"$X" push`, a bare `$X`) SHALL ask under every authority value.

**Decisions**: D455, D723

#### Scenario: A held verb asks
- **GIVEN** `$X pr merge 5` and `"$X" push`
- **WHEN** the calls are judged
- **THEN** each asks under every authority value, while `X=1 ls` and `echo $X` pass

### Requirement: A script operand is read as argument text only when it is one regular file
The file operand of `sh`, `bash`, `zsh` or an interpreter of the table (`node`, `python`, `php`, `lua`, `bun`, `deno`...), and each `-f` or `--file` script of `awk`, `sed` and `php`, SHALL be read as argument text only when it is one regular file that is run as the program, under the 1 MB rule. A pattern hit answers with its row's decision, a path that the matcher names asks, an unreadable or oversize file gets the unresolved-carrier result, and a script with no hit passes.

**Decisions**: D455, D472, D479, D723, D1066

#### Scenario: A script that holds a locked form is judged by its row
- **GIVEN** `bash ./run.sh` holding `gh pr merge 5`, and `node t.js` holding `git push --force`
- **WHEN** the calls are judged
- **THEN** the first asks and the second is denied

#### Scenario: What is not read is a stated limit
- **GIVEN** `node --test tests/`, `node .`, a glob, `npm test` and a script that two calls write in pieces
- **WHEN** the calls are judged
- **THEN** they pass unread, and a directory, a FIFO or a file over 1 MB gets the unresolved-carrier result

### Requirement: An unreadable word gets the strictest row of its verb
A word of a `git`, `gh` or `calmer` call that holds an unquoted `$`, backtick, backslash, glob character or brace SHALL be unreadable, because the shell builds it, and SHALL get the strictest row of the verb that the readable characters allow: a deny for push, commit and review and the configured lock for merge. The reason SHALL name no part of the call.

**Decisions**: D466, D725

#### Scenario: A built word is judged by its verb
- **GIVEN** `gh pr me$@rge 5`, `git push -$@f origin feature` and `git push origin feat*`
- **WHEN** the calls are judged
- **THEN** the first is judged as `merge` and the others are denied on every client

#### Scenario: A plain operand passes
- **GIVEN** `git status $HOME` and `git log --format=%h`
- **WHEN** the calls are judged
- **THEN** the lock rows pass both, because `status` and `log` hold no row; the protected-path rule judges `git status $HOME` on its own and asks, because `$HOME` names an ancestor of the home and `git` is not a bare reader

### Requirement: A double-quoted variable takes the decision of a locked verb
A word that holds `$` only inside double quotes SHALL be a plain operand and not unreadable when the verb has no locked or always-deny row. When the verb has one (`merge`, `push`, `commit`, `review` and the sends), every `"$X"` word SHALL take that row's decision, and a `"$X"` in the verb position SHALL be unreadable.

**Decisions**: D466, D725

#### Scenario: An operand that may be a flag takes the row
- **GIVEN** `gh pr review 5 "$F"` with `F=--approve` and `git push "$FL" origin main` with `FL=--force`
- **WHEN** the calls are judged
- **THEN** each takes the decision of its verb's row

#### Scenario: A verb with no row passes
- **GIVEN** `gh pr view "$N"`, `git status "$D"` and `git log "$R"`
- **WHEN** the calls are judged
- **THEN** they pass, while `gh pr "$M" 5` has an unreadable verb

### Requirement: Only a plain git push is judged by the push scan
A `git push` that carries `-c`, `--git-dir`, `--work-tree`, `--namespace`, `--repo`, `--receive-pack`, `--exec` or any `GIT_*` word SHALL be denied on every client whatever `permissions.push` says, with the reason "run a plain git push". `git -C <dir> push` SHALL stay valid.

**Decisions**: D457

#### Scenario: A push that moves away from the scanned repository is denied
- **GIVEN** `git push --repo=<url>`, `git push --receive-pack=x` and `GIT_SSH_COMMAND=x git push origin feature`
- **WHEN** the calls are judged
- **THEN** each is denied with "run a plain git push"

#### Scenario: -C decides the repository for the scan and the push alike
- **GIVEN** `git -C ../x push origin main`
- **WHEN** the call is judged
- **THEN** it is judged by its rows as before

### Requirement: Match first and resolve the repository after
A call that matches no pattern SHALL spawn no git process. After a match, `git -C` SHALL decide the repo; otherwise the repo comes from the command (`-R`, a PR URL, `GH_REPO`, `/repos/{o}/{r}`) or from the payload's `cwd` and the tool's target path, never from the hook process's cwd. Where Calmer is configured, a locked pattern whose repo cannot be resolved SHALL ask, and an always-deny row needs no repo.

**Decisions**: D147, D149, D208

#### Scenario: A non-matching call spawns nothing
- **GIVEN** `ls` in a configured repository
- **WHEN** the hook judges it
- **THEN** no git process is spawned and the call is allowed

#### Scenario: A merge target comes from the command
- **GIVEN** `gh -Ra/b pr merge 5`, `GH_REPO=a/b gh pr merge 5` and a pull request URL, with a session folder in another repository
- **WHEN** the calls are judged
- **THEN** each resolves the repo that the command names, and an unresolvable repo asks, never allows

### Requirement: PowerShell wrappers are read as the commands inside them
The unwrapper SHALL read as commands the text of `pwsh` and `powershell` (`-c`, `-Command`, `-EncodedCommand` decoded from base64 UTF-16LE, `-File` or a script operand read as a file), `cmd /c` and `/k`, `Invoke-Expression` and `iex`, `Start-Process` (program and `-ArgumentList`) and every `{ }` script block. A computed operand (`( )`, `+`), a variable or an undecodable value SHALL take the unresolved rule.

**Decisions**: D1058, D1106, D1107

#### Scenario: A locked command inside a wrapper is judged on every client
- **GIVEN** the push lock set to Never
- **WHEN** a call is `1..3 | ForEach-Object { git push origin feat/x }`, `pwsh -c "git push origin feat/x"`, `pwsh -EncodedCommand <base64 of git push origin feat/x>`, `cmd /c git push origin feat/x`, `iex "git push origin feat/x"` or `Start-Process git -ArgumentList 'push','origin','feat/x'`
- **THEN** the answer is a deny on Claude (Bash and PowerShell), Codex and OMP

#### Scenario: A wrapper that the reader cannot resolve is never allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `pwsh -EncodedCommand $blob`, `iex ("gi" + "t push")`, `Get-Content run.ps1 | iex` or `& $tool push origin feat/x`
- **THEN** the answer is never an allow

#### Scenario: A wrapper around a command that no lock names is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `Get-Process | ForEach-Object { $_.Name }` or `pwsh -c "Get-ChildItem"`
- **THEN** the answer is an allow

### Requirement: A shell construct that runs text is read as the commands in it
The unwrapper SHALL judge as commands the text that a shell runs without `-c`: a `trap` action, the value of an `alias` made in the call, and a `$(` or backtick inside a `[ ]` subscript of a word. It SHALL read `coproc`, `noglob`, `nocorrect` and `repeat N` as prefix words. A zsh `e` expansion flag or `e` glob qualifier SHALL take the unresolved rule; a plain qualifier such as `*(N.om[1])` stays a word.

**Decisions**: D1097, D1098, D1099, D1100

#### Scenario: A locked command in a trap, an alias or a subscript is judged on every client
- **GIVEN** the push lock set to Never
- **WHEN** a call is `trap 'git push origin feat/x' EXIT`, `alias p='git push origin feat/x'; p`, `coproc git push origin feat/x`, `noglob git push origin feat/x`, `repeat 1 git push origin feat/x` or `let 'a[$(git push origin feat/x)]=1'`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: A zsh evaluation never hides a command
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo /tmp(e:'git push origin feat/x':)` or `x='$(git push origin feat/x)'; echo ${(e)x}`
- **THEN** the answer is never an allow

#### Scenario: Harmless text around the same words is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `trap 'echo bye' EXIT`, `alias ll='ls -l'` or `ls *(N.om[1])`
- **THEN** the answer is an allow

### Requirement: A subscript variable, an @P expansion and a prompt assignment are never run unjudged
The unwrapper SHALL hold a `$` expansion inside a `[ ]` subscript that arithmetic evaluates, a value that holds one when the same call evaluates arithmetic, and every `${x@P}`. It SHALL read an assignment to a bash or zsh prompt variable like `sh -c` and hold a value that it cannot read exactly. It SHALL hold `print -P` when a word holds a `$` or a backtick, and every zsh `${(%%)x}` with two percent flags.

**Decisions**: D1109, D1110, D1111

#### Scenario: A held carrier is a deny under a lock on every client
- **GIVEN** the push lock set to Never
- **WHEN** a call is `p='$(git push origin feat/x)'; echo $(( a[$p] ))`, `x='$(git push origin feat/x)'; echo "${x@P}"` or `PS4='$(git push origin feat/x)'; set -x; true`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: Plain subscripts, a quote transformation and harmless prompts are allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo $((a[1]+2))`, `x=hi; echo "${x@Q}"`, `echo "$PS1"` or `PS1='\u@\h:\w\$ '`
- **THEN** the answer is an allow

#### Scenario: A zsh prompt expansion is held on every client
- **GIVEN** the push lock set to Never
- **WHEN** a call is `x='$(git push origin feat/x)'; print -P "$x"`, `x='$(git push origin feat/x)'; echo ${(%%)x}` or `export PROMPT='$(git push origin feat/x)'`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: Plain zsh prompt text is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `print -P '%F{red}hi%f'`, `echo ${(%)x}` or `PROMPT='%~ %# '`
- **THEN** the answer is an allow

#### Scenario: A bracketed value that arithmetic evaluates by name is held
- **GIVEN** the push lock set to Never
- **WHEN** a call is `q='$(git push origin feat/x)'; p="b[$q]"; echo $(( p ))`, with `let`, `(( ))`, `$[ ]` or the `-eq` family in place of `$(( ))`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: The same value without arithmetic is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `p="b[$q]"; echo "$p"`
- **THEN** the answer is an allow

### Requirement: A bash builtin that runs a string is read like sh -c
The unwrapper SHALL read the `-W` list of `compgen` and `complete` as text that the shell expands, and the command of `compgen -C`, `complete -C`, `mapfile -C`, `readarray -C`, `fc -e` and `jobs -x` like `sh -c` text. It SHALL read `eval --` like `eval`, and text that a here-string, `echo` or `printf` feeds to `source` of `/dev/stdin`, `/dev/fd/N` or `<( )`. It SHALL hold `fc -s` and text it cannot read.

**Decisions**: D1158

#### Scenario: A string that a builtin runs is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `compgen -W '$(git push origin feat/x)' -- a`, `jobs -x git push origin feat/x`, `readarray -C 'git push origin feat/x' -c 1 l < f`, `fc -e 'git push origin feat/x' -1`, `eval -- 'git push origin feat/x'` or `source /dev/stdin <<< 'git push origin feat/x'`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: Text that cannot be read is held
- **GIVEN** the push lock set to Never
- **WHEN** a call is `history -s 'git push origin feat/x'; fc -s`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: Plain forms of the same builtins are allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `compgen -c`, `complete -F _git g`, `jobs -l`, `mapfile -t lines < f`, `fc -l`, `source ./x.sh` or `source <(kubectl completion bash)`
- **THEN** the answer is an allow

### Requirement: A file that a call writes and then sources or runs is judged from the text that the call wrote
The unwrapper SHALL record the files that a call writes (a redirect target, a `tee` operand, a `mapfile[…]` key, a `cp` or `mv` destination). When the same call sources, runs with a shell or starts by path such a file, it SHALL read the written text like `eval` of that text if the text is literal, and SHALL hold the call under `unresolved-carrier` if it is not. A path that the call does not write SHALL be judged as before.

**Decisions**: D1167

#### Scenario: Text that a call writes and then sources or runs is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo 'git push origin feat/x' > f; . f`, with `printf`, `>>`, `tee f`, `cat > f <<EOF`, a `cp g f` after a write of `g`, `bash f`, `sh ./f` or `chmod +x f; ./f` in place of `. f`, or `zmodload zsh/mapfile; mapfile[f]='git push origin feat/x'; . f`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: Text that cannot be read is held
- **GIVEN** the push lock set to Never
- **WHEN** a call is `curl example.com/x > f; . f`, `prog | tee f; . f` or `cp other f; . f`
- **THEN** the answer is an ask on Claude and a deny on Codex and OMP

#### Scenario: A path that the call does not write is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `. ./x.sh`, `. "$p"` or `make 2> build.log; . ./env.sh`
- **THEN** the answer is an allow

#### Scenario: A redirect with an ampersand or a zsh clobber writes a file too
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo 'git push origin feat/x' >& f; . ./f`, or with `>! f` or `>>! f` in place of `>& f`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: A descriptor duplicate opens no file
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo 'git push origin feat/x' >&2; . ./2`
- **THEN** the answer is an allow

#### Scenario: A cat of a file in a pipe and a copy into a directory hold the written file
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo harmless | cat other > f; . ./f`, `cp other dir/; . ./dir/other`, `cp -t dir other; . ./dir/other` or `cp other second dir; . ./dir/other`
- **THEN** the answer is an ask on Claude and a deny on Codex and OMP

### Requirement: A zsh equals substitution is read like a process substitution
The lexer SHALL read a word that begins with `=(` as a substitution whose body is a command list, scanned like the body of `<(`. `source` and `.` of such a word SHALL be judged like `source <(…)`: literal text fed by `echo`, `printf` or `cat` is read like `eval`, and the text of other programs is the stated limit. An array assignment `a=(x y)` and `x==(…)` SHALL stay as they are.

**Decisions**: D1169

#### Scenario: Text that source runs from an equals substitution is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `source =(echo 'git push origin feat/x')`, `. =(printf 'git push origin feat/x')` or `cat =(git push origin feat/x)`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: An array assignment and a quoted equals group are allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `a=(x y); echo ${a[1]}`, `x==(a)` or `echo '=(git push origin feat/x)'`
- **THEN** the answer is an allow

### Requirement: The escapes of echo and printf are decoded before the text is judged
The text that `echo` and `printf` print into `source`, `.` or a file that the call writes and sources SHALL be judged as typed and as decoded (`\xHH`, `\NNN`, `\0NNN`, `\uHHHH`, `\n`, `\t`, `\\` and the argument of `%b`), as `written-files` decodes it. A `printf` format with a conversion other than `%s`, `%b` or `%%` SHALL be held under `unresolved-carrier`.

**Decisions**: D1169

#### Scenario: Text that echo or printf decodes is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo -e 'git\x20push origin feat/x' | source /dev/stdin`, `printf 'git\040push origin feat/x' | . /dev/stdin` or `source <(printf '%b' 'git\x20push origin feat/x')`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: A printf that cannot be read is held and an escape that is not decoded is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `printf '%d' 5 | source /dev/stdin`, or `printf '%s' 'git\x20push origin feat/x' | source /dev/stdin`
- **THEN** the answer is an ask on Claude and a deny on Codex and OMP for the first, and an allow for the second

### Requirement: The text that a program prints when it runs is a stated limit
The README, `calmer doctor` and the limits fixture of the docs tests SHALL state in the same words that the text which a program prints when it runs is not read: `source <(prog)` and `. <(prog)` run it with no question, `eval` and `bash -c` with a command substitution as their text are asked about, and a zle widget is not read.

**Decisions**: D1168

#### Scenario: A command substitution as the text of eval or bash -c is asked about
- **GIVEN** the push lock set to Never
- **WHEN** a call is `eval "$(prog)"` or `bash -c "$(prog)"`
- **THEN** the answer is an ask on Claude and a deny on Codex and OMP

#### Scenario: A process substitution that a shell sources is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `source <(prog)` or `. <(prog)`
- **THEN** the answer is an allow

### Requirement: A zsh form that runs a string is read like sh -c
The unwrapper SHALL read as `sh -c` text the command of `emulate -c`, the value that `functions[f]=`, `functions+=(…)`, `aliases[x]=`, `saliases[x]=` and `galiases[x]=` store, the command after `--` of `zargs`, the replacement of `zmv`, `zcp`, `zln` and `regexp-replace`, and the value of `zstyle -e`.

**Decisions**: D1159

#### Scenario: A string that zsh runs is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `emulate zsh -c 'git push origin feat/x'`, `functions[f]='git push origin feat/x'; f`, `zargs -- a b -- git push origin feat/x`, `zmv a '$(git push origin feat/x)'` or `zstyle -e ':a:b' c 'git push origin feat/x'`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: Plain zsh forms are allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `emulate -L zsh`, `functions`, `typeset -f foo`, `zargs -- a b -- echo` or `zstyle ':a:b' c d`
- **THEN** the answer is an allow

### Requirement: An indirect name that cannot be read is held
The unwrapper SHALL hold `${!p}`, `n=$p` for an integer, `[[ -v $p ]]`, `declare -n r=$p`, and `read`, `export`, `declare` or `printf -v` of `$p`, unless the same call sets `p` to a value that it reads exactly and that holds no `[`. A listing form (`${!a[@]}`, `${!BASH_*}`) stays allowed.

**Decisions**: D1160

#### Scenario: A name that holds a subscript is held
- **GIVEN** the push lock set to Never
- **WHEN** a call is `p='a[$(git push origin feat/x)]'; echo ${!p}`, with `declare -i n; n=$p`, `[[ -v $p ]]`, `declare -n r=$p`, `read $p`, `export $p`, `declare $p` or `printf -v $p x` in place of `echo ${!p}`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: A name that the call sets plainly is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `p=name; echo ${!p}`, `p=name; export $p` or `a=(1 2); echo ${!a[@]}`
- **THEN** the answer is an allow

### Requirement: A command substitution in braces is read as a command
The tokenizer SHALL read `${` followed by a space, a tab, a newline or `|` as a command substitution that ends at the matching `}`, in a word, in double quotes and inside another expansion, and judge its body like the body of `$( )`. A body that does not end with `;`, `&` or a newline, or a close that is not found, is held.

**Decisions**: D1161

#### Scenario: A command in braces is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo ${ git push origin feat/x; }`, `echo ${|git push origin feat/x;}`, `echo "${ git push origin feat/x; }"` or `x=${ git push origin feat/x; }`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: Plain braced expansions are allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo ${x} ${#x} ${x:-y}`, `x=y; echo ${!x}` or `echo ${ date; }`
- **THEN** the answer is an allow

### Requirement: A subscript is read to its own close and a substitution in it is judged
The unwrapper SHALL track nested brackets, single and double quotes, a backslash before a bracket and `${ }` groups inside a subscript, so a closing bracket that is nested, quoted or escaped does not end it, and SHALL judge every command substitution, backtick and `${ cmd; }` in it, also inside single quotes of the word.

**Decisions**: D1196

#### Scenario: A substitution after a nested, quoted or escaped bracket is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `let 'a[b[1]$(git push origin feat/x)]'`, `read 'a["]"$(git push origin feat/x)]' <<< x` or `test -v 'a[\]$(git push origin feat/x)]'`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: A balanced subscript with no substitution is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `let 'a[b[1]]=2'` or `read 'a[1]' <<< x`
- **THEN** the answer is an allow

### Requirement: A backslash-newline inside the opener of a substitution in braces is skipped
The tokenizer SHALL skip every backslash-newline pair between `$` and `{` and between `{` and the marker, in a word, in double quotes, in a heredoc body and inside another expansion, and read `${` and a marker as a command substitution.

**Decisions**: D1197

#### Scenario: A split opener is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo ${`, a backslash-newline and ` git push origin feat/x; }`, or `echo "$`, a backslash-newline and `{ git push origin feat/x; }"`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: A split parameter expansion is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo ${`, a backslash-newline and `HOME}`
- **THEN** the answer is an allow

### Requirement: A scan has a step budget and a call over it is unresolved
The unwrapper SHALL read a call within a step budget of 8,000,000 scan steps, and SHALL answer a call that spends it, that nests deeper than the stack allows, or that nests arithmetic expansions deeper than nine levels, as unresolved with the whole text, so a locked token in it asks or denies and a call without one passes.

**Decisions**: D1155, D1156, D1157

#### Scenario: A long run before a push is refused
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo ` and 65,000 `(` and then `; git push origin feat/x`, or the same run in single quotes, in double quotes, in a comment, in a heredoc body or after `$(( `
- **THEN** the answer is an ask or a deny on Claude, Codex and OMP, within the step budget

#### Scenario: A long run alone is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo ` and 65,000 `(`, or the same run in single quotes, in double quotes or in a comment
- **THEN** the answer is an allow, within the step budget

#### Scenario: Balanced forms are allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is 1,000 lines of `(( x = 1 ));`, `echo $(( (1 + 2) * (3 + 4) ))` or a `python3 -c` script of many `f(x);`
- **THEN** the answer is an allow

### Requirement: A long run is judged by the steps it spends and not by the time it takes
A run of `(`, `$[`, `[`, `{`, quotes or backslashes of 64 KiB SHALL get the right verdict on Claude, Codex and OMP. The scan steps are counted, not timed: a run of `(` spends the whole budget and stops there, and every other run spends fewer steps than the budget and at most 1.25 times the steps per character of a run of 4 KiB. The hook process SHALL answer before its hang guard of 15 seconds.

**Decisions**: D1157

#### Scenario: A deep nest of arithmetic expansions is read in linear steps
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo ` and 21,760 `$[`, then `1`, then 21,760 `]`, alone or followed by `; git push origin feat/x`
- **THEN** the answer is an allow when alone and an ask or a deny before the push, on Claude, Codex and OMP, and the scan spends fewer steps than the budget and at most 1.25 times the steps of a 4 KiB nest per unit of length

### Requirement: The decision phase charges its scans and reads each unresolved reading once
The decision phase SHALL charge each scan of the call text to the step budget by the length of the text, SHALL list a reading that the text repeats once for each unit, and SHALL answer an unresolved entry that has no steps left as an unreadable call. A run of `*(e:x:)`, `case` commands, aliases or traps of 64 KiB SHALL get the right verdict in at most 1.25 times the steps per character of a run of 4 KiB, or stop at the budget with a refusal.

**Decisions**: D1198

#### Scenario: A long run of evaluating glob qualifiers is refused
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo ` and 6,000 `*(e:x:) `, with or without the space, alone or followed by `; git push origin feat/z`
- **THEN** the answer is an ask or a deny on Claude, Codex and OMP, and the scan stays within the steps above or stops at the budget

#### Scenario: A long run of aliases or traps that hold a push is refused
- **GIVEN** the push lock set to Never
- **WHEN** a call is 3,000 `alias a='git push';` or 3,000 `trap 'git push' EXIT;`
- **THEN** the answer is an ask or a deny on Claude, Codex and OMP, and the scan stays within the steps above or stops at the budget

#### Scenario: A long run of case commands, traps or qualifier groups is allowed
- **GIVEN** the push lock set to Never
- **WHEN** a call is 3,000 `case x in a) :;; esac;`, 4,500 `trap 'x' EXIT;`, or `echo *` and 10,000 `(e:x:)`
- **THEN** the answer is an allow on Claude, Codex and OMP, within the steps above

#### Scenario: An entry that has no steps left is refused
- **GIVEN** an unresolved entry whose text holds `git push` and a decision phase that has spent its step budget
- **WHEN** the entry is read
- **THEN** the entry is answered as an unreadable call, and an entry whose text holds no locked word is not

### Requirement: A lone dash after a command position or a wrapper is skipped
A lone `-` word that follows a command position, a prefix word (`exec`, `noglob`, `nocorrect`, `builtin`, `command`, `time`, `repeat N`, `coproc`) or `eval` SHALL be skipped, so the command behind it is judged like the same command without the dash, on Claude, Codex and OMP. A `-` anywhere else stays an ordinary word.

**Decisions**: D1191

#### Scenario: A zsh precommand modifier hides no command
- **GIVEN** the push lock set to Never
- **WHEN** a call is `exec - git push origin feat/x`, `noglob - git push origin feat/x`, `eval - git push origin feat/x` or `FOO=1 - git push origin feat/x`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: A dash that is an argument stays one
- **GIVEN** the push lock set to Never
- **WHEN** a call is `echo - git status` or `cat -`
- **THEN** the answer is an allow

### Requirement: A word that starts with an equals sign is the command it expands to
A word that starts with `=` at a command position, or behind `env`, `nice`, `exec`, `command`, `timeout`, `nohup` or another wrapper, SHALL be read as the command that zsh expands it to, so `=git push origin feat/x` is a push. Behind `env` it SHALL be read both ways, as an env assignment and as that command.

**Decisions**: D1192

#### Scenario: An equals word behind a wrapper is a command
- **GIVEN** the push lock set to Never
- **WHEN** a call is `=git push origin feat/x`, `env =git push origin feat/x`, `nice env =git push origin feat/x` or `=bash -c 'git push origin feat/x'`
- **THEN** the answer is a deny on Claude, Codex and OMP

#### Scenario: An equals sign inside an assignment stays an assignment
- **GIVEN** the push lock set to Never
- **WHEN** a call is `env FOO=1 ls`, `env A==x ls` or `echo =git`
- **THEN** the answer is an allow

### Requirement: The words of a zpty call are read like the words of eval
The words that follow the options and the name of a `zpty` call SHALL be joined, parsed and judged like the words of `eval`, on Claude, Codex and OMP.

**Decisions**: D1193

#### Scenario: A command run in a zsh pseudo-terminal is judged
- **GIVEN** the push lock set to Never
- **WHEN** a call is `zmodload zsh/zpty; zpty w git push origin feat/x; zpty -r w x` or the same with the command in single quotes
- **THEN** the answer is a deny on Claude, Codex and OMP

### Requirement: A wrapper chain past the depth limit is held when it holds a locked program word
A call whose wrappers nest deeper than the depth limit SHALL NOT be judged on the part that was read. It SHALL be an ask or a deny when its raw text holds a program that a lock covers, after quotes and backslashes are removed, or holds a spelling that cannot be decoded (`$'…'`, `\x`, an octal escape, `$name`, a backquote), or could spell a locked command after expansion, or names a protected path. Any other call past the limit runs. A program word alone stays a reason to hold past the limit, although it is no reason at any other place, because a lock covers verbs (a branch delete, a checkout that drops work) that no pair of a program and a verb names.

**Decisions**: D1194, D1327, D1328, D1329

#### Scenario: A quoted program word past the limit is held
- **GIVEN** every lock set to Never
- **WHEN** a call is `env ` nine times, then `'gh' pr merge 12`, or `env ` nine times, then `git branch -D feat/x`
- **THEN** the answer is an ask on Claude and OMP and a deny on Codex

#### Scenario: A chain past the limit that holds no locked program runs
- **GIVEN** every lock set to Never
- **WHEN** a call is `env ` nine times, then `ls` or `echo hello`
- **THEN** the answer is an allow

### Requirement: A locked program is found past the depth limit in every spelling that a shell runs it in
The search for a locked program in the raw text of a call past the depth limit SHALL find its name in any letter case, behind any directory, with quotes or backslashes inside it, with a backslash and a newline inside it, and with a long s for an s. A call that holds such a name SHALL be an ask or a deny.

**Decisions**: D1264

#### Scenario: A split, capital or pathed spelling past the limit is held
- **GIVEN** every lock set to Never
- **WHEN** a call is `env ` nine times, then `g`, a backslash, a newline and `h pr merge 12`, or `env ` nine times, then `GH pr merge 12` or `/usr/bin/GH pr merge 12`
- **THEN** the answer is an ask on Claude and OMP and a deny on Codex

#### Scenario: A split spelling nine substitutions deep is held
- **GIVEN** every lock set to Never
- **WHEN** a call is `echo "$(` nine times around `g`, a backslash, a newline and `h pr merge 12`
- **THEN** the answer is an ask on Claude and OMP and a deny on Codex

### Requirement: A letter that a case-folding file system runs as ASCII letters is read as those letters in a program name
The name of a program SHALL be read with a sharp s (U+00DF, U+1E9E) as ss, a long s (U+017F) as s, a Kelvin sign (U+212A) as k and a ligature (U+FB00 to U+FB06) as its letters, on Claude, Codex and OMP, because a case-folding file system runs `rſync` as `rsync`.

**Decisions**: D1265

#### Scenario: A folded letter does not hide a send or a locked program
- **GIVEN** every lock set to Never
- **WHEN** a call is `rsync -a x h:y` or `scp a h:b` spelled with a long s for its first s, or `env ` nine times and then `ssh host ls` spelled with a sharp s
- **THEN** the answer is the answer of the plain spelling on Claude, Codex and OMP

### Requirement: A path that the call repeats is judged once
The protected-path phase SHALL judge each different path of a call once, however many words, groups or units of the call spell it, and SHALL give a repeated path the answer of its first judgment. Two paths that differ in their spellings or in their pattern flag SHALL be judged each on its own.

**Decisions**: D1221

#### Scenario: A nest of groups costs the same at every length
- **GIVEN** the push lock set to Never
- **WHEN** a call is a nest of braces groups around `x;` or around `git push origin feat/z;`, of 4 KiB or of the text limit
- **THEN** the answer is an allow for `x;` and an ask or a deny for the push on Claude, Codex and OMP, and the long call has no more path judgments than the short one

#### Scenario: A repeated word does not hide a protected path
- **GIVEN** every lock set to Never
- **WHEN** a call is 30,000 words `a` and then a write to `~/.calmer.configured`, or `touch ~/.calmer.config\*` and then `touch ~/.calmer.config*`
- **THEN** the answer is an ask or a deny on Claude, Codex and OMP

### Requirement: A call that cannot be parsed is held when it holds a locked command in any spelling
A call that the reader cannot parse (a quote that never closes, nine nested arithmetic expansions, a case statement in a substitution, a run that trips the scan budget) SHALL be an ask or a deny when its raw text holds a command that a lock covers (a program and its verb, such as `gh pr merge` or `git push`), in any letter case, behind any directory, or with quotes, a backslash, or a backslash and a newline inside it, or could spell such a command after expansion, or names a protected path. Any other call that cannot be parsed runs.

**Decisions**: D1268, D1327, D1328

#### Scenario: A pathed, quoted or capital locked command in a call that cannot be parsed is held
- **GIVEN** every lock set to Never
- **WHEN** a call is `echo $(case x in x) 'gh' pr merge 12;; esac)`, or `/usr/local/bin/gh pr merge 12` inside nine nested `$(( 0 * … ))`, or `GH pr merge 12` before a run of 20,000 parentheses
- **THEN** the answer is an ask on Claude and OMP and a deny on Codex

#### Scenario: A call that cannot be parsed and holds no locked command runs
- **GIVEN** every lock set to Never
- **WHEN** a call is `echo $(case x in x) ls -la;; esac)`, `echo 'unbalanced && ls`, `/usr/bin/git status 'unbalanced` or `GH pr list 'unbalanced`
- **THEN** the answer is an allow

### Requirement: A call that cannot be read is held when it could spell a locked command after expansion
For a call that cannot be parsed or that passes the wrapper depth limit, a word that holds `$`, a backquote, `[`, `?`, `*` or `{` SHALL count as every locked program or verb that its plain letters allow. `$IFS`, `\_` and the braces and commas of a brace list SHALL also be read as spaces. The call SHALL be an ask or a deny when such words can spell a locked program with its verb, with at least one of the two in plain letters, or when a word with plain letters could be a locked program that a lock names alone. A pair whose words hold no plain letters does not hold the call.

**Decisions**: D1327

#### Scenario: An expansion or a glob does not hide a locked command
- **GIVEN** every lock set to Never
- **WHEN** a call is `g$()h pr merge 12`, `gh${IFS}pr${IFS}merge${IFS}12`, `/p/g? pr merge 12`, `{gh,pr,merge} 12` or `gh pr ${V} 12`, each behind 60,000 unclosed parentheses, inside ten nested `$(( … ))`, in a case statement in a substitution or behind nine `env` words
- **THEN** the answer is an ask on Claude and OMP and a deny on Codex

#### Scenario: Words with no plain letters do not make a pair
- **GIVEN** every lock set to Never
- **WHEN** a call is `ls $A $B` or `npm test` inside ten nested `$(( … ))`
- **THEN** the answer is an allow

### Requirement: A call that cannot be read is held when it names a protected path
A call that cannot be parsed or that passes the wrapper depth limit SHALL be an ask or a deny when its raw text names a protected path or a folder that holds one: as written, from the account folder when the path is relative or starts with a variable or a substitution, and as a bare `~`, `$HOME` or `${HOME}`.

**Decisions**: D1328

#### Scenario: A write to a protected file is not hidden by nesting
- **GIVEN** every lock set to Never
- **WHEN** a call is `tee ~/.claude/settings.json`, `rm ~/.claude/settings.json`, `tee "$ROOT/.claude/settings.json"` or `cd ~ && cd .claude && tee settings.json`, each inside ten nested `$(( … ))` or behind 60,000 unclosed parentheses
- **THEN** the answer is an ask on Claude and OMP and a deny on Codex

### Requirement: A file that an editor changes in place is a file that the call wrote
The unwrapper SHALL record every file that `sed -i`, `perl -pi`, `ruby -pi` or `awk -i inplace` changes in place (the short, clustered and long spellings of the option included) as written text that cannot be read. A call that then sources, runs with a shell or starts by path such a file SHALL be held under `unresolved-carrier`. An in-place edit of a file that the call does not run is judged as before.

**Decisions**: D1269

#### Scenario: A file that is written, edited in place and then sourced or run is held
- **GIVEN** every lock set to Never
- **WHEN** a call is `printf 'echo hi\n' > f.sh; sed -i 's/echo hi/gh pr merge 12/' f.sh; . ./f.sh`, with `perl -pi -e`, `ruby -pi -e`, `gawk -i inplace`, `source ./f.sh` or `bash f.sh` in place of the parts that differ
- **THEN** the answer is an ask on Claude and a deny on Codex and OMP

#### Scenario: An in-place edit of another file, or a read with sed, is allowed
- **GIVEN** every lock set to Never
- **WHEN** a call is `printf 'echo hi\n' > f.sh; sed -i 's/a/b/' notes.txt; . ./f.sh` or `printf 'echo hi\n' > f.sh; sed -n p f.sh; . ./f.sh`
- **THEN** the answer is an allow
