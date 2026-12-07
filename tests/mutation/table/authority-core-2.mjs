const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const GATE = `${AUTHORITY}/apply-gate.mjs`;
const QUESTION = `${AUTHORITY}/preview-question.mjs`;
const OPTIONS_FILE = `${AUTHORITY}/options.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const LOCK_CLASSIFY = `${AUTHORITY}/lock-classify.mjs`;
const UNLISTED_SEND_TEST = "tests/authority/send-unlisted-api.test.mjs";
const UNLISTED_API_IS_SENT = killer(UNLISTED_SEND_TEST, "a gh api write to a route that no row names is a gh-api send segment when it carries a field or an input");
const UNLISTED_SEND_ROW = "        if (api !== null && rows.length === 0 && command.speculative !== true && carriesText(api)) found.push({ row: UNLISTED_WRITE_ROW, segment, command, api, class: \"gh-api\" });\n";
const ROWS_KIT = `${AUTHORITY}/rows-kit.mjs`;
const FILE_TOOLS_FILE = `${AUTHORITY}/file-tools.mjs`;
const ROWS_FILE_TOOLS = `${AUTHORITY}/rows-file-tools.mjs`;
const PROTECTED = `${AUTHORITY}/protected.mjs`;
const SHARED_TEST = "tests/authority/shared-seams.test.mjs";
const SHARED_FILE_TOOLS = killer(SHARED_TEST, "one list names the file tools, in any letter case, and no other tool is on it");
const SHARED_AGREE = killer(SHARED_TEST, "the always-deny row and the protected verdict agree on every tool and every spelling of the sentinel and the switch file");
const SHARED_OPTIONS = killer(SHARED_TEST, "one optionsNamed reads an option list, takes any number of names and the rows kit has none of its own");
const SHARED_HAS = killer(SHARED_TEST, "hasOption and the rows kit hasNamed answer from the same reader");
const WT_TEST = "tests/authority/protected-worktrees-root.test.mjs";
const WT_SEGMENT = `${AUTHORITY}/protected-segment.mjs`;
const WT_ROOTS = `${AUTHORITY}/protected-roots.mjs`;
const WT_FACTS = `${AUTHORITY}/protected-facts.mjs`;
const WT_KIT = `${AUTHORITY}/protected-kit.mjs`;
const WT_REASONS = `${AUTHORITY}/protected-reasons.mjs`;
const WT_DATA = "plugins/calmer/skills/calmer/assets/guard/protected-paths.json";
const WT_REMOVAL_DENIED = killer(WT_TEST, "D837: an agent cannot remove or move the folder that holds the working copies, wherever the config records it");
const WT_LEGACY_DENIED = killer(WT_TEST, "D837: the legacy folder inside the Calmer home is refused the same way, with the home rule asking beside it");
const WT_OTHER_VERB_ASKS = killer(WT_TEST, "D837: a verb that does not remove or move the folder only asks");
const WT_NO_RECORD = killer(WT_TEST, "D837: facts that record no root still protect the legacy folder and nothing else");
const WT_REASON = killer(WT_TEST, "D837: the reason is the approved text for the folder of the working copies");
const WT_FACTS_LOADED = killer("tests/authority/protected-facts.test.mjs", "D837: the worktrees roots are the recorded root and the folder inside the home, and a broken record leaves the folder inside the home alone");

export const rows = [
  { id: "m924-the-removal-of-the-worktrees-root-only-asks", mutant: "M924", defect: "the removal of the folder that holds the working copies is judged like any other write below the home, so rm -rf of the worktrees root asks and an owner who answers yes in a hurry loses every checkout", killedBy: [WT_REMOVAL_DENIED, WT_LEGACY_DENIED], edits: [swap(WT_SEGMENT, "if (isRootRemoval(match, item)) {", "if (false) {")] },
  { id: "m925-every-verb-on-the-worktrees-root-denies", mutant: "M925", defect: "a verb that does not remove or move the worktrees root, such as mkdir -p, is denied like a removal, so the guard blocks work that the owner never asked to stop", killedBy: [WT_OTHER_VERB_ASKS], edits: [swap(WT_SEGMENT, 'match.id === "worktrees-root" && item.removes', 'match.id === "worktrees-root"')] },
  { id: "m926-the-worktrees-root-entry-names-another-folder", mutant: "M926", defect: "the worktrees root entry of the protected data names the state folder, so the folder that holds the working copies is no longer protected as a whole", killedBy: [WT_REMOVAL_DENIED], edits: [swap(WT_DATA, '"paths": ["{worktreesRoot}"],', '"paths": ["{state}"],')] },
  { id: "m927-the-recorded-root-is-dropped-from-the-protected-roots", mutant: "M927", defect: "only the last of the worktrees roots is protected, so a root that the config records outside the home loses its protection and rm -rf of it passes", killedBy: [WT_REMOVAL_DENIED], edits: [swap(WT_ROOTS, "return facts.worktreeRoots;", "return facts.worktreeRoots.slice(-1);")] },
  { id: "m927-a-missing-record-leaves-the-home-folder-unprotected", mutant: "M927", defect: "facts that carry no worktrees root protect nothing, so the legacy worktrees folder of the home is open to rm -rf on a machine whose config records no root", killedBy: [WT_NO_RECORD], edits: [swap(WT_KIT, "given.worktreeRoots ?? [legacyWorktreesRoot(calmerHome)]", "given.worktreeRoots ?? []")] },
  { id: "m928-the-loader-ignores-the-recorded-root", mutant: "M928", defect: "the facts loader reads only the worktrees folder of the home and never the root that worktrees.root records, so the guard protects a folder that the owner no longer uses", killedBy: [WT_FACTS_LOADED], edits: [swap(WT_FACTS, "worktreeRoots: worktreeRoots(calmerHome),", "worktreeRoots: worktreeRoots(calmerHome).slice(-1),")] },
  { id: "m929-the-worktrees-root-denial-gives-the-home-reason", mutant: "M929", defect: "the denial of the worktrees root is worded as the denial of the home, so the owner is told that a settings folder is protected when working copies are", killedBy: [WT_REASON], edits: [swap(WT_REASONS, "${DENY_BODIES[rule]}", "${HOME_AS_A_WHOLE}")] },
  { id: "m1110-the-one-option-reader-takes-only-its-first-name", mutant: "M1110", defect: "the one reader that finds options by name matches the first name only, so a row that asks for the field and the raw-field option of gh api reads one of them and a body sent by the second form is not seen", killedBy: [SHARED_OPTIONS, SHARED_HAS], edits: [swap(OPTIONS_FILE, "option.names.some((name) => names.includes(name))", "option.names.some((name) => name === names[0])")] },
  { id: "m1111-the-rows-kit-asks-for-the-first-name-only", mutant: "M1111", defect: "the rows kit answers whether a command has an option by the first of the names only, so a deny row that lists several spellings of an option misses the others", killedBy: [SHARED_HAS], edits: [swap(ROWS_KIT, "hasOption(command.options, ...names)", "hasOption(command.options, names[0])")] },
  { id: "m1112-the-one-list-of-file-tools-is-case-sensitive", mutant: "M1112", defect: "the one list of file tools is read with the letter case of the call, so the capitalised Edit and Write of Claude Code are no file tools for the row and for the protected verdict and a write of the sentinel passes", killedBy: [SHARED_FILE_TOOLS, SHARED_AGREE], edits: [swap(FILE_TOOLS_FILE, "FILE_TOOLS.has(tool.toLowerCase())", "FILE_TOOLS.has(tool)")] },
  { id: "m1113-the-protected-verdict-keeps-a-list-of-its-own", mutant: "M1113", defect: "the protected verdict names its own short list of file tools instead of the shared one, so a tool that only the shared list knows, such as apply_patch, is judged by the row and not by the verdict and the two disagree", killedBy: [SHARED_AGREE], edits: [swap(PROTECTED, "!isFileTool(call.tool)", '!["edit", "write"].includes(String(call.tool).toLowerCase())')] },
  { id: "m1114-the-file-tool-row-follows-no-link", mutant: "M1114", defect: "the always-deny row of a file tool compares the written spelling of a path and never follows a link to the physical file, so a link to the sentinel is edited and the switch of the guard is turned off", killedBy: [SHARED_AGREE], edits: [swap(ROWS_FILE_TOOLS, "createPhysical(context.realpath ?? nativeRealpath)", "(components) => components")] },
  { id: "m1079-an-unlisted-api-write-is-no-send-segment", mutant: "M1079", defect: "a gh api write with a text field to a route that no operations row names is no send segment, so the outbound check never runs on its text and a private repository name in it is answered with the generic ask and not with a stop", killedBy: [UNLISTED_API_IS_SENT], edits: [swap(LOCK_CLASSIFY, UNLISTED_SEND_ROW, "")] },
  { id: "m1117-the-apply-gate-names-the-send-kind-by-another-word", mutant: "M1117", defect: "the apply gate keys the send of a contribution by another word than the stored kind, so the send of a contribution is judged as a settings change and no longer by its own rule", killedBy: [killer("tests/authority/matrix.test.mjs", "part B: every fixed row holds with all five keys scoped from a leased worktree, so a pass proves the row")], edits: [swap(GATE, '[SEND_KIND]: { rule: "apply-contribute-send"', '"contribute-sent": { rule: "apply-contribute-send"')] },
  { id: "m1118-the-question-builder-names-the-send-kind-by-another-word", mutant: "M1118", defect: "the question builders key the send of a contribution by another word than the stored kind, so the owner is asked about the send as about a change of settings and never sees the title, the body and the diff", killedBy: [killer("tests/authority/contribution-question.test.mjs", "the question holds the title and body first, then the counts and the fingerprint, then the diff, each message, each path and the branch")], edits: [swap(QUESTION, "[SEND_KIND]: (preview) => contributionQuestion(preview, tail)", '"contribute-sent": (preview) => contributionQuestion(preview, tail)')] },
  { id: "m1119-the-terminal-instruction-names-the-send-kind-by-another-word", mutant: "M1119", defect: "the terminal instruction keys the send of a contribution by another word than the stored kind, so a client that cannot ask sends the owner to the settings command and not to the send command", killedBy: [killer("tests/authority/contribution-question.test.mjs", "a contribution of exactly the limit is asked and one over is denied with the reason of copy item 35, by characters and by lines")], edits: [swap(QUESTION, '[SEND_KIND]: (preview) => "calmer contribute send --apply " + preview.id,', '"contribute-sent": (preview) => "calmer contribute send --apply " + preview.id,')] },
];
