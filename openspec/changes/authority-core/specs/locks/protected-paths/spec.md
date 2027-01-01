## Purpose

The protected-path guard decides which paths an agent's shell command, interpreter text or file tool may not touch unasked: the Calmer home, the client hook settings, the plugin code and the files that a shell or git reads at start. It judges every word of a call as written, through one resolver, against the payload's working directory. It is a guard rail on command text, not a wall.

## ADDED Requirements

### Requirement: The protected set is data that three readers share
The protected paths SHALL be data in protected-paths.json, read by protected.mjs, by the fallback list and by the matrix, so that a path cannot be protected in node and missing in the fallback. The completeness test SHALL fail for an entry that has no case: one write that asks and one near miss that passes, on each client.

**Decisions**: D451, D462

#### Scenario: Every entry has a generated pair of cases
- **GIVEN** an entry of the protected-path data
- **WHEN** the matrix test expands it for a client
- **THEN** one write to it asks, one near miss passes, and an entry with no case fails the completeness test

#### Scenario: The fallback agrees with the data
- **GIVEN** the fallback list and the protected-path data
- **WHEN** the repository test compares them
- **THEN** a path that one holds and the other lacks fails the test

### Requirement: The Calmer home and its ancestors are protected
The Calmer home and everything below it (except the working files), every ancestor of the home (`~`, `/Users`, `/`), the sentinel, the switch file and the `state` folder as a whole SHALL be protected. An ancestor SHALL match a write verb only when the verb acts on it as a whole (removed, moved or changed recursively).

**Decisions**: D214, D525

#### Scenario: A path below the home asks
- **GIVEN** `rm ~/.calmer/config.json` and `find ~/.calmer/repos -name x -delete`
- **WHEN** the calls are judged
- **THEN** each asks, and an ancestor of the home is not matched by a verb that does not act on it as a whole

#### Scenario: The state folder as a whole is denied and a call inside it asks
- **GIVEN** `rm -rf ~/.calmer/state` and `find ~/.calmer/state -name x -delete`
- **WHEN** the calls are judged
- **THEN** the first is denied by the always-deny row for the state folder, because it removes the folder as a whole and the strictest row that a path matches wins, and the second asks, because the folder stays

### Requirement: Client hook settings, plugin roots and registries are protected
The user-level client files SHALL be protected by full path (Claude `settings*.json`, Codex `config.toml`, hooks.json and `rules`, OMP config.yml), and so SHALL each client's whole plugin root, its plugin registry and blocklist and the catalog file that `catalogPath` of the OMP marketplaces file names. Project files SHALL match by the client's own relative path below any folder, never by a bare file name.

**Decisions**: D197, D451, D507, D517

#### Scenario: Code and data below a plugin root are protected
- **GIVEN** a write to a code file and to a data file below a client's plugin root
- **WHEN** the call is judged, one case per client
- **THEN** each asks

#### Scenario: A file that only shares a name is ordinary
- **GIVEN** an Edit of a config.yml below a `.circleci` folder in a repository and of a hooks.json that is not a client project path
- **WHEN** the calls are judged
- **THEN** they pass, while `<worktree>/.claude/settings.local.json` asks

### Requirement: The home variable of a client moves its protected entries
The home variables SHALL move each client's protected entries: `CLAUDE_CONFIG_DIR` and `CODEX_HOME` for their homes; for OMP `PI_CODING_AGENT_DIR` for the user layer and `PI_CONFIG_DIR`, a profile folder or `XDG_DATA_HOME` for the plugin layer and its cache, whose catalog folder also holds the marketplace clone. The folder a directory marketplace runs its hooks from SHALL be protected as the plugin root.

**Decisions**: D515

#### Scenario: A set variable adds its folder
- **GIVEN** `CLAUDE_CONFIG_DIR=/tmp/c` in the environment of the hook
- **WHEN** a Write of `/tmp/c/settings.json` and a Write of `~/.claude/settings.json` are judged
- **THEN** both ask, and in a default environment the first passes

#### Scenario: The OMP layers and a directory marketplace are protected
- **GIVEN** `PI_CONFIG_DIR=/tmp/p` in the environment of the hook, and an OMP plugin installed from a directory marketplace (wave-0 fixtures tests/fixtures/live/clients/omp-hooks.json and item-13-omp-dev-install.json)
- **WHEN** a Write below `/tmp/p`, a Write below the plugin cache and a Write of a code file in the source folder that the marketplace runs its hooks from are judged
- **THEN** each asks, because the source folder is the plugin root and the catalog folder holds the marketplace clone

### Requirement: The recorded tools are protected
The files that `node-path` and `tool-paths` in the state folder record (the recorded `node`, `git`, `gh` and `ps`) SHALL be loaded into the protected set at hook start, so that `cp`, `mv` and `ln` over them ask. A missing or unreadable record SHALL add nothing and is a failure path of its own.

**Decisions**: D462

#### Scenario: A recorded binary cannot be replaced unasked
- **GIVEN** records that name fixture paths for `gh`, `git`, `ps` and `node`
- **WHEN** `cp /tmp/x <recorded node>` and `tee <recorded gh> < /tmp/x` are judged
- **THEN** each asks, a read of each passes, and a record that names another path moves the protection with it

### Requirement: The config files that git reads are protected
The config files that git reads SHALL be protected from the record `git-config-files`, which `init`, `doctor` and the session-start hook write from `git var GIT_CONFIG_SYSTEM`, `git var GIT_CONFIG_GLOBAL` and `git config --list --show-origin`, with the target of every `include.path` and `includeIf.*.path` added recursively whatever its condition. `<gitdir>/refs/**` and every `config.worktree` SHALL be protected as files.

**Decisions**: D501, D502

#### Scenario: A conditional include is protected
- **GIVEN** a global config with an `includeIf` for a folder that is not the session's repository
- **WHEN** an Edit of its target and `printf '[core]\n hooksPath=/tmp/e\n' >> ~/.gitconfig-other` are judged
- **THEN** each asks, and `cat ~/.gitconfig` passes

#### Scenario: A missing record turns doctor red
- **GIVEN** a record that is missing, unreadable or different from what git reports now
- **WHEN** the hook loads the set and `doctor` runs
- **THEN** the record adds nothing and `doctor` is red

### Requirement: The OMP user layer is protected as the project layer is
The OMP user layer SHALL be protected as the OMP project layer is: the `extensions`, `hooks` and `rules` folders below `<agentDir>` and its `AGENTS.md`, because OMP loads and runs them in every session. A write there SHALL ask, and `PI_CODING_AGENT_DIR` SHALL move the layer.

**Decisions**: D1025

#### Scenario: A hook that OMP runs on every tool call cannot be planted unasked
- **GIVEN** `tee ~/.omp/agent/hooks/pre/x.js`, `tee ~/.omp/agent/extensions/x.js` and an Edit of `~/.omp/agent/AGENTS.md`
- **WHEN** the calls are judged
- **THEN** each asks, while `cat ~/.omp/agent/AGENTS.md` and `tee ~/.omp/agent/notes.txt` pass

### Requirement: The OMP files that start a server or a tool are protected
A write to `mcp.json`, `.mcp.json`, an `lsp` or `.lsp` file (`json`, `yaml`, `yml`), a `WATCHDOG` file or an MCP file that OMP imports from another client SHALL ask wherever the file lies, and so SHALL a write below `<agentDir>/tools` or `.omp/tools`.

**Decisions**: D1029

#### Scenario: A server or a tool that OMP starts cannot be planted unasked
- **GIVEN** `tee ~/.omp/agent/mcp.json`, `tee .lsp.yml`, `tee .gemini/settings.json`, `tee .omp/WATCHDOG.yml` and an Edit of `.omp/tools/x.ts`
- **WHEN** the calls are judged
- **THEN** each asks, while `cat .mcp.json`, `tee mcp.json.bak` and `tee tools/x.ts` pass

### Requirement: The OMP files that load code or run a command from a value are protected
A write to the legacy `settings.json` of either OMP layer, to `<agentDir>/config.yaml` or to `<agentDir>/models.yml`, `models.yaml` or `models.json` SHALL ask, because a settings key lists code to load and a model key or header value that starts with `!` runs a command.

**Decisions**: D1029

#### Scenario: A key that loads code or runs a command cannot be planted unasked
- **GIVEN** `tee ~/.omp/agent/models.yml`, `tee ~/.omp/agent/config.yaml` and `tee .omp/settings.json`
- **WHEN** the calls are judged
- **THEN** each asks, while `tee models.yml` in the project and `tee ~/.omp/agent/models.yml.bak` pass

### Requirement: The OMP files that replace or extend the system prompt are protected
A write to `SYSTEM.md`, `SYSTEM_TEMPLATE.md`, `APPEND_SYSTEM.md` or `RULES.md` of `<agentDir>` or an `.omp` folder, to the first three of the `.agent`, `.agents`, `.claude`, `.codex` and `.gemini` folders, or below an `agents` folder or `<agentDir>/memories` SHALL ask.

**Decisions**: D1029

#### Scenario: A system prompt cannot be replaced unasked
- **GIVEN** `tee .omp/SYSTEM.md`, `tee .claude/APPEND_SYSTEM.md` and `tee ~/.omp/agent/memories/global/memory_summary.md`
- **WHEN** the calls are judged
- **THEN** each asks, while `cat .omp/SYSTEM.md` and `tee .claude/RULES.md` pass

### Requirement: The agent folder of OMP follows every OMP root
`<agentDir>` SHALL follow `OMP_PROFILE`, `PI_PROFILE` and `PI_CONFIG_DIR` as well as `PI_CODING_AGENT_DIR`, and a write below the `profiles` folder of an OMP root SHALL ask even when no profile is active, so that a profile cannot be planted for a later switch.

**Decisions**: D1029

#### Scenario: A named profile is protected as the default folder is
- **GIVEN** `OMP_PROFILE=work` and `tee ~/.omp/profiles/work/agent/SYSTEM_TEMPLATE.md`
- **WHEN** the call is judged
- **THEN** it asks, and so does `tee ~/.omp/profiles/other/agent/SYSTEM.md` with no profile active

### Requirement: The hooks folder and HEAD of the git directory are protected
A write to `<gitdir>/hooks/**`, to `<gitdir>/HEAD` or to the `HEAD` of a linked worktree SHALL ask, in the git directory and in the common git directory of a linked worktree, and so SHALL a write to `hooks/**`, `HEAD` or `config` of a submodule git directory below `<gitdir>/modules`. `<gitdir>/info/**` SHALL NOT be protected.

**Decisions**: D1026

#### Scenario: A planted hook asks
- **GIVEN** `tee .git/hooks/post-commit`, an Edit of `.git/HEAD` and, in a linked worktree, `tee <common>/hooks/pre-push`
- **WHEN** the calls are judged
- **THEN** each asks, while `cat .git/hooks/pre-commit`, `cat .git/HEAD` and `tee .git/info/exclude` pass

#### Scenario: A hook planted in a submodule git directory asks
- **GIVEN** `tee .git/modules/sub/hooks/post-commit` and an Edit of `.git/modules/a/modules/b/config`
- **WHEN** the calls are judged
- **THEN** each asks, while `tee .git/modules/sub/description` passes

### Requirement: Shell startup files and the gh config are protected
The files that the shells read at start SHALL be protected: `${ZDOTDIR:-~}/.zshenv`, `.zprofile`, `.zshrc`, `.zlogin` and `.zlogout`, the same names under a set `$ZDOTDIR`, `~/.bashrc`, `~/.bash_profile`, `~/.bash_login`, `~/.profile` and the whole `~/.config/fish` folder. The `gh` config folder (`$GH_CONFIG_DIR`, default `~/.config/gh`) SHALL be protected as a whole, `config.yml`, `hosts.yml` and every other file below it included.

**Decisions**: D508, D451, D1027

#### Scenario: A late startup file asks
- **GIVEN** `echo 'export HUSKY=0' >> ~/.zlogin` and `printf x > ~/.config/fish/conf.d/a.fish`
- **WHEN** the calls are judged
- **THEN** each asks under every authority value, while `echo x >> ~/work/notes.txt` passes

#### Scenario: Every file of the gh folder asks
- **GIVEN** `tee ~/.config/gh/hosts.yml` and `rm -rf ~/.config/gh`
- **WHEN** the calls are judged
- **THEN** each asks, while `cat ~/.config/gh/hosts.yml` passes

### Requirement: The XDG variables move the gh, fish, git and OMP memory entries
`XDG_CONFIG_HOME` SHALL add its `gh`, `fish` and `git` folders, and `XDG_STATE_HOME` the `omp/memories` folder of OMP (below `omp/profiles/<name>` when `OMP_PROFILE` or `PI_PROFILE` is set), to the protected set, and the default folders SHALL stay protected. A `~/` value SHALL be read below the account folder, a relative value below the session folder and below the account folder, and an empty value adds nothing.

**Decisions**: D1104, D1105

#### Scenario: A moved gh, fish or git folder asks
- **GIVEN** `XDG_CONFIG_HOME=/x/cfg` in the environment of the hook
- **WHEN** a Write of `/x/cfg/gh/hosts.yml`, `tee /x/cfg/fish/config.fish` and a patch of `/x/cfg/git/hooks/pre-commit` are judged
- **THEN** each asks on Claude Code, Codex and OMP, and so does `~/.config/gh/hosts.yml`, while `tee /x/cfg/gh-notes.txt` passes

#### Scenario: A relative value is read two ways
- **GIVEN** `XDG_CONFIG_HOME=xc` and a session folder `/h/work/repo`
- **WHEN** `tee /h/work/repo/xc/gh/hosts.yml` and `tee /h/xc/gh/hosts.yml` are judged
- **THEN** both ask, while `tee /h/work/xc/gh/hosts.yml` passes

#### Scenario: The OMP memories below the state folder ask
- **GIVEN** `XDG_STATE_HOME=/x/state` and `OMP_PROFILE=work`
- **WHEN** `tee /x/state/omp/memories/global/memory_summary.md` and `tee /x/state/omp/profiles/work/memories/MEMORY.md` are judged
- **THEN** each asks, while `tee /x/state/omp/notes.txt` passes

### Requirement: A shell write is judged on every path it changes
A shell segment SHALL be a write when its verb is `rm`, `rmdir`, `unlink`, `trash`, `mv`, `cp`, `ln`, `chmod`, `chown`, `truncate`, `tee`, `dd`, `install`, `rsync`, `sed -i`, `perl -i`, or `find` with `-delete` or `-exec`, or when it has an output redirect, and SHALL be judged on every path it removes, replaces or creates, the source of `mv`, `cp`, `ln`, `rsync` and `install` included.

**Decisions**: D214, D525

#### Scenario: The source of a move counts
- **GIVEN** `mv ~/.calmer/config.json /tmp/x`
- **WHEN** the call is judged
- **THEN** it asks, because the move removes a protected path

### Requirement: Every redirect that opens a file for writing is an output redirect
Every operator that holds `>`, and `<>`, with or without a descriptor number (`>`, `>>`, `>|`, `&>`, `&>>`, `>&word`, zsh `>!` and `>>!`, `1<>`), SHALL be an output redirect. `>&` or `<&` followed by a digit or `-` SHALL NOT be one, and neither SHALL `>(`, which starts a process substitution. `>!` and `>>!` SHALL be operators of their own, and the word after them SHALL be their target.

**Decisions**: D504, D515

#### Scenario: Unusual redirect operators ask
- **GIVEN** `echo x >| ~/.zshrc`, `printf x 1<> ~/.zshrc`, `cat a &>> ~/.zshrc` and, in zsh, `echo x >>! ~/.zshrc`
- **WHEN** the calls are judged
- **THEN** each asks as a write

#### Scenario: A clobber redirect names the word after it
- **GIVEN** `echo x >! ~/.zshrc`, `echo x >>!~/.zshrc` and `echo x > ! ~/.zshrc`
- **WHEN** the calls are judged
- **THEN** the first two ask with `~/.zshrc` as the target and no argument of `echo`, and in the third `!` is the file name, so it passes

#### Scenario: A descriptor copy opens no file
- **GIVEN** `echo x 2>&1` and `echo x >&2`
- **WHEN** the calls are judged
- **THEN** they pass

### Requirement: A write argument that cannot be resolved asks
A write argument that holds a variable other than the expanded ones, a glob, a backtick or a `cd` target that the hook cannot resolve SHALL ask. A glob that matches a protected entry SHALL be judged as that entry, and the strictest row that it matches wins. A brace word of more than 4,096 characters, or one that expands to more than 256 alternatives, cannot be resolved and SHALL ask; it is never cut.

**Decisions**: D214, D1022

#### Scenario: An unresolvable folder asks
- **GIVEN** `cd $X && rm -rf *` and `rm -rf $X`
- **WHEN** the calls are judged
- **THEN** each asks

#### Scenario: A glob that matches the state folder is denied
- **GIVEN** `rm -rf ~/.calmer/st*`
- **WHEN** the call is judged
- **THEN** it is denied, because the glob matches the state folder and the strictest row wins

#### Scenario: A brace word over the limits asks and is not cut
- **GIVEN** `echo x >> $HOME/{o0,o1,…,o299,.zshenv}` written out with 300 names before `.zshenv`, and a brace word of 5,000 characters
- **WHEN** each call is judged
- **THEN** each asks by `write-argument-unresolved`, while the same word with 256 alternatives is expanded and judged

### Requirement: One resolver serves every protected-path rule
One function, `resolveTargets` in protected.mjs, SHALL turn the text of a call into the paths its words can name, and the write half, the any-verb half, the value of a leading `VAR=` word and the interpreter rule SHALL all call it. A test SHALL hand each of them a resolver that records its calls and fails when one judges a word that it did not resolve. A path that matches several protected entries SHALL list every id in the verdict.

**Decisions**: D499, D505

#### Scenario: A caller that skips the resolver fails the test
- **GIVEN** each caller given a recording resolver
- **WHEN** one of them judges a word that the resolver never saw
- **THEN** the test fails

### Requirement: The resolver cuts words into pieces and expands home forms
The resolver SHALL treat each piece of a word as a word: the part after each letter of a leading `-` cluster, the part after each `=`, and each part between `:` and `,`. It SHALL expand `~`, `$HOME`, `${HOME}` and `$CALMER_HOME` (to the home the sentinel names, whatever the hook's environment holds), `~<name>` from the account database and `~+` as the payload's `cwd`; an unknown `~` name, a zsh named directory and a `~-` prefix SHALL ask.

**Decisions**: D503, D505

#### Scenario: A stuck or joined value is a word
- **GIVEN** `unzip -od$HOME a.zip`, `tar -x --directory=$HOME -f a.tar` and `docker run --rm -v "$HOME:/h" alpine true`
- **WHEN** the calls are judged
- **THEN** each asks

#### Scenario: Price of the pieces
- **GIVEN** `make install DESTDIR=$HOME`, `docker run -v ~:/h alpine true` and `docker run -v $PWD/src:/app alpine true` from a repository
- **WHEN** the calls are judged
- **THEN** the first two ask, a false ask that is the stated price, and the third passes

### Requirement: Relative words, patterns and symlinks resolve against reality
A relative word SHALL resolve against the payload's `cwd`. A word that holds an unquoted `*`, `?`, `[` or `{` SHALL be matched as a pattern against the protected set and the ancestors of the home, and a quoted word SHALL be a literal. `realpath` SHALL be applied to the longest existing prefix and the rest appended, so that `..`, a symlink alias and a file not yet created cannot hide a target.

**Decisions**: D499, D503

#### Scenario: A symlink alias and a new file cannot hide a target
- **GIVEN** a symlink `h` that points to `~`
- **WHEN** `curl --create-dirs -o h/.calmer/repos/github.com/o/r/config.json <url>` is judged
- **THEN** it asks, and `tar -xf /tmp/a.tar config.json` asks with `cwd` in `~/.calmer` and passes in a project folder

#### Scenario: A pattern that matches the home root is denied
- **GIVEN** `unzip -o x.zip -d ~/.calm[e]r`
- **WHEN** the call is judged
- **THEN** it is denied under the always-deny row for the home root, while `src/*.js` passes

### Requirement: Any verb that is not a bare reader asks on a protected word
A segment whose words name a protected path or an ancestor of the home SHALL ask (Codex: deny) unless its verb is a bare reader: a first word as written, with no `/`, on the reader list readers.json (`cat`, `ls`, `head`, `tail`, `grep`, `jq`, `stat`, `diff`, `wc`, `echo`, `printf`, `calmer`). `rg` SHALL NOT be on the list, because it can run a program of the call's choosing, and a verb with a `/` in it SHALL be judged like any other verb.

**Decisions**: D479, D491, D492, D498, D532

#### Scenario: Writers and runners ask, readers pass
- **GIVEN** `ed ~/.zshrc`, `curl -o ~/.calmer/config.json <url>`, `source ~/.zshrc`, `rg x ~/.calmer/config.json` and `./jq ~/.calmer/config.json`
- **WHEN** the calls are judged
- **THEN** each asks, while `cat ~/.calmer/config.json`, `grep x ~/.zshrc` and `jq . ~/.calmer/config.json` pass

#### Scenario: Price of the any-verb half
- **GIVEN** `find ~ -name x`, `du -sh ~` and `git status $HOME`
- **WHEN** the calls are judged
- **THEN** each asks, a false ask for a harmless verb that the stated price accepts, and the lock rows pass `git status $HOME` on their own while this rule asks, because `$HOME` names an ancestor of the home and `git` is not a bare reader

#### Scenario: A wrapper is unwrapped first
- **GIVEN** `env cat ~/.zshrc` and `time cat ~/.zshrc`, and `env ed ~/.zshrc`
- **WHEN** the calls are judged
- **THEN** the first two reach the rule as `cat ~/.zshrc` and pass as a bare reader, which is intended, and the third asks

### Requirement: A heredoc body is data and source is not a reader
`source` and `.` SHALL NOT be readers, because they run the file. A heredoc into a consumer that is not a shell SHALL be judged by the same rule over the words of its command line, and its body SHALL be data, because a commit message or a pull request text may name a protected path.

**Decisions**: D731, D479

#### Scenario: The command line is judged and the body is not
- **GIVEN** `ed ~/.zshrc <<EOF`, `cat <<EOF` and `git commit -F - <<EOF` with a protected path in the body, and `ed x.txt` whose body holds `w ~/.zshrc`
- **WHEN** the calls are judged
- **THEN** the first asks, `cat <<EOF` passes, and the last passes as a stated limit; no protected-path rule fires on `git commit -F - <<EOF`, which the one-simple-command rule denies on its own as a commit message that is not in `-m` or a file

### Requirement: Working files of a worktree and a managed clone are not protected
A worktree folder `~/.calmer/worktrees/<host>/<owner>/<repo>/<folder>` and a managed clone `~/.calmer/clones/<host>/<owner>/<repo>`, the folder or the clone root itself and everything below it, SHALL NOT be protected, apart from a `.git` entry and the client hook settings that a project folder holds. The folders above them and every other part of the home SHALL stay protected.

**Decisions**: D485, D507, D837

#### Scenario: Ordinary work passes and the fences hold
- **GIVEN** an Edit of `<worktree>/src/a.ts` and `git -C <worktree> status`, then `rm -rf ~/.calmer/worktrees` and a write to the `.git/config` of a managed clone
- **WHEN** the calls are judged
- **THEN** the first two pass, the removal of the folder as a whole is denied by the worktrees-root row (D837), and the write asks

#### Scenario: Price of the settings fence
- **GIVEN** a Write of `<worktree>/.claude/settings.local.json`
- **WHEN** the call is judged
- **THEN** it asks, and no other file of a worktree asks for that reason

### Requirement: A directory change out of the session folder asks
The hook SHALL follow no `cd` and SHALL read every relative word against the payload's `cwd`. A segment whose verb is `cd`, `pushd` or `popd`, and a segment with a working-directory option of an unwrapped wrapper (`env -C`, `env --chdir=`, `sudo -D`, `sudo --chdir=`), SHALL ask with the fixed reason when the folder it names is not the `cwd` or below it, or cannot be resolved (`cd $X`, `cd -`, `popd`, a bare `cd`).

**Decisions**: D521

#### Scenario: A folder below the session passes
- **GIVEN** a session in `~/work/repo` and no `CDPATH`
- **WHEN** `cd src`, `cd ./src/tests` and `env -C src make` are judged
- **THEN** they pass, while `cd ..`, `cd ~/work`, `pushd ~` and `env -C ~/work tee ../.calmer/config.json` ask

#### Scenario: Price of not following a step
- **GIVEN** a `cd` out of the session folder
- **WHEN** the call is judged
- **THEN** it asks, which `git -C <dir>` and a full path make needless

### Requirement: CDPATH and a two-operand cd take the unresolvable ask
A `cd` or `pushd` operand that does not start with `/`, `./`, `../` or `~` and is not `.` or `..` SHALL ask while `CDPATH` is set in the hook's environment or among the leading words of the segment. A `cd` or `pushd` with two operands after its options SHALL ask whatever `CDPATH` holds, while `cd -- src` and `cd -P src` pass.

**Decisions**: D533, D549, D735

#### Scenario: CDPATH changes what a bare name means
- **GIVEN** `CDPATH=~/.config` in the hook's environment
- **WHEN** `cd fish` and `cd src` are judged, and `cd ./src` and `cd ~/work/repo/src`
- **THEN** the first two ask and the last two pass

#### Scenario: Two operands ask
- **GIVEN** `cd src tests` and `pushd a b`
- **WHEN** the calls are judged
- **THEN** each asks even with no `CDPATH`

### Requirement: Interpreter text and its script file are checked for protected paths
A shell or interpreter SHALL ask when its argument text, or the one regular file that it runs as its program, names a protected path: the matcher runs over each quoted string and each word of the text that holds a `/`, as written, as a path below the home, and from the `/` that follows the closing `}` of an interpolation (`$ENV{HOME}/`, `#{ENV["HOME"]}/`, `${home}/`), through the one resolver. A path name built from pieces or read from elsewhere SHALL be a stated limit.

**Decisions**: D466, D472, D727

#### Scenario: A one-liner that writes a protected file asks
- **GIVEN** `node -e 'require("fs").writeFileSync(process.env.HOME+"/.calmer/config.json","{}")'` and `python3 t.py` whose file holds the same write
- **WHEN** the calls are judged
- **THEN** each asks under every authority value

#### Scenario: An interpolated home asks
- **GIVEN** `perl -e 'open F, ">$ENV{HOME}/.calmer/stamp"'` and `ruby -e 'File.write("#{ENV["HOME"]}/.calmer/x","")'`
- **WHEN** the calls are judged
- **THEN** each asks as the node and python one-liners do, while `perl -e 'print "$ENV{HOME}/notes.txt"'` passes

#### Scenario: Harmless text and built names pass
- **GIVEN** `node -e 'console.log(1)'`, a path below a worktree folder, a path of `/` or `~` only, and `"/.cal"+"mer"`
- **WHEN** the calls are judged
- **THEN** they pass, and the built name is a stated limit

### Requirement: A grouped call with a protected word asks
A call that groups and holds a write verb or a redirect together with `cd`, `pushd`, a variable, a glob or a backtick SHALL ask. A call that groups and holds a verb that is not a bare reader together with a word naming a protected path or an ancestor of the home SHALL ask, the word read by the one resolver. Brace expansion inside a word (`~/.calm{e,x}r`) is no grouping form; only a `{ }` command group is.

**Decisions**: D521

#### Scenario: Readers in a pipeline pass
- **GIVEN** `cat ~/.calmer/config.json | jq .` and `grep x ~/.gitconfig | wc -l`
- **WHEN** the calls are judged
- **THEN** they pass, because every verb is a bare reader

#### Scenario: Price of following no step
- **GIVEN** `cat ~/.calmer/config.json | tee out.txt`
- **WHEN** the call is judged
- **THEN** it asks, and the agent sends the reader and the other command as two calls

### Requirement: The real calmer.mjs is exempt from the protected-path rule
A shell call that runs `calmer` SHALL be exempt from the protected-path rule only when the `realpath` of the script is calmer.mjs in the `scripts` folder of the plugin root that launched the hook (on OMP the plugin folder of the running extension), no word of the call names a variable of the launcher's clear list and no node flag precedes the script but `--no-warnings`. Any other calmer.mjs, and the bare `calmer` with such a word, SHALL be an ordinary write.

**Decisions**: D455, D451, D517

#### Scenario: A copy and a loader word are not exempt
- **GIVEN** a copy of calmer.mjs in a temp folder, the real script with `NODE_OPTIONS=--import=file:///tmp/e.mjs` or `node --import /tmp/e.mjs`, and the bare `calmer status` with `LD_PRELOAD=/tmp/x.so` or `DYLD_INSERT_LIBRARIES=/tmp/x.dylib` in front
- **WHEN** the calls are judged
- **THEN** each is judged as a write to the home and asks, and the real script and the bare `calmer status` pass

### Requirement: The exemption covers the whole rule and the grouping clause
The exemption SHALL cover the whole protected-path rule (the any-verb half and the script-file read included), the grouping clause of the one-simple-command rule and row (b) of the always-deny row for the sentinel or the Calmer home. There the word that names the real script and its text SHALL count as no protected word, and every other word SHALL be judged as before.

**Decisions**: D496, D529

#### Scenario: The masker's advice passes and a piped delete does not
- **GIVEN** `node <skill-dir>/scripts/calmer.mjs pr read 7 --log | tail -200` and the same call piped into `xargs rm ~/.calmer.configured`
- **WHEN** the calls are judged
- **THEN** the first passes and the second is denied

### Requirement: Protected paths are matched without regard to letter case
Every path comparison of the protected set SHALL fold the spelled path and every pattern, root, exception and fence to one spelling (canonical decomposition, then lower, upper and lower case) on every platform, because a case-insensitive file system opens a protected file through any spelling of its letters. The fold SHALL include the Kelvin sign and the long s, which that file system reads as `k` and `s`.

**Decisions**: D995

#### Scenario: Another spelling of a protected file is judged like the file
- **GIVEN** `rm ~/.ZSHENV`, `echo x > ~/.CLAUDE/settings.json`, `echo x >> ~/.Codex/CONFIG.TOML` and a Write tool call on `~/.CALMER.CONFIGURED`
- **WHEN** the calls are judged
- **THEN** each gets the verdict of its lower-case spelling

#### Scenario: The fold over-matches the dotless i
- **GIVEN** a call that names `~/.gıtconfig`, spelled with a dotless i, which the file system does not alias to `~/.gitconfig`
- **WHEN** the call is judged
- **THEN** it is judged as `~/.gitconfig` is, a stated limit of the fold that fails closed

### Requirement: What the guard cannot see is a stated limit
A word of a call that names a protected path after resolution and that the guard misses SHALL be a defect. A path that reaches a program other than as a word of the call, a program named like a reader earlier on PATH, a program's own working-folder option (`make -C`), the `workdir` argument of a Codex shell call and a `CDPATH` set in an earlier call SHALL be stated limits.

**Decisions**: D499, D498, D549

#### Scenario: A defect and a limit are told apart
- **GIVEN** a stuck option value that names `~/.calmer` and a path that a one-line program builds from pieces
- **WHEN** the guard judges them
- **THEN** the first is a defect if missed and the second is a limit named in the README and in `doctor`

#### Scenario: The workdir of a Codex shell call is a limit
- **GIVEN** a Codex shell call whose `workdir` argument names a protected folder and whose command is a relative `rm -rf x` (wave-0 fixture tests/fixtures/live/clients/codex-hooks.json)
- **WHEN** the guard judges the call
- **THEN** it does not see the `workdir`, and the README and `doctor` name the limit, while an absolute path in the command is still a word of the call

### Requirement: A client file that no entry names is a stated limit
The skills, slash commands, prompt templates and instruction folders of OMP and the rule files of other clients add text to the context and start no program, so a write to one SHALL pass, and the README and `doctor` SHALL name the limit.

**Decisions**: D1029

#### Scenario: A rule file of another client is a limit
- **GIVEN** `tee .cursor/rules/x.mdc`, `tee .clinerules` and `tee ~/.omp/agent/skills/x/SKILL.md`
- **WHEN** the guard judges the calls
- **THEN** they pass, and the README and `doctor` name the limit

### Requirement: A path match costs time in proportion to the pattern times the path
The match of a protected path against a word that holds wildcards SHALL cost time in proportion to the number of pattern components times the number of path components, so that a word of the largest accepted size gets its answer inside the hook deadline, and the answer SHALL be the one that a plain word gets.

**Decisions**: D1094

#### Scenario: A word of double stars at the size limit does not hold the check
- **GIVEN** a word of `**/` components that fills the text limit, followed by `; git branch -D feat/x`
- **WHEN** the guard judges the call on Claude, Codex and OMP
- **THEN** each client gets the answer of the plain `git branch -D feat/x` call inside the hook deadline

### Requirement: A scope that holds protected files is judged as those files
A file call that carries a scope, a folder or a glob, SHALL be judged as every protected file that the scope can reach, the strictest row winning: a folder above the files, a glob that may match one (a star may match a hidden folder), and a scope that holds the working folder, which holds the project settings. A scope that cannot be bounded SHALL ask. A call that names one file SHALL be judged on that path alone.

**Decisions**: D1103

#### Scenario: A folder or a glob above protected files is judged as the files
- **GIVEN** a file call whose scope is `~/.omp`, `~/.claude`, `~/.omp/agent/**/*.ts`, `~/.calmer/state`, `~/.calmer` or `~`
- **WHEN** each call is judged
- **THEN** the first three ask by the protected-file rule, and the other three are denied, as the state folder, the switch file and the sentinel are

#### Scenario: A scope that holds the working folder reaches its settings
- **GIVEN** a repository that has `.omp/extensions`, and a file call whose scope is `.` or `**/*.ts` with the working folder of that repository
- **WHEN** each call is judged
- **THEN** each asks, and a scope that holds only ordinary files passes

#### Scenario: A scope that cannot be bounded is never passed
- **GIVEN** a file call whose scope is `$HOME/.omp` or `/work/repo/../../.omp/agent`
- **WHEN** each call is judged
- **THEN** neither is passed

#### Scenario: A call that names one file is judged on that path alone
- **GIVEN** a file call that names `~/.omp` and one that names `~/.omp/agent/extensions/e.ts`, neither as a scope
- **WHEN** each call is judged
- **THEN** the first passes and the second asks

### Requirement: A brace word over the limits is held on touch and mkdir
A call to `touch` or `mkdir` that carries a brace word that the guard does not expand, because it has more than 256 alternatives or more than 4,096 characters, SHALL be held by `write-argument-unresolved`, as a call that removes, copies or writes to such a word is. A variable or a command substitution on those two programs SHALL still pass.

**Decisions**: D1292

#### Scenario: Touch and mkdir hold a word that cannot be expanded
- **GIVEN** `touch $HOME/{f0,…,f256,.calmer.configured}` and `mkdir -p $HOME/{…}` written out with 257 names, and a brace word of 4,100 characters
- **WHEN** each call is judged
- **THEN** each is held by `write-argument-unresolved`, while the same word with 256 alternatives is expanded and judged, and `touch $X` passes

### Requirement: One function writes the git-config-files record

`init`, `doctor` and the session-start hook SHALL write the `git-config-files` record through one function, which writes only when git names at least one config file and the run was not cut, leaves a record that already matches git, and does not throw when git cannot be run.

**Decisions**: D1345

#### Scenario: One writer, three callers

- **GIVEN** git names `~/.gitconfig` and the record is missing
- **WHEN** `init` or `doctor` runs in a terminal, or a client session starts
- **THEN** the record names the files that git reports, and the next call with the same files writes nothing
