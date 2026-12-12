const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const INTERPRETERS = `${AUTHORITY}/interpreters.mjs`;
const SEND_CLASS = `${AUTHORITY}/send-class.mjs`;
const UNWRAP = `${AUTHORITY}/unwrap.mjs`;
const HOOK_TEST = "tests/authority/interpreter-secret-hook.test.mjs";
const SCAN_TEST = "tests/authority/interpreter-secret-scan.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const INLINE = killer(HOOK_TEST, "a token in the -c or -e text of an interpreter that sends it with its own library is denied on every client");
const STDIN = killer(HOOK_TEST, "a token in the program text that an interpreter reads from standard input is denied on every client");
const FILES = killer(HOOK_TEST, "a token in a script file that an interpreter runs is denied on every client");
const SHELL_FILE = killer(SCAN_TEST, "the text of a script file that an interpreter runs is asked about, and a shell script is not");
const ASKED = killer(SCAN_TEST, "the text of an interpreter call is asked about once, with its program text and no shell words");
const UNCHECKED = killer(SCAN_TEST, "an interpreter text that the scan cannot check is denied as a send that cannot be checked");

export const rows = [
  { id: "m2014-the-text-of-an-interpreter-call-is-not-program-text", mutant: "M2014", defect: "an interpreter-text unit is not program text, so a token in the -c or -e text of an interpreter that sends it with its own HTTP library is never scanned and the call is allowed", killedBy: [INLINE, STDIN, ASKED], edits: [swap(INTERPRETERS, 'unit.kind === "interpreter-text" ||', "false ||")] },
  { id: "m2015-a-script-file-of-an-interpreter-is-not-program-text", mutant: "M2015", defect: "the text of a script file that an interpreter runs is not program text, so a token in that file is never scanned and the call is allowed", killedBy: [FILES], edits: [swap(INTERPRETERS, '(unit.kind === "script-text" && unit.flavor === "interpreter")', "false")] },
  { id: "m2016-every-script-file-is-program-text", mutant: "M2016", defect: "the text of a shell script is read as interpreter program text too, so a shell script that only echoes a token is stopped as a send", killedBy: [SHELL_FILE], edits: [swap(INTERPRETERS, 'unit.kind === "script-text" && unit.flavor === "interpreter"', 'unit.kind === "script-text"')] },
  { id: "m2017-the-scan-is-asked-about-empty-text", mutant: "M2017", defect: "the scan of an interpreter call is given empty text instead of the program text, so a token in the program is never found", killedBy: [INLINE, ASKED], edits: [swap(SEND_CLASS, "fields: { text: unit.text }", 'fields: { text: "" }')] },
  { id: "m2018-an-interpreter-text-that-cannot-be-scanned-is-allowed", mutant: "M2018", defect: "the verdict of an interpreter text is read as the verdict of a local send, so a scan that fails or times out lets the call through", killedBy: [UNCHECKED], edits: [swap(SEND_CLASS, '{ class: "mcp", unit: unit.id }', '{ class: "local", unit: unit.id }')] },
  { id: "m2019-program-text-from-standard-input-is-not-visited", mutant: "M2019", defect: "the program text that an interpreter reads from standard input is never turned into a unit, so a token in a heredoc program is not scanned", killedBy: [STDIN], edits: [swap(UNWRAP, "read.stdin && stdin !== null) visit(state, child(unit, \"interpreter-text\"", "read.stdin && false) visit(state, child(unit, \"interpreter-text\"")] },
];
