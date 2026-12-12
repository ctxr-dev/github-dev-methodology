const SECRETS = "plugins/calmer/skills/calmer/scripts/core/secrets";
const TRANSFER = `${SECRETS}/transfer-carriers.mjs`;
const OPTION_NAMES = `${SECRETS}/option-names.mjs`;
const CARRIER_FORMS = `${SECRETS}/carrier-forms.mjs`;
const PUSHRANGE = `${SECRETS}/pushrange.mjs`;
const OUTBOUND = `${SECRETS}/outbound.mjs`;
const FILES_TEST = "tests/secrets/controls/outbound-option-files.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const TOKEN_BEHIND_OPTION = killer(FILES_TEST, "a token in the file behind --url-query, --variable, -H @ or a wget body file is denied on every client");
const WGET_NOT_A_BODY_FILE = killer(FILES_TEST, "a wget output file or an ambiguous prefix is never read as a body file");
const GIT_MESSAGE_PREFIX = killer(FILES_TEST, "a token in a git commit or tag message given by a prefix of --message is denied, and a clean one is allowed");

export const rows = [
  { id: "m1703-the-url-query-file-is-not-read", mutant: "M1703", defect: "the file behind curl --url-query name@file is not read before the scan, so a token in it goes out in the query of the request unscanned", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(TRANSFER, 'const URL_QUERY_FLAGS = ["--url-query", "--expand-url-query"];', "const URL_QUERY_FLAGS = [];")] },
  { id: "m1704-the-variable-file-is-not-read", mutant: "M1704", defect: "the file behind curl --variable name@file is not read before the scan, so a token in it goes out through the expanded option unscanned", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(TRANSFER, 'else if (command === "curl" && word === "--variable") paths.push(...variableFile(value));', ";")] },
  { id: "m1705-a-wget-body-file-prefix-is-not-read", mutant: "M1705", defect: "a wget body file named by a unique prefix such as --post-f=file is not read before the scan, so a token in it goes out unscanned", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(OPTION_NAMES, "option.name.startsWith(name)", "option.name === name")] },
  { id: "m1706-an-ambiguous-wget-prefix-is-a-body-file", mutant: "M1706", defect: "an ambiguous wget prefix such as --pos is read as a body file, so a file that wget never sends is judged as if it were sent", killedBy: [WGET_NOT_A_BODY_FILE], edits: [swap(OPTION_NAMES, " && name.length >= option.shortest.length", "")] },
  { id: "m1707-a-wget-body-file-in-the-next-word-is-not-read", mutant: "M1707", defect: "a wget body file given as the word after the option is not read before the scan, so a token in it goes out unscanned", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(TRANSFER, "const value = found[2] ?? words[(at += 1)];", "const value = found[2];")] },
  { id: "m1708-an-attached-curl-header-file-is-not-split", mutant: "M1708", defect: "the curl header option written with its file attached, -H@file, is not split into option and file, so the file is not read before the scan", killedBy: [TOKEN_BEHIND_OPTION], edits: [swap(CARRIER_FORMS, 'carry: "dFTKH",', 'carry: "dFTK",')] },
  { id: "m1709-a-git-message-prefix-is-no-message", mutant: "M1709", defect: "a prefix of --message or --file on git commit or git tag is read as no option, so the message or the file behind it is not scanned", killedBy: [GIT_MESSAGE_PREFIX], edits: [swap(PUSHRANGE, "Object.hasOwn(SOURCE_OF, long[1]) ? long[1] : gitLongOption(verb, long[1])", "Object.hasOwn(SOURCE_OF, long[1]) ? long[1] : null")] },
  { id: "m1710-the-git-verb-is-not-passed-to-the-message-reader", mutant: "M1710", defect: "the message reader is not told the verb, so it cannot resolve a prefix of --message or --file and reads the exact names only", killedBy: [GIT_MESSAGE_PREFIX], edits: [swap(OUTBOUND, "messageOperands(words, at + 1, verb)", "messageOperands(words, at + 1)")] },
];
