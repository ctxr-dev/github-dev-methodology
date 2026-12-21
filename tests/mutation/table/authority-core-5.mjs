const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const RAW_TOKENS = `${AUTHORITY}/raw-tokens.mjs`;
const PAIRS_TEST = "tests/authority/raw-tokens-pairs.test.mjs";
const HOOK_TEST = "tests/authority/unreadable-spellings-hook.test.mjs";
const UNRESOLVED_TEST = "tests/authority/decide-unresolved.test.mjs";
const BEHIND_DIRECTORY = "a locked pair is found behind every kind of directory";
const BEHIND_SPELLING = "a locked pair is found behind a directory in a quoted, split, escaped or capital spelling";
const NOT_FOUND = "a program that no lock covers with its verb is not found behind a directory or in another spelling";
const SCRIPT_TEXT = "a slash in script text is not read as a directory by the pair test of script text";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

export const rows = [
  {
    id: "m2960-the-pair-test-never-tests-the-text-without-directories",
    mutant: "M2960",
    defect: "the pair test of a raw text never looks at the text with the directory of each word dropped, so gh pr merge or git push behind /usr/bin/, ./ or ../bin/ in a call that cannot be read runs with no question",
    killedBy: [killer(PAIRS_TEST, BEHIND_DIRECTORY), killer(HOOK_TEST, "a call that cannot be read is held when it holds gh in quotes, with a backslash, with a path or in capitals"), killer(UNRESOLVED_TEST, "an unparsable call asks only when its raw text holds a word of a lock in any spelling")],
    edits: [swap(RAW_TOKENS, "holdsSegment(bare, segmentTest(patterns))", "holdsSegment(plain, segmentTest(patterns))")],
  },
  {
    id: "m2961-the-pair-test-drops-a-directory-only-up-to-its-first-slash",
    mutant: "M2961",
    defect: "a word loses its directory only up to the first slash, so the last directories stay in front of the program and gh pr merge behind /usr/bin/ or ../bin/ in a call that cannot be read runs with no question",
    killedBy: [killer(PAIRS_TEST, BEHIND_DIRECTORY)],
    edits: [swap(RAW_TOKENS, 'word.slice(word.lastIndexOf("/") + 1)', 'word.slice(word.indexOf("/") + 1)')],
  },
  {
    id: "m2962-only-the-first-word-of-a-text-loses-its-directory",
    mutant: "M2962",
    defect: "only the first word of a raw text loses its directory, so a locked program that follows another word behind a directory, as in echo $(/usr/bin/gh pr merge 5) or ls && ./git push origin feat/x, is not found in a call that cannot be read",
    killedBy: [killer(PAIRS_TEST, BEHIND_SPELLING)],
    edits: [swap(RAW_TOKENS, "const WORD_RUN = /[^\\s;&|()<>`]+/g;", "const WORD_RUN = /[^\\s;&|()<>`]+/;")],
  },
  {
    id: "m2963-a-path-in-a-raw-text-is-a-locked-pair",
    mutant: "M2963",
    defect: "the text without directories is read as a locked pair whenever it differs from the text with them, so any call that cannot be read and holds a path, such as ls /home/gh/pr/merge, asks on Claude and OMP and is denied on Codex",
    killedBy: [killer(PAIRS_TEST, NOT_FOUND)],
    edits: [swap(RAW_TOKENS, "(bare !== plain && holdsSegment(bare, segmentTest(patterns)))", "(bare !== plain || holdsSegment(bare, segmentTest(patterns)))")],
  },
  {
    id: "m2964-the-pair-test-of-script-text-drops-directories",
    mutant: "M2964",
    defect: "the pair test that script text and script files use also drops the directory of each word, so the slashes of a sed script such as s/echo hi/gh pr merge 12/ are read as directories, and a file that sed edits in place and the same call sources is judged as script text instead of as a file that cannot be read",
    killedBy: [killer(PAIRS_TEST, SCRIPT_TEXT), killer("tests/authority/written-in-place-hook.test.mjs", "a file that sed or perl edits in place and the same call sources or runs is held")],
    edits: [swap(RAW_TOKENS, "  return holdsSegment(text, test) || (plain !== text && holdsSegment(plain, test));\n", "  return holdsSegment(text, test) || (plain !== text && holdsSegment(plain, test)) || holdsSegment(withoutDirectories(plain), test);\n")],
  },
];
