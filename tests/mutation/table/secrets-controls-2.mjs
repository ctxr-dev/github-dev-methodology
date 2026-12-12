const SECRETS = "plugins/calmer/skills/calmer/scripts/core/secrets";
const PUSHNAMES = `${SECRETS}/pushnames.mjs`;
const PUSHSCAN = `${SECRETS}/pushscan.mjs`;
const PATHS_TEST = "tests/secrets/controls/push-paths.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const CONTROL_SHOWN = killer(PATHS_TEST, "R3-SE-4: a path with control characters is shown escaped, never as it is, in the lines of the scan");
const SYMLINK_REPLACED = killer(PATHS_TEST, "a pointer that replaces a symlink at the same path is read as the new file");
const LIST_DOES_NOT_FIT = killer(PATHS_TEST, "the names of the files are the ones git lists with NUL separators: a list that does not fit the patch is a push that cannot be read");
const LIST_TOO_LARGE = killer(PATHS_TEST, "a list of files longer than the cap is too large to check here and not a push that cannot be read");
const OWN_PATH = killer(PATHS_TEST, "R3-SE-3: the pointer");
const NON_ASCII_ALLOWED = killer(PATHS_TEST, "R3-SE-4: a clean pointer at a non-ASCII path is allowed with core.quotePath=true");
const MERGE_POINTER = killer(PATHS_TEST, "a merge that changes a pointer at a path with a space and a non-ASCII letter is read by the path of the merge");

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
];
