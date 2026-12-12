const BUNDLE_FILE = "plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";
const BUNDLE_TEST = "tests/contribute/bundle.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const SPACED_LAST_SEGMENT = killer(BUNDLE_TEST, "R4: an unquoted path outside the home whose last segment holds a space is one path when a line number, a bracket or a file extension closes it");
const WORDS_STAY_READABLE = killer(BUNDLE_TEST, "R4: words after an unquoted path outside the home stay readable when nothing closes the path");
const FILE_URL_ONE_PATH = killer(BUNDLE_TEST, "M7: a file URL of a Node stack frame is one path, whether it sits under the home or not");
const FILE_URL_PERCENT_PATH = killer(BUNDLE_TEST, "M7: a file URL keeps a space as %20 and still counts as one path");
const QUOTED_PATH_ONE_TOKEN = killer(BUNDLE_TEST, "M7: a quoted path with a space is one path, under the home or not");
const UNQUOTED_SPACES = killer(BUNDLE_TEST, "M7: an unquoted path under the home may hold spaces in any segment");
const WORDS_AROUND_PATH = killer(BUNDLE_TEST, "M7: words around a path stay readable and a plain path still gives one marker");
const LINE_CLOSER = "(?=(?::\\\\d+)+(?!\\\\w)|\\\\))";
const EXTENSION_CLOSER = "(?=[ \\\\t]*$|[:,;][ \\\\t])";

export const rows = [
  { id: "m2057-a-file-url-is-kept-before-the-path-scrub", mutant: "M2057", defect: "the bundle keeps the file:// part of a Node stack frame before the scrub, so the path that follows it is not read as a path and the folders of the user stay in the failing output", killedBy: [FILE_URL_ONE_PATH, FILE_URL_PERCENT_PATH], edits: [swap(BUNDLE_FILE, "text.replace(FILE_URL, \"\")", "text")] },
  { id: "m2058-a-quoted-path-with-a-space-is-cut-at-the-space", mutant: "M2058", defect: "a quoted path with a space is not read as one token, so the part after the space stays in the failing output", killedBy: [QUOTED_PATH_ONE_TOKEN], edits: [swap(BUNDLE_FILE, "text.replace(QUOTED_PATH, \"$1<path>$1\").replace(HOME_PATH", "text.replace(HOME_PATH")] },
  { id: "m2059-a-home-path-stops-at-the-first-space", mutant: "M2059", defect: "a path under the home that is not quoted ends at its first space in a file name, so the rest of the name stays in the failing output", killedBy: [UNQUOTED_SPACES], edits: [swap(BUNDLE_FILE, ".replace(HOME_PATH, \"<path>\")", "")] },
  { id: "m2060-a-folder-name-with-a-space-ends-the-path", mutant: "M2060", defect: "a folder name with a space inside an unquoted path outside the home ends the path at the space, so the rest of the path stays in the failing output", killedBy: [UNQUOTED_SPACES], edits: [swap(BUNDLE_FILE, "(?:${NAME_WORD}(?: ${NAME_WORD})*\\\\/)+", "(?:${NAME_WORD}\\\\/)+")] },
  { id: "m2061-a-path-takes-the-words-that-follow-it", mutant: "M2061", defect: "an unquoted path outside the home takes the words that follow it in the same line, so the failing output loses the sentence around a path", killedBy: [WORDS_AROUND_PATH], edits: [swap(BUNDLE_FILE, "(?: ${NAME_WORD})*\\\\/)+", "(?: [\\\\w.@+=,%/-]+)*\\\\/)+")] },
  { id: "m2062-a-line-number-does-not-close-a-spaced-last-segment", mutant: "M2062", defect: "a path outside the home that holds a space in its last segment and is followed by a line number ends at the space, so the rest of the file name stays in the failing output", killedBy: [SPACED_LAST_SEGMENT], edits: [swap(BUNDLE_FILE, LINE_CLOSER, "(?=\\\\))")] },
  { id: "m2063-a-bracket-does-not-close-a-spaced-last-segment", mutant: "M2063", defect: "a path outside the home that holds a space in its last segment and is followed by a closing bracket ends at the space, so the rest of the file name stays in the failing output", killedBy: [SPACED_LAST_SEGMENT], edits: [swap(BUNDLE_FILE, LINE_CLOSER, "(?=(?::\\\\d+)+(?!\\\\w))")] },
  { id: "m2064-a-line-end-does-not-close-a-spaced-file-name", mutant: "M2064", defect: "a path outside the home whose last segment is a file name with a space and an extension ends at the space when the line ends after it, so the rest of the file name stays in the failing output", killedBy: [SPACED_LAST_SEGMENT], edits: [swap(BUNDLE_FILE, EXTENSION_CLOSER, "(?=[:,;][ \\\\t])")] },
  { id: "m2065-a-colon-does-not-close-a-spaced-file-name", mutant: "M2065", defect: "a path outside the home whose last segment is a file name with a space and an extension ends at the space when a colon follows it, so the rest of the file name stays in the failing output", killedBy: [SPACED_LAST_SEGMENT], edits: [swap(BUNDLE_FILE, EXTENSION_CLOSER, "(?=[ \\\\t]*$)")] },
  { id: "m2066-a-line-end-closes-any-words-after-a-path", mutant: "M2066", defect: "a path outside the home takes every word up to the end of the line, so the failing output loses the words that follow a path", killedBy: [WORDS_STAY_READABLE], edits: [swap(BUNDLE_FILE, LINE_CLOSER, "(?=(?::\\\\d+)+(?!\\\\w)|\\\\)|[ \\\\t]*$)")] },
  { id: "m2067-any-word-counts-as-a-file-name", mutant: "M2067", defect: "a path outside the home takes the last word of a line even when it holds no file extension, so the failing output loses the words that follow a path", killedBy: [WORDS_STAY_READABLE], edits: [swap(BUNDLE_FILE, "(?:\\\\.${PLAIN_WORD})+(?=[ \\\\t]*$", "(?:\\\\.${PLAIN_WORD})*(?=[ \\\\t]*$")] },
  { id: "m2068-the-line-end-reads-only-the-end-of-the-text", mutant: "M2068", defect: "the path scrub reads the end of a line as the end of the whole text, so a spaced file name at the end of a line that is not the last line keeps its tail in the failing output", killedBy: [SPACED_LAST_SEGMENT], edits: [swap(BUNDLE_FILE, '})?`, "gm");', '})?`, "g");')] },
];
