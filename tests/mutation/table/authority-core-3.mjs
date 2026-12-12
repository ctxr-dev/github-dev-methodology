const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const ENV_UNWRAP = `${AUTHORITY}/unwrap.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const POWERSHELL_FILE = `${AUTHORITY}/powershell.mjs`;
const POWERSHELL_TEST = "tests/authority/powershell-wrappers.test.mjs";
const PS_KILLERS = {
  BLOCKS: killer(POWERSHELL_TEST, "PowerShell script blocks are read: ForEach-Object, Invoke-Command, & { }, . { }, try and Start-Job hold commands"),
  COMMAND: killer(POWERSHELL_TEST, "pwsh and powershell -c and -Command are read as the command text"),
  FILES: killer(POWERSHELL_TEST, "pwsh and powershell -File and a script operand read the file as commands"),
  ENCODED: killer(POWERSHELL_TEST, "pwsh and powershell -EncodedCommand is decoded from base64 UTF-16LE and read"),
  CMD: killer(POWERSHELL_TEST, "cmd /c and /k text is read as commands, caret escapes removed"),
  EXPRESSION: killer(POWERSHELL_TEST, "Invoke-Expression and iex read their string argument"),
  START: killer(POWERSHELL_TEST, "Start-Process reads its program and its ArgumentList as one command"),
  COMPUTED: killer(POWERSHELL_TEST, "a wrapper operand that PowerShell computes at run time takes the unresolved rule"),
  UNRES: killer(POWERSHELL_TEST, "a PowerShell wrapper whose text cannot be resolved is never allowed"),
  QUIET: killer(POWERSHELL_TEST, "a PowerShell wrapper around a command that no lock names is allowed on every client"),
};

export const rows = [
  { id: "m1880-powershell-script-blocks-are-not-read", mutant: "M1880", defect: "the engine does not read the body of a script block, so a locked command inside ForEach-Object { }, Invoke-Command -ScriptBlock { }, & { }, . { } or Start-Job { } is not judged", killedBy: [PS_KILLERS.BLOCKS], edits: [swap(ENV_UNWRAP, "for (const block of blocks) visit(", "for (const block of []) visit(")] },
  { id: "m1881-pwsh-command-text-is-not-read", mutant: "M1881", defect: "the text after pwsh or powershell -c or -Command is not read, so a locked command in it is not judged", killedBy: [PS_KILLERS.COMMAND], edits: [swap(POWERSHELL_FILE, "return read.words.length === 0 ? [] : [textAction(via, joined(read.words), read.words)];", "return [];")] },
  { id: "m1882-pwsh-file-script-is-not-read", mutant: "M1882", defect: "the file named by pwsh or powershell -File is not read, so a locked command in the script is not judged", killedBy: [PS_KILLERS.FILES], edits: [swap(POWERSHELL_FILE, "[{ type: \"script\", word: read.words[0], name: baseOf(name) }]", "[]")] },
  { id: "m1883-pwsh-script-operand-is-not-read", mutant: "M1883", defect: "the script operand of pwsh or powershell without a flag is not read, so a locked command in the script is not judged", killedBy: [PS_KILLERS.FILES], edits: [swap(POWERSHELL_FILE, "[{ type: \"file-or-text\", word: read.words[0], text: joined(read.words), name: baseOf(name), via }]", "[]")] },
  { id: "m1884-encoded-command-is-decoded-as-utf8", mutant: "M1884", defect: "-EncodedCommand is decoded as UTF-8 instead of UTF-16LE, so the text is garbled and a locked command in it is not named", killedBy: [PS_KILLERS.ENCODED], edits: [swap(POWERSHELL_FILE, "bytes.toString(\"utf16le\")", "bytes.toString(\"utf8\")")] },
  { id: "m1885-undecodable-encoded-command-is-allowed", mutant: "M1885", defect: "an -EncodedCommand value that is not base64 UTF-16LE text gives no unresolved finding, so it passes", killedBy: [PS_KILLERS.UNRES], edits: [swap(POWERSHELL_FILE, "return text === null ? [unresolvedAction(\"unresolved-carrier\", word.value)] : [textAction(via, text, [])];", "return text === null ? [] : [textAction(via, text, [])];")] },
  { id: "m1886-start-process-positional-argument-list-is-not-read", mutant: "M1886", defect: "the second positional word of Start-Process, which PowerShell takes as -ArgumentList, is not read, so git in Start-Process git \"push origin feat/x\" is not judged as a push", killedBy: [PS_KILLERS.START], edits: [swap(POWERSHELL_FILE, "found.list ?? positional.shift() ?? null", "found.list")] },
  { id: "m1887-cmd-k-is-not-read", mutant: "M1887", defect: "cmd /k is not read as command text, so a locked command after it is not judged", killedBy: [PS_KILLERS.CMD], edits: [swap(POWERSHELL_FILE, "\"crk\"", "\"cr\"")] },
  { id: "m1888-iex-is-not-a-text-carrier", mutant: "M1888", defect: "iex and Invoke-Expression are not known as carriers of command text, so a locked command in their string argument is not judged", killedBy: [PS_KILLERS.EXPRESSION], edits: [swap(POWERSHELL_FILE, "if (EXPRESSION_NAMES.has(base)) return \"iex\";", "")] },
  { id: "m1889-a-pipe-into-iex-is-allowed", mutant: "M1889", defect: "a pipe into iex gives no unresolved finding, so text from a file or a download that PowerShell runs passes", killedBy: [PS_KILLERS.UNRES], edits: [swap(POWERSHELL_FILE, "return context.piped ? [unresolvedAction(\"unresolved-carrier\", \"iex\")] : [];", "return [];")] },
  { id: "m1890-start-process-arguments-are-dropped", mutant: "M1890", defect: "Start-Process is read as its program alone, so git in Start-Process git -ArgumentList push is not judged as a push", killedBy: [PS_KILLERS.START], edits: [swap(POWERSHELL_FILE, "`${program.value} ${listed}`.trim()", "program.value")] },
  { id: "m1891-start-process-array-list-is-not-read", mutant: "M1891", defect: "an -ArgumentList written as @( ... ) is not read, so the arguments of the program are lost", killedBy: [PS_KILLERS.QUIET], edits: [swap(POWERSHELL_FILE, "list.raw === \"@\" ? arrayText(context.source, context.end) ?? \"\" : listText(list)", "listText(list)")] },
  { id: "m1892-a-computed-iex-operand-is-read-as-text", mutant: "M1892", defect: "an iex operand that PowerShell computes with + or ( ) is read as plain text, so a name joined from pieces is not unresolved", killedBy: [PS_KILLERS.COMPUTED], edits: [swap(POWERSHELL_FILE, "isComputed(operands) ? computedAction(operands) : ", "")] },
  { id: "m1893-a-call-operator-with-an-expression-is-read", mutant: "M1893", defect: "& ( expression ) is not a computed program site, so a program that PowerShell takes from an expression passes", killedBy: [PS_KILLERS.COMPUTED], edits: [swap(POWERSHELL_FILE, "if (token.op === \"&\") sites.push(\"& (\");", "if (token.op === \"never\") sites.push(\"& (\");")] },
  { id: "m1894-a-plain-variable-in-a-script-block-is-unresolved", mutant: "M1894", defect: "a variable that starts a command inside a PowerShell script block is unresolved, so every $_.Name block asks", killedBy: [PS_KILLERS.QUIET], edits: [swap(POWERSHELL_FILE, "inPowerShell && segment.variableCommand", "false && segment.variableCommand")] },
];
