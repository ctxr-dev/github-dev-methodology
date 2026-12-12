const SECRETS = "plugins/calmer/skills/calmer/scripts/core/secrets";
const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const PUSHNAMES = `${SECRETS}/pushnames.mjs`;
const PUSHSCAN = `${SECRETS}/pushscan.mjs`;
const PATHS_TEST = "tests/secrets/controls/push-paths.test.mjs";

const CONTROL_SHOWN = killer(PATHS_TEST, "R3-SE-4: a path with control characters is shown escaped, never as it is, in the lines of the scan");
const SYMLINK_REPLACED = killer(PATHS_TEST, "a pointer that replaces a symlink at the same path is read as the new file");
const LIST_DOES_NOT_FIT = killer(PATHS_TEST, "the names of the files are the ones git lists with NUL separators: a list that does not fit the patch is a push that cannot be read");
const LIST_TOO_LARGE = killer(PATHS_TEST, "a list of files longer than the cap is too large to check here and not a push that cannot be read");
const OWN_PATH = killer(PATHS_TEST, "R3-SE-3: the pointer");
const NON_ASCII_ALLOWED = killer(PATHS_TEST, "R3-SE-4: a clean pointer at a non-ASCII path is allowed with core.quotePath=true");
const MERGE_POINTER = killer(PATHS_TEST, "a merge that changes a pointer at a path with a space and a non-ASCII letter is read by the path of the merge");
const TRANSFER = `${SECRETS}/transfer-carriers.mjs`;
const OPTION_NAMES = `${SECRETS}/option-names.mjs`;
const CARRIER_FORMS = `${SECRETS}/carrier-forms.mjs`;
const PUSHRANGE = `${SECRETS}/pushrange.mjs`;
const OUTBOUND = `${SECRETS}/outbound.mjs`;
const FILES_TEST = "tests/secrets/controls/outbound-option-files.test.mjs";

const TOKEN_BEHIND_OPTION = killer(FILES_TEST, "a token in the file behind --url-query, --variable, -H @ or a wget body file is denied on every client");
const WGET_NOT_A_BODY_FILE = killer(FILES_TEST, "a wget output file or an ambiguous prefix is never read as a body file");
const GIT_MESSAGE_PREFIX = killer(FILES_TEST, "a token in a git commit or tag message given by a prefix of --message is denied, and a clean one is allowed");

export const rows = [
  { id: "m1715-a-path-with-control-characters-is-shown-as-it-is", mutant: "M1715", defect: "a path with control characters is shown as it is in the lines of the scan, so a file name made of terminal escape sequences redraws the screen of the owner who reads the finding", killedBy: [CONTROL_SHOWN], edits: [swap(PUSHNAMES, "path.replace(CONTROL, ", "path.replace(/(?!)/g, ")] },
  { id: "m1716-a-list-of-another-count-is-paired-as-far-as-it-goes", mutant: "M1716", defect: "a list of files that has more entries than the patch has blocks is paired by position as far as it goes, so a list that is not the output of git for this patch names the files of the push", killedBy: [LIST_DOES_NOT_FIT], edits: [swap(PUSHNAMES, "if (blocks === null || blocks.length !== parts.length) return null;", "if (blocks === null) return null;")] },
  { id: "m1717-text-after-the-last-separator-is-dropped", mutant: "M1717", defect: "text after the last NUL of the list is dropped, so a list that git did not finish is read as complete", killedBy: [LIST_DOES_NOT_FIT], edits: [swap(PUSHNAMES, 'if (fields.pop() !== "") return null;', "fields.pop();")] },
  { id: "m1718-an-entry-without-a-path-is-a-change", mutant: "M1718", defect: "an entry of the list that has no path is read as a change, so a list that names no file for a block of the patch gives that block an empty name and a push whose list is not the output of git is read as sound", killedBy: [LIST_DOES_NOT_FIT], edits: [swap(PUSHNAMES, 'parents === 0 || path === "" || fields', "parents === 0 || fields")] },
  { id: "m1719-the-status-of-an-entry-may-be-any-text", mutant: "M1719", defect: "the status of an entry may be any letters, so a list that is not the output of git is read as sound", killedBy: [LIST_DOES_NOT_FIT], edits: [swap(PUSHNAMES, "status.length === parents && STATUS.test(status) && ", "status.length === parents && ")] },
  { id: "m1720-a-type-change-is-one-block", mutant: "M1720", defect: "a file that changes type counts as one block, though the patch shows it as a deletion and a creation, so the list and the patch differ in count and a pointer that replaces a link is refused as unreadable", killedBy: [SYMLINK_REPLACED], edits: [swap(PUSHNAMES, 'return parents === 1 && status === "T" ? [{ file, blob: null }, { file, blob }] : [{ file, blob }];', "return [{ file, blob }];")] },
  { id: "m1721-the-object-of-an-entry-is-the-one-before-the-change", mutant: "M1721", defect: "the object of an entry is read from the side before the change, so the pointer that the commit holds is never the one that is read and a secret in its LFS object is not scanned", killedBy: [OWN_PATH, MERGE_POINTER], edits: [swap(PUSHNAMES, "const blob = NO_OBJECT.test(oids.at(-1)) ? null : oids.at(-1);", "const blob = NO_OBJECT.test(oids[0]) ? null : oids[0];")] },
  { id: "m1722-the-names-are-asked-for-as-a-patch", mutant: "M1722", defect: "the second call of git asks for the patch again and not for the NUL separated list, so no name is read and a clean pointer at a path that the header quotes is refused as unreadable", killedBy: [NON_ASCII_ALLOWED], edits: [swap(PUSHNAMES, 'arg === "-p" ? ["-z", "--raw"] : [arg]', 'arg === "-p" ? ["-p"] : [arg]')] },
  { id: "m1723-a-list-that-does-not-fit-reads-as-a-commit-without-files", mutant: "M1723", defect: "a list that does not fit the patch is read as a commit that changes no file, so a push with a pointer that the list cannot name is allowed unread", killedBy: [LIST_DOES_NOT_FIT], edits: [swap(PUSHSCAN, "  return { ...read, parts: named ?? [], mismatch: named === null };", "  return { ...read, parts: named ?? [], mismatch: false };")] },
  { id: "m1724-an-overflow-of-the-list-is-not-counted", mutant: "M1724", defect: "a list of files over the cap is not counted as an overflow, so a push that is too large to scan is refused as one that cannot be read and the owner is sent to a scan that cannot read it either", killedBy: [LIST_TOO_LARGE], edits: [swap(PUSHSCAN, "overflow: patch.overflow || names.overflow", "overflow: patch.overflow")] },
  { id: "m1703-the-url-query-file-is-not-read", mutant: "M1703", defect: "the file behind curl --url-query name@file is not read before the scan, so a token in it goes out in the query of the request unscanned", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(TRANSFER, 'const URL_QUERY_FLAGS = ["--url-query", "--expand-url-query"];', "const URL_QUERY_FLAGS = [];")] },
  { id: "m1704-the-variable-file-is-not-read", mutant: "M1704", defect: "the file behind curl --variable name@file is not read before the scan, so a token in it goes out through the expanded option unscanned", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(TRANSFER, 'else if (command === "curl" && word === "--variable") paths.push(...variableFile(value));', ";")] },
  { id: "m1705-a-wget-body-file-prefix-is-not-read", mutant: "M1705", defect: "a wget body file named by a unique prefix such as --post-f=file is not read before the scan, so a token in it goes out unscanned", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(OPTION_NAMES, "option.name.startsWith(name)", "option.name === name")] },
  { id: "m1706-an-ambiguous-wget-prefix-is-a-body-file", mutant: "M1706", defect: "an ambiguous wget prefix such as --pos is read as a body file, so a file that wget never sends is judged as if it were sent", killedBy: [WGET_NOT_A_BODY_FILE], edits: [swap(OPTION_NAMES, " && name.length >= option.shortest.length", "")] },
  { id: "m1707-a-wget-body-file-in-the-next-word-is-not-read", mutant: "M1707", defect: "a wget body file given as the word after the option is not read before the scan, so a token in it goes out unscanned", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(TRANSFER, "const value = found[2] ?? words[(at += 1)];", "const value = found[2];")] },
  { id: "m1708-an-attached-curl-header-file-is-not-split", mutant: "M1708", defect: "the curl header option written with its file attached, -H@file, is not split into option and file, so the file is not read before the scan", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(CARRIER_FORMS, 'carry: "dFTKH",', 'carry: "dFTK",')] },
  { id: "m1709-a-git-message-prefix-is-no-message", mutant: "M1709", defect: "a prefix of --message or --file on git commit or git tag is read as no option, so the message or the file behind it is not scanned", killedBy: [GIT_MESSAGE_PREFIX], edits: [swap(PUSHRANGE, "Object.hasOwn(SOURCE_OF, long[1]) ? long[1] : gitLongOption(verb, long[1])", "Object.hasOwn(SOURCE_OF, long[1]) ? long[1] : null")] },
  { id: "m1710-the-git-verb-is-not-passed-to-the-message-reader", mutant: "M1710", defect: "the message reader is not told the verb, so it cannot resolve a prefix of --message or --file and reads the exact names only", killedBy: [GIT_MESSAGE_PREFIX], edits: [swap(OUTBOUND, "messageOperands(words, at + 1, verb)", "messageOperands(words, at + 1)")] },
];
