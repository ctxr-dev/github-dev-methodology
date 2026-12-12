import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ok } from "./lines.mjs";
import { clientName } from "./text.mjs";

const SAMPLE = { changed: true, value: { content: [], details: {}, isError: false } };
const ANY_CLIENT = Object.freeze([
  "A hook-off switch in a file or in managed policy of a client is not visible to the guard.",
  "The hook timing budgets hold on a quiet machine; a loaded machine can exceed them.",
  "A check that takes more than about 50 seconds is stopped, and the call is denied as too slow. On Claude this is a deny and not a question.",
  "A token in a tool result is masked through the colour and cursor codes of a terminal; a token with any other byte between its characters (a carriage return, a backspace, a null byte, a zero-width character, an escape byte that starts no code) is not masked.",
  "A client keeps an unmasked copy of a large result on disk (Claude tool-results files, OMP session artifacts and details). A secret in the part of a long output that the client cut stays in that copy, and the model reads it only through a masked Read result.",
  "Another plugin's hook for the same event can show the model the unmasked result of a tool.",
]);
const OMP_LIMITS = Object.freeze([
  "OMP: an eval cell runs shell commands that no tool_call event shows, and an extension that loads after Calmer (-e, config.yml) can change a call after Calmer allowed it. What holds against that is on the server: a token with no merge, admin or default-branch write, and rulesets.",
  "OMP: the output of omp with a project extensions list or disabledExtensions is not visible to the guard.",
  "On OMP, no timer can stop a check while it runs. Fixed limits keep each check short: 65,536 characters of shell text, 512 files, and a path match that takes time in proportion to the pattern times the path. A slow case that these limits miss would hold OMP until the check ends. Report it as a defect.",
]);
const CODEX_LIMITS = Object.freeze([
  "Some Codex tools run no hook, and the hook does not see the `workdir` of a shell call.",
]);
const STATED_LIMITS = Object.freeze([
  "The locks read the text of a command; a program that your agent writes or starts can run a command that the text does not show: a file run as `./x` or `. x`, a pipe into a shell, `BASH_ENV` or `NODE_OPTIONS`, a git hook, a script written in pieces over several calls, a command that an editor or another program reads from a heredoc, an alias, function or exported variable (`CDPATH` too) made in an earlier call, or a shell option such as `cdable_vars` (`CDABLE_VARS` in zsh) that turns a `cd` operand into a variable, the text of a pull request of another repository that your agent copies into the tree with its own file-writing tool, a path name that a one-line program or a script file builds from pieces.",
  "A git checkout -B, git switch -C, git reset --hard, git rebase or git reflog expire with git gc --prune=now on a branch that a session leased is not matched, because the old tip stays in the reflog.",
  "The files that a publish verb uploads (npm publish, docker push, twine upload, cargo publish, gem push, aws s3 cp and aws s3 sync) are not read, and the network tools of a client itself (WebFetch and WebSearch) are not scanned.",
  "A program that starts another program and is not on the wrapper list of Calmer (chroot, parallel, watch, strace, ssh, a container run, npx, make, script, arch, xcrun, chronic) is read as that program, so the command that it starts is not checked.",
  "A program that runs the text that it is given and is not on the interpreter table of Calmer (core/authority/interpreters.mjs: node, python, ruby, perl, bun, deno, php, awk, sed, osascript, Rscript, lua, tclsh) is not read, so a command or a protected path inside that text is not seen.",
  "A PowerShell cmdlet that starts a program or a script from text and that Calmer does not read (Invoke-WmiMethod and Invoke-Item, for example) is not read as a command, so a lock does not stop it; Calmer reads the commands inside pwsh and powershell with -c, -Command, -File or -EncodedCommand, inside cmd /c and /k, inside Invoke-Expression or iex, in Start-Process and in the script blocks of ForEach-Object, Invoke-Command and & { }, and text that it cannot read there (a variable, a value that PowerShell computes, a value that it cannot decode) that names a locked command is asked about or refused.",
  "A gh call that no send row names and that is not on the read-only list of Calmer (assets/guard/send-forms.json) is scanned for the words and files that it names only: a body that gh reads from standard input or from a glob is asked about and not read, and `gh api` keeps its own rules.",
  "A curl older than 8.6.0 accepts a unique prefix of an option name (--user-ag for --user-agent), and Calmer reads curl option names as spelled, so an abbreviated option that carries a credential or a body is not scanned on such a curl.",
  "The wget options that Calmer reads are the 172 long options of wget 1.25.0, so an option that a later wget adds is read as typed until the table is made again.",
  "A curl or wget call with no data option, no Authorization, Proxy-Authorization or Cookie header and no config file is not read as a send, so a token in its URL, its userinfo, another header (X-Api-Key, for example), its referer, its user agent or a proxy URL is not scanned, because a send must be a call of its own and a plain download in a pipe would be refused.",
  "A call that names its repository or folder with a variable or a command substitution (gh -R $REPO, GH_REPO=$REPO, git -C $DIR) is judged by the stricter of the locks of the session folder and the built-in defaults, not by the locks that you set for the repository that it reaches.",
  "A folder that XDG_CONFIG_HOME, XDG_STATE_HOME or GH_CONFIG_DIR moves is protected only when the variable is set in the environment of your client; a value that your shell start-up file or an earlier call sets later is not seen.",
  "Below XDG_CONFIG_HOME only the gh, fish and git folders are protected, so the folder of any other program there (for example anthropic) is not.",
  "A call with more than 65,536 characters of shell text or more than 512 files is too large for Calmer to check and is not read: you are asked, and Codex refuses it.",
  "A path that a tool call names in a field that Calmer does not read is not judged: Calmer reads file_path, notebook_path, path, file, rename and paths, the new name of an lsp rename_file, and the [path#tag] and MV lines of an OMP hashline edit, so a protected file that a tool names only in another field is not seen.",
  "Text inside `$(( ))`, `(( ))` or `$[ ]` is searched for substitutions whatever its quotes, and a form that bash and zsh end in different places (a quoted `)` or `]` in it, as in `$(( ')' ; cmd ; ': ' ))`) is unresolved: the call asks or is denied when it holds a word that one of your locks covers, also when your own shell would not run that word.",
  "A `case` statement inside `$( )`, `<( )` or `>( )` is unresolved, because the `)` of a pattern cannot be told from the end of the substitution: the call asks or is denied when it holds a word that one of your locks covers, also when the branch that holds that word would not run.",
  "A backslash and a newline between `$` and `(` or `[` are joined, and a form that holds such a continuation is unresolved, because the shells do not all read it the same way: the call asks or is denied when it holds a word that one of your locks covers, also when your own shell would not run that word.",
  "A call that takes the scanner more than 8,000,000 steps to read, such as a long run of `(` that never close, or that nests deeper than the stack of the check allows, is unresolved: the call asks or is denied when it holds a word that one of your locks covers, also when your own shell would not run that word.",
  "A value that a call builds out of sight is not read when arithmetic evaluates it by name (`$(( p ))`, `(( p ))`, `let p`): brackets that variables assemble, text that a command or a file supplies, and a variable that an earlier call set are not seen, so a command substitution in such a value runs unjudged.",
  "A prompt variable that your shell start-up file, the environment or an earlier call sets (`PS0`, `PS1`, `PS4`, and `PROMPT` or `RPROMPT` in zsh) is not read when a later call makes the shell expand it, as `set -x` does for `PS4`, so a command substitution in its value runs unjudged.",
  "`${x@P}`, `${(%%)x}` and `print -P` with a `$` or a backtick in its text are held, whatever the value is and whether or not the zsh option `prompt_subst` is set, because Calmer cannot read the value or the option: the call asks or is denied, also when nothing would run.",
  "A brace word with more than 4,096 characters or more than 256 alternatives is not expanded, so a call that writes to one asks.",
  "A write to a skill, slash command, prompt template or instruction folder of OMP, or to an instruction file of a client (such as CLAUDE.md, the AGENTS.md of a project or .cursor/rules), is not asked about, because such a file adds text to the context and starts no program.",
  "The text filter does not catch lookalike letters of another script or these invisible letters and marks: U+034F, U+115F, U+1160, U+17B4, U+17B5, U+180B to U+180D, U+180F, U+3164, U+FE00 to U+FE0F, U+FFA0 and U+E0100 to U+E01EF. Only a reply refuses the blank Braille cell (U+2800 to U+28FF). A character that a newer Unicode version assigns is refused as unassigned on every Node until the table is generated again at a release.",
  "The private-strings check for a contribution finds a name from your machine (your user name, a git value, an owner, a repository, a login, a team, the tracker hint, a config key or a lease key) only as a whole token of six or more characters, so a private name of five or fewer characters is not found on its own. A home path, a host, an owner and repository pair and an address are found at any length.",
  "The failing output of a contribution hides a path outside your home whole when it is in quotes, when a line number or a closing bracket follows it, or when its last name ends in a file extension at the end of a line or before a colon, a comma or a semicolon. A path outside your home with a space in its last name that none of these closes can keep the part of the name after the space, so read the preview before you send.",
  "Calmer asks before a leased worktree is moved, removed, emptied or locked (git worktree move or remove, rm -rf, rsync with --delete or --remove-source-files, trash, shred, unlink, and chmod, chown or chgrp with -R), and it reads the words of the call. A path that a variable or a command substitution builds, a link that the same call makes, and a worktree that git registered under another path than the lease record names are not judged, and when the lease records cannot be read there is no leased worktree to protect.",
  "A scoped push passes only to the remote of the lease, and the address of that remote is read from git before the call runs, so a change of that address that another program makes between the read and the push is not seen.",
]);
const FOLDER_LIMIT = "A folder that a program changes for itself (make -C or npm --prefix) is not followed.";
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
  const details = [
    ...(hasOmp ? OMP_LIMITS : []),
    ...(hasCodex ? CODEX_LIMITS : []),
    ...maskingLines(adapters),
    ...ANY_CLIENT,
    ...STATED_LIMITS,
    FOLDER_LIMIT,
    ...adapters.filter((adapter) => adapter.shellKeepsCwd === true && adapter.payloadCwdFollows !== true).map((adapter) => folderClause(clientName(adapter.id))),
    `Not covered while the hook is broken: the rows of the protected paths${rows.length > 0 ? ` (${rows.join(", ")})` : ""} and the part of the protected set that is read at run time: ${RUN_TIME_PARTS}.`,
  ];
  return [ok("limits", `Limits: ${details.length} things that no hook closes; calmer doctor --all lists them`, details)];
}
