import assert from "node:assert/strict";
import { test } from "node:test";
import { limitLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs";
import { HUNG_NODE_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/hooks.mjs";
import { doctorWorld } from "./lib/world.mjs";

const detailsOf = (t, options) => limitLines(doctorWorld(t, options).ports)[0].details;
const holdsAll = (details, needles) => needles.filter((needle) => !details.some((detail) => detail.includes(needle)));

test("AC-4: a command that the text does not show is a limit line, with the pieces and the CDPATH that the README names", (t) => {
  const details = detailsOf(t);
  assert.match(details.join("\n"), /command that the text does not show/);
  assert.deepEqual(holdsAll(details, ["a script written in pieces over several calls", "(`CDPATH` too) made in an earlier call", "a path name that a one-line program or a script file builds from pieces"]), []);
});

test("AC-9: a branch history rewrite on a leased branch and the files of a publish verb are limit lines", (t) => {
  const details = detailsOf(t);
  assert.deepEqual(holdsAll(details, ["A git checkout -B, git switch -C, git rebase or git reflog expire with git gc --prune=now on a branch that a session leased is not matched, because the old tip stays in the reflog; a git reset --hard is matched only as a commit, so it follows the commit lock", "The files that a publish verb uploads (npm publish, docker push, twine upload, cargo publish, gem push, aws s3 cp and aws s3 sync) are not read for a secret"]), []);
});

test("AC-14: the workdir of a Codex shell call is a limit line on a machine with Codex and no line on one without", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t), ["Codex runs no hook for a hosted tool such as web search, for a direct call that an MCP App makes or for the input that write_stdin sends to a session that is already running, and the hook does not see the `workdir` of a shell call, so a relative path in that call is read against the session folder."]), []);
  assert.doesNotMatch(detailsOf(t, { names: ["claude", "omp"] }).join("\n"), /workdir/);
});

test("AC-15: a program that starts another program and is not on the wrapper list is a limit line", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t), ["A program that starts another program and is not on the wrapper list of Calmer (chroot, parallel, watch, strace, ssh, a container run, npx, make, script, arch, xcrun, chronic) is read as that program, so the command that it starts is not checked"]), []);
});

test("RV-1190: a call with too many files and a call with a shell text that is too large are limit lines with the numbers and the answer of the guard", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t), ["A call with more than 512 files is too large for Calmer to check and is not read: you are asked, and Codex refuses it. A call with more than 65,536 characters of shell text is too large for Calmer to check and is refused on every client"]), []);
});

test("RV-921: a brace word over the limits is a limit line with the numbers of the guard", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t), ["A brace word with more than 4,096 characters or more than 256 alternatives is not expanded, so a call that writes to one asks"]), []);
});

test("RV-926: the files that add text to the context and start no program are a limit line", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t), ["A write to a skill, slash command or prompt template, or to an instruction file of a client (such as CLAUDE.md, the AGENTS.md of a project or .cursor/rules), is not asked about, because such a file adds text to the context and starts no program; Calmer does ask about the OMP rules, agents, tools and memories folders, about AGENTS.md, SYSTEM.md and RULES.md in the OMP account folder, and about .omp/rules and .omp/AGENTS.md in a project"]), []);
});

test("RV-975: an interpreter outside the table is a limit line that names the table", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t), ["A program that runs the text that it is given and is not on the interpreter table of Calmer (core/authority/interpreters.mjs: node, python, ruby, perl, bun, deno, php, awk, sed, osascript, Rscript, lua, tclsh) is not read, so a command or a protected path inside that text is not seen"]), []);
});

test("RV-966 and D1106: a PowerShell cmdlet that Calmer does not read is a limit line that names the wrappers that it reads, as the README says", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t), ["A PowerShell cmdlet that starts a program or a script from text and that Calmer does not read (Invoke-WmiMethod, Invoke-CimMethod, Invoke-Item, `[scriptblock]::Create` and WScript.Shell, for example) is not read as a command, so a lock does not stop it; Calmer reads the commands inside pwsh and powershell with -c, -Command, -File or -EncodedCommand, inside cmd /c and /k, inside Invoke-Expression or iex, in Start-Process and in the script blocks of ForEach-Object, Invoke-Command, Start-Job and & { }, and text that it cannot read there (a variable, a value that PowerShell computes, a value that it cannot decode) that names a locked command is asked about or refused"]), []);
});

test("RV-950 and D457 S2: another plugin's hook that shows the model the unmasked result is a limit line on every client, as the README says", (t) => {
  const line = "Another plugin's hook for the same event can show the model the unmasked result of a tool.";
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), [line]), [], String(names));
});

test("RV-990 and D1076: a token that another byte than a terminal escape sequence splits is a limit line on every client, as the README says", (t) => {
  const line = "A token in a tool result is masked through the colour and cursor codes that start with ESC [ or with the byte U+009B, through ESC ( B, and through ESC 7, ESC 8, ESC =, ESC >, ESC M, ESC c, ESC ] and the string terminator (ESC and a backslash); a token with any other byte between its characters (a carriage return, a line feed, a backspace, a null byte, a bell, a zero-width character, a soft hyphen, the text of an OSC or DCS string, or an escape sequence of another kind) is not masked.";
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), [line]), [], String(names));
});

test("RV-995 and D1079: a gh call that no send row names is scanned for its words and files only, a limit line on every client, as the README says", (t) => {
  const line = "A gh call that no send row names and that is not on the read-only list of Calmer (assets/guard/send-forms.json) is scanned for the words and files that it names only: a body that gh reads from standard input or from a glob is asked about and not read, and `gh api` keeps its own rules.";
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), [line]), [], String(names));
});

test("RV-980 and D1069: a curl older than 8.6.0 reads a prefix that Calmer does not, a limit line on every client, as the README says", (t) => {
  const line = "A curl older than 8.6.0 accepts a unique prefix of an option name (--user-ag for --user-agent), and Calmer reads curl option names as spelled, so an abbreviated option that carries a credential or a body is not scanned on such a curl";
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), [line]), [], String(names));
});

test("R4-SE-3: a curl or wget call that is not read as a send is a limit line on every client, as the README says", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t), ["A curl or wget call with no data option, no Authorization, Proxy-Authorization or Cookie header and no config file is not read as a send, so a token in its URL, its userinfo, another header (X-Api-Key, for example), its referer, its user agent or a proxy URL is not scanned, because a send must be a call of its own and a plain download in a pipe would be refused."]), []);
});

test("RV-981 and D1070: the wget option table is pinned to wget 1.25.0, a limit line on every client, as the README says", (t) => {
  const line = "The wget options that Calmer reads are the 172 long options of wget 1.25.0, so an option that a later wget adds is read as typed until the table is made again";
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), [line]), [], String(names));
});

test("RV-1225 and D1095: a slow git read or check is stopped and answered as too slow, and a hung node is stopped by the launcher, a limit line on every client, as the README says", (t) => {
  const line = "A git read that waits for more than about 30 seconds, or a check that takes more than about 40 seconds in all, is stopped on Claude and Codex, and the call is answered as too slow: with a question on Claude in its default mode, and with a deny on Claude in acceptEdits or bypass mode and on Codex. A hung node (a Node.js process that stops answering) is stopped by the launcher of Claude and Codex after about 50 seconds, and the call is denied, even one that no lock covers. On OMP, a git read that waits for more than about 30 seconds is denied, and the answer says that the hook is broken; a check that waits for more than about 50 seconds is denied as too slow; OMP asks no question in either case, also when a person is there to ask.";
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), [line]), [], String(names));
});

test("RV-1236 and D1096: on OMP a timer stops a check that waits and none stops a check that is busy, a limit line on a machine with OMP and none on one without, as the README says", (t) => {
  const line = "On OMP, a check that waits is stopped within about 50 seconds and the call is denied, but no timer can stop a check that is busy in code that never gives control back. Fixed limits keep each check short: 65,536 characters of shell text, 512 files, and a path match that takes time in proportion to the pattern times the path. A busy case that these limits miss would hold OMP until the check ends. Report it as a defect.";
  assert.deepEqual(holdsAll(detailsOf(t, { names: ["omp"] }), [line]), []);
  assert.doesNotMatch(detailsOf(t, { names: ["claude", "codex"] }).join("\n"), /no timer can stop a check/);
});

test("RV-1007 and D1095: the line for a failed hook says that the hook fails before it answers, as the README says", () => {
  assert.equal(HUNG_NODE_LINE, "If the hook fails before it answers, file edits go through; only shell commands on Calmer's list are blocked.");
});
test("RV-1015 and D1101: a path in a field that Calmer does not read is not judged, a limit line on every client, as the README says", (t) => {
  const line = "A path that a tool call names in a field that Calmer does not read is not judged: Calmer reads file_path, notebook_path, path, file, rename and paths, the new name of an lsp rename_file, and the [path#tag] and MV lines of an OMP hashline edit, so a protected file that a tool names only in another field is not seen";
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), [line]), [], String(names));
});
test("RV-1023 to RV-1025 and D1108: the forms that the close finder takes as unresolved are limit lines on every client, as the README says", (t) => {
  const lines = [
    "Text inside `$(( ))`, `(( ))` or `$[ ]` is searched for substitutions whatever its quotes, and a form that bash and zsh end in different places (a quoted `)` or `]` in it, as in `$(( ')' ; cmd ; ': ' ))`) is unresolved: the call asks or is denied when it holds a word that one of your locks covers, also when your own shell would not run that word",
    "A `case` statement inside `$( )`, `<( )` or `>( )` is unresolved, because the `)` of a pattern cannot be told from the end of the substitution: the call asks or is denied when it holds a word that one of your locks covers, also when the branch that holds that word would not run",
    "A backslash and a newline between `$` and `(` or `[` are joined, and a form that holds such a continuation is unresolved, because the shells do not all read it the same way: the call asks or is denied when it holds a word that one of your locks covers, also when your own shell would not run that word",
  ];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});
test("RV-1138 and D1155 to D1157: a call that the scanner cannot read within its step budget, or that nests arithmetic expansions deeper than nine levels, is unresolved, a limit line on every client, as the README says", (t) => {
  const lines = [
    "A call that takes the scanner more than 8,000,000 steps to read, such as a long run of `(` that never close, or that nests deeper than the stack of the check allows, or a nest of arithmetic expansions (`$[ ]` and `$(( ))`) deeper than nine levels, is unresolved: the call asks or is denied when it holds a word that one of your locks covers, also when your own shell would not run that word",
  ];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});
test("RV-1157 and D1168: the text that a program prints when it runs is not read, also with zsh `=(prog)` and `print`, a limit line on every client, as the README says", (t) => {
  const lines = [
    "The text that a program prints when it runs is not read, because the call does not show it: `source <(prog)` and `. <(prog)`, and in zsh `source =(prog)` and `. =(prog)`, run it with no question, whatever `prog` prints, also when `prog` is the zsh builtin `print` or a `cat` of another substitution, except an `echo` or `printf` that carries a word of a lock in its own arguments, which is refused; `eval` and `bash -c` with a command substitution as their text (`$(prog)`) are asked about whatever `prog` prints on Claude and on OMP with a screen, and refused on Codex and on OMP without a screen; a zle widget is not read, because it runs only in an interactive editor and not in a call of your agent",
  ];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});
test("RV-1026 to RV-1028 and D1109 to D1111: the forms that a call builds out of sight and the prompt expansions are limit lines on every client, as the README says", (t) => {
  const lines = [
    "A value that a call builds out of sight is not read when arithmetic evaluates it by name (`$(( p ))`, `(( p ))`, `let p`): brackets that variables assemble, text that a command or a file supplies, and a variable that an earlier call set are not seen, so a command substitution in such a value runs unjudged",
    "A prompt variable that your shell start-up file, the environment or an earlier call sets (`PS0`, `PS1`, `PS4`, and `PROMPT` or `RPROMPT` in zsh) is not read when a later call makes the shell expand it, as `set -x` does for `PS4`, so a command substitution in its value runs unjudged",
    "`${x@P}`, `${(%%)x}` and `print -P` with a `$` or a backtick in its text are held, whatever the value is and whether or not the zsh option `prompt_subst` is set, because Calmer cannot read the value or the option: the call asks or is denied, also when nothing would run",
  ];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1080 and D1143: the text filter passes lookalike letters and some invisible letters and marks, and only a reply refuses the blank Braille cell, a limit line on every client as the README says", (t) => {
  const lines = ["The text filter does not catch lookalike letters of another script or these invisible letters and marks: U+034F, U+115F, U+1160, U+17B4, U+17B5, U+180B to U+180D, U+180F, U+3164, U+FE00 to U+FE0F, U+FFA0 and U+E0100 to U+E01EF. It passes a run of up to four of these marks and refuses the fifth, passes the letters U+115F, U+1160, U+3164 and U+FFA0 in a run, and passes one U+200C or U+200D between two letters. Only a reply refuses the blank Braille cell (U+2800 to U+28FF). A character that a newer Unicode version assigns is refused as unassigned on every Node until the table is generated again at a release."];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1170 and D1220: a private name is found as a token that no letter touches, a name with a letter glued to it is not found, a limit line on every client as the README says", (t) => {
  const lines = ["The private-strings check for a contribution finds a name from your machine (your user name, a git value, an owner, a repository, a login, a team, the tracker hint, a config key or a lease key) only as a token of six or more characters that no letter touches, so a private name of five or fewer characters is not found on its own, and a longer name with a letter glued to it, such as ACMECORPs or xACMECORP, is not found. The failing output of a contribution hides your user name and the name of your repository by the same rule, and a name of five or fewer characters only where no letter, digit or underscore touches it. A home path, a host, an owner and repository pair and an address are found at any length."];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1136 and D1166: a path outside the home with a space in its last name that nothing closes can keep the part of the name after the space, a limit line on every client as the README says", (t) => {
  const lines = ["The failing output of a contribution hides a path outside your home whole when it is in quotes, when a line number or a closing bracket follows it, or when its last name ends in a file extension at the end of a line or before a colon, a comma or a semicolon. A path outside your home with a space in its last name that none of these closes can keep the part of the name after the space, so read the preview before you send."];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1235 and D1217: a word with one slash or one backslash and no path mark in front is not hidden from the failing output, a limit line on every client as the README says", (t) => {
  const lines = ["The failing output of a contribution does not hide a word with one slash or one backslash and nothing in front of it that marks a path, such as clients/ACMECORP or ACMECORP\\a.js, because it cannot be told from words like and/or and application/json. A folder name in such a path can stay in the failing output, so read the preview before you send."];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1035 and D1121: the fence of a leased worktree and what it does not judge is a limit line on every client, as the README says", (t) => {
  const lines = ["Calmer asks before a leased worktree is moved, removed or has all its files changed (git worktree move or remove, rm -r, rmdir, mv, find with -delete, rsync with --delete or --remove-source-files, trash, shred, unlink, git rm of the whole worktree except with -n or --cached, a recursive cp onto its root, and chmod, chown, chgrp, setfacl or chflags with -R), and it reads the words of the call. It does not ask before a git worktree lock, a truncate or a redirection onto one file, or a call of these forms that works on a place below the root, such as rm -rf with a glob inside it. A path that a variable, a command substitution or a glob builds, a link that the same call makes, and a worktree that git registered under another path than the lease record names are not judged against the lease, and when the lease records cannot be read there is no leased worktree to protect. Only a lease in the state held is fenced; a worktree whose lease is creating or pruning is not."];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1239 and D1295: a client with another HOME or settings folder, what is asked about and what is not seen, is a limit line on every client, as the README says", (t) => {
  const lines = ["A client that your agent starts with another HOME or settings folder reads the settings that it finds there. Calmer asks when HOME, CLAUDE_CONFIG_DIR, CODEX_HOME or PI_CODING_AGENT_DIR stands in front of the client, when the client starts under `env -i` (also `env -`, `env --ignore-environment` and a cluster such as `-iv`), when Codex starts with `-c` or `--config` that names hooks or plugins (also attached, as in `-chooks=[]`), with `--disable` of hooks, codex_hooks or plugins, or with `-p`, and when OMP starts with `-e`, `--extension`, `--hook` or `--trusted-extension`, and it reads a script that `sh` or `bash` runs from a file. It does not see an `export` of CLAUDE_CONFIG_DIR, CODEX_HOME or PI_CODING_AGENT_DIR earlier in the call, a HOME that an assignment sets and `export HOME` passes on, a script that runs by its path or is sourced or piped to a shell, or a program that sets the variable itself."];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1241 and D1295: on OMP the fallback list judges named tools and every command string and reads no shell text under another key, a limit line on a machine with OMP and none on one without, as the README says", (t) => {
  const line = "On OMP, while Calmer's hook has not loaded or has failed to load, only the fallback list judges a call: it reads the `command` of a `bash` call, the code of an `eval` call as shell text, a `github` or `gitlab` call, a `debug` call by the program that it launches with its arguments and by every `command` string in its input, and every `command` string, at any depth, in the input of any other tool except `read`, `grep`, `glob`, `edit`, `write` and the `mcp__` tools. Shell text under a key other than `command`, such as `script` or `cmd`, is not read.";
  assert.deepEqual(holdsAll(detailsOf(t, { names: ["omp"] }), [line]), []);
  assert.doesNotMatch(detailsOf(t, { names: ["claude", "codex"] }).join("\n"), /only the fallback list judges a call/);
});

test("RV-1036 and D1121: a scoped push passes only to the remote of the lease, read before the call, a limit line on every client as the README says", (t) => {
  const lines = ["A scoped push passes only to the remote of the lease, and the address of that remote is read from git before the call runs, so a change of that address that another program makes between the read and the push is not seen."];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1172 and D1248: the roadmap profile rolls no row up under a feature or an epic, a limit line on every client as the README says", (t) => {
  const lines = ["The `initiative-roadmap` profile does not roll rows up under a feature or an epic: Calmer prints no summary of the issues and pull requests under a feature or an epic, so read each child on its own."];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1173 and D1252: the main checkout is asked about only for a repository that holds a live lease, a limit line on every client as the README says", (t) => {
  const lines = ["Calmer asks before the main checkout of a repository (the folder that holds its .git folder) is removed or moved only for a repository that holds a live lease, and only when the call runs inside that repository or inside one of its leased worktrees, so the same call from another folder runs with no question, the main checkout of a repository with no live lease is not asked about from any folder, and a removal of the .git folder or the .git/worktrees folder of that repository is not asked about from any folder."];
  for (const names of [undefined, ["claude"], ["omp"], ["codex"]]) assert.deepEqual(holdsAll(detailsOf(t, names ? { names } : undefined), lines), [], String(names));
});

test("RV-1228 and RV-1229: the variables that move a folder and the folders below XDG_CONFIG_HOME that are protected are limit lines, as the README says", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t), ["A folder that XDG_CONFIG_HOME, XDG_STATE_HOME, GH_CONFIG_DIR, CLAUDE_CONFIG_DIR, CODEX_HOME, PI_CODING_AGENT_DIR, PI_CONFIG_DIR or ZDOTDIR moves is protected only when the variable is set in the environment of your client; a value that your shell start-up file or an earlier call sets later is not seen, and only an export of XDG_CONFIG_HOME in the same call is seen", "Below XDG_CONFIG_HOME only the gh, fish and git folders, and files named like an MCP or OpenCode config, are protected, so the folder of any other program there (for example anthropic, Code, nvim or systemd) is not"]), []);
});

test("RV-1234: on OMP an eval cell runs shell commands that no event shows, except a command that the cell passes to sh, a limit line on a machine with OMP, as the README says", (t) => {
  assert.deepEqual(holdsAll(detailsOf(t, { names: ["omp"] }), ["On OMP, an `eval` cell runs shell commands that no `tool_call` event shows, except a command that the cell passes to `sh` as a quoted string or a template string, which Calmer reads like a shell command; a command that a cell builds in a variable, by joining text, with `Bun.$` or from Python is not read. An extension that loads after Calmer (`-e` or `config.yml`) can change a call after Calmer allowed it. The barrier is the token and the rulesets on the server."]), []);
});
