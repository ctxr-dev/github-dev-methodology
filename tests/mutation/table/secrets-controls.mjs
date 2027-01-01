const SECRETS = "plugins/calmer/skills/calmer/scripts/core/secrets";
const COMMAND = "plugins/calmer/skills/calmer/scripts/commands/secrets.mjs";
const SHARD = "plugins/calmer/skills/calmer/assets/data/secrets/shards/1-01.jsonl";
const PUSHSCAN = `${SECRETS}/pushscan.mjs`;
const PUSHRANGE = `${SECRETS}/pushrange.mjs`;
const SCANRECORD = `${SECRETS}/scanrecord.mjs`;
const OUTBOUND = `${SECRETS}/outbound.mjs`;
const TOOLRESULT = `${SECRETS}/toolresult.mjs`;
const ALLOW = `${SECRETS}/allow.mjs`;
const EXEC = "plugins/calmer/skills/calmer/scripts/core/exec.mjs";
const ENGINES_TEST = "tests/secrets/controls/push-engines.test.mjs";
const INVOCATION = `${SECRETS}/transfer-carriers.mjs`;
const ENCODED = `${SECRETS}/carrier-forms.mjs`;
const R2_FORMS_TEST = "tests/secrets/controls/outbound-r2-forms.test.mjs";
const PROGRAM_NAME = String.raw`word.replace(/^=(?![=(])/, "").replace(/^.*[/\\]/, "").toLowerCase()`;

const DATA_TEST = "tests/repo-rules/secrets-data.test.mjs";
const REDOS_TEST = "tests/secrets/controls/dataset-redos.test.mjs";
const FLOORS_TEST = "tests/secrets/floors.test.mjs";
const ALLOWLIST_TEST = "tests/secrets/allowlist.test.mjs";
const COMMAND_TEST = "tests/secrets/controls/secrets-command.test.mjs";
const PUSHSCAN_TEST = "tests/secrets/pushscan.test.mjs";
const MERGE_TEST = "tests/secrets/controls/push-merge.test.mjs";
const UNREADABLE_TEST = "tests/secrets/controls/push-unreadable.test.mjs";
const EPOCH_TEST = "tests/secrets/controls/push-epoch.test.mjs";
const REMOTE_TEST = "tests/secrets/controls/push-remote-status.test.mjs";
const SCANRECORD_TEST = "tests/secrets/scanrecord.test.mjs";
const OUTBOUND_TEST = "tests/secrets/outbound.test.mjs";
const TOOLRESULT_TEST = "tests/secrets/toolresult.test.mjs";
const RESULT_KEY_TEST = "tests/secrets/controls/result-key.test.mjs";
const RESULT_KEY_SPAN_TEST = "tests/secrets/controls/result-key-span.test.mjs";

const ROUTES_TEST = "tests/secrets/controls/outbound-routes.test.mjs";
const SHALLOW_TEST = "tests/secrets/controls/push-unreadable-cases.test.mjs";
const PUSH_FORMS_TEST = "tests/secrets/controls/push-forms.test.mjs";
const MATCHING_TEST = "tests/secrets/controls/push-matching-refspec.test.mjs";
const TARGETS_TEST = "tests/secrets/controls/push-targets.test.mjs";
const SEND_PACK_TEST = "tests/secrets/controls/push-send-pack.test.mjs";
const STATUS_TEST = "tests/secrets/status.test.mjs";
const INDEX_TEST = "tests/secrets/core/index.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const SWEEP = `${SECRETS}/gh-sweep.mjs`;
const GH_UNLISTED_HOOK = "tests/secrets/controls/send-gh-unlisted-hook.test.mjs";
const GH_SWEEP_SECRET = killer(GH_UNLISTED_HOOK, "a seeded token in the text or in a file of a gh call no send row lists is denied as a secret on Claude and Codex");
const GH_SWEEP_STDIN = killer(GH_UNLISTED_HOOK, "a body read from standard input or an unreadable file of a gh call no row lists asks as an unresolved carrier");
const PROGRAM_FORMS = killer(R2_FORMS_TEST, "R2-SE-1: a program written by its path or in another case is still scanned");
const GH_FLAG_ORDER = killer(R2_FORMS_TEST, "R2-SE-2: a flag before the group or between the group and the verb does not hide the verb");
const REPO_CREATE_PUSH = killer(R2_FORMS_TEST, "R2-SE-4: gh repo create --push is refused with the plain-push reason and the other forms are not");
const ENCODED_CONTENT = killer(R2_FORMS_TEST, "R2-SE-6: base64 content fields are decoded after the file or the form value is read");
const MATCHING_COLON = killer(MATCHING_TEST, "the command-line matching refspec : reads the commits of every local branch");
const MATCHING_PLUS_COLON = killer(MATCHING_TEST, "the command-line matching refspec +: reads the commits of every local branch");
const MATCHING_TO_URL = killer(MATCHING_TEST, "a matching refspec reads the branches of a push to a URL and of a push in a detached state");
const FOREIGN_TARGET = killer(TARGETS_TEST, "a target that is no configured remote is a URL and reads everything the pushed refs reach");
const SEND_PACK_PARSED = killer(SEND_PACK_TEST, "send-pack names its destination and its refs after the verb, like a push");
const SEND_PACK_MATCHING = killer(SEND_PACK_TEST, "send-pack with no refs sends the matching branches, never the push configuration");
const SEND_PACK_DENIED = killer(SEND_PACK_TEST, "a send-pack of a branch that holds a secret is denied in every form");
const FORK_IDS_TEST = "tests/secrets/controls/fork-url-ids.test.mjs";
const ONE_IDENTITY_PER_REPOSITORY = killer(FORK_IDS_TEST, "one repository has one identity whatever the case of its owner and name");
const FORK_ENTRIES_ONLY = killer(FORK_IDS_TEST, "the fork identities are those of the remote named fork in the record of the repository asked for, and of no other remote or repository");
const NO_KEY_NO_TRUST = killer(FORK_IDS_TEST, "without a key no record can be trusted, so no identity is held");
const FORGED_ENTRY_SKIPPED = killer(FORK_IDS_TEST, "an entry whose MAC does not hold is not trusted");
const LOWERED_IDENTITY = "{ owner: parts[0].toLowerCase(), repo: parts[1].toLowerCase() }";
const FORK_NAME_FILTER = "entry?.name === FORK_REMOTE && ";
const FORK_TRUST_CHECK = " && entryTrusted(key, repo, entry)";

const DATASET_LOADS = killer(DATA_TEST, "loading the shipped dataset reads only files under assets/data/secrets");
const STATUS_PASSES = killer(STATUS_TEST, "the contract passes on a manifest that equals the data");
const DEFAULT_MASKS = killer(INDEX_TEST, "the default masker masks with the shipped dataset and clears a send of clean text");
const OWN_EXAMPLES = killer(FLOORS_TEST, "every rule of the dataset hits its own examples in its profile unless its own value filters reject the example");
const NO_REDOS = killer(REDOS_TEST, "no regex of the shipped dataset hangs on the sweep inputs");
const NEEDS_TERMINAL = killer(COMMAND_TEST, "allow refuses without a terminal, under a client, and for an unknown or push-record id");
const NO_PLAIN_VALUE = killer(ALLOWLIST_TEST, "a block record holds the salted HMAC and never the value");
const TEXT_FILES = killer(PUSHSCAN_TEST, "a token in a -diff file, in a NUL file, in CRLF text and in the first commit of a bare-URL push is found");
const UNREADABLE_SHALLOW = killer(PUSHSCAN_TEST, "an unknown id, another repository and a shallow push are refused or denied");
const UNREADABLE_READS = killer(UNREADABLE_TEST, "a push whose range, diff or message read fails or is stopped is denied as unreadable and never read as clean");
const EPOCH_PARTS = killer(EPOCH_TEST, "the epoch of a push is made of the plugin version, the digest of the secrets tree, the dataset, the exact values and the allowlist");
const REMOTE_STATUS = killer(REMOTE_TEST, "a named remote that is not recorded is read with the bare-URL range, and a recorded one only for what it lacks");
const MERGE_BINARY = killer(MERGE_TEST, "a binary file that a merge commit changes is denied on the push and read again by scan by id");
const TREE_EPOCH = killer(SCANRECORD_TEST, "the epoch changes with an edit anywhere under core/secrets and ignores the folder");
const CARRIER_FORMS = `${SECRETS}/carrier-forms.mjs`;
const FORMS_TEST = "tests/secrets/controls/outbound-carrier-forms.test.mjs";
const ATTACHED_TEXT = killer(FORMS_TEST, "F4: an attached text flag carries its text, so a token in -mTEXT, -bTEXT or -b=TEXT is denied on every client and clean text is not stopped");
const ATTACHED_FILE = killer(FORMS_TEST, "F4: an attached file flag is read like its separate form: -Ffile, -F=file, --file=file and -fbody=TEXT");
const DOCTOR_SECRETS = "plugins/calmer/skills/calmer/scripts/core/doctor-checks/secrets-controls.mjs";
const UNKNOWN_TEST = "tests/secrets/controls/unknown-shape-record.test.mjs";
const KEEPS_RECORDS = killer(UNKNOWN_TEST, "F038: every unknown result adds to the count, and the file keeps the latest 50 records");
const KEEPS_KEYS = killer(UNKNOWN_TEST, "F038: a record keeps at most 50 key names");
const LISTS_CLIENTS = killer(UNKNOWN_TEST, "F038: countUnknownShapes lists the clients that have records in a fixed order and leaves out the others");
const DOCTOR_COUNTS = killer("tests/secrets/controls/doctor.test.mjs", "F038: the Secrets line counts the results of an unknown shape per client, in the approved wording, and stays ok");
const TRANSFER_FILES = killer(FORMS_TEST, "F5: curl and wget file operands are read before the scan: -d@file, -F f=@file, -F f=<file, -T, --upload-file, --post-file and --body-file");
const TRANSFER_OUTSIDE = killer(FORMS_TEST, "C147: the new file forms are denied when the real path is outside the repository, through a symlink too, and read when it points inside");
const UTF16_FILE = killer(FORMS_TEST, "CAND-C: a UTF-16 file with a byte-order mark is decoded and scanned, and a file full of NULs without one asks");
const ATTACHED_SPLIT = "      return { parts: [...head, `-${letter}`, rest.startsWith(\"=\") ? rest.slice(1) : rest], takes: false };\n";
const TRANSFER_READ = "  const lenient = leniently(words, forced);\n  for (const found of carrierPaths(words, { forced, lenient, ctx, expand: (text) => expand(text, ctx.env).text })) {\n    if (found.hold === undefined) addFile(out, found.path, ctx, false, !lenient, lenient);\n    else out.unresolved.push(found.hold);\n  }\n";
const UTF16_LE_READ = "  if (hasMark(bytes, UTF16_LE)) return { text: withoutNuls(utf16Body(bytes).toString(\"utf16le\")) };\n";
const TRANSFER_CARRIERS = `${SECRETS}/transfer-carriers.mjs`;
const TRANSFER_TEST = "tests/secrets/controls/outbound-transfer.test.mjs";
const TRANSFER_DENIED = killer(TRANSFER_TEST, "a token in a local source of scp or rsync, in a curl config file or in a gist or release operand is denied, and the reason holds no secret");
const TRANSFER_ASKED = killer(TRANSFER_TEST, "a directory, a glob, standard input and a file that cannot be read ask with the unresolved-carrier reason, and deny on Codex");
const SCP_RSYNC_READ = '  if (command === "scp" || command === "rsync") return uploadedSources(words);\n';
const CURL_CONFIG_PATHS = 'curl: ["-T", "--upload-file", "-K", "--config"]';
const GIST_OPERANDS = '  if (sub === "gist") return verb === "create" ? operands : operands.slice(1);\n';
const RELEASE_OPERANDS = '  if (sub === "release" && verb !== "edit") return operands.slice(1).map(withoutLabel);\n';
const NEW_ALIAS = 'const GH_VERB_ALIASES = new Map([["new", "create"]]);';
const CLOSING_TEXT = killer(OUTBOUND_TEST, "close, reopen and merge text is extracted and scanned: a token in it is denied");
const CLOSING_EXTRA = killer(OUTBOUND_TEST, "close, reopen and merge text reaches the extra check, so the private-strings check runs on it");
const SEND_VERBS = 'export const GH_SENDS = { pr: ["create", "comment", "edit", "review", "close", "reopen", "merge"], issue: ["create", "comment", "edit", "close", "reopen"], release: ["create", "edit", "upload"], gist: ["create", "edit"] };';
const CLOSING_FLAGS = '  const closing = CLOSING_VERBS.has(verb) ? ["-c", "--comment"] : [];';
const MERGE_SUBJECT = '  pr: { text: ["--subject"], file: [], value: [] },';
const CLOSING_SPEC = "  if (CLOSING_VERBS.has(verb)) return SPECS.ghClose;\n";
const MERGE_BOOLS = 'ghMerge: { carry: "bntF", bool: "dewcsmr",';
const PART_EPOCH = killer(SCANRECORD_TEST, "each part of the epoch changes it, in any engine order");
const CHANGED_URL = killer(SCANRECORD_TEST, "a changed URL, a missing entry and a bad MAC get the bare-URL rule");
const SEEDED_RESULT = killer(TOOLRESULT_TEST, "a seeded token in any string is masked while keys, other values and array lengths stay");
const UNKNOWN_SHAPE = killer(TOOLRESULT_TEST, "an unknown shape is masked everywhere and recorded by masked key names only");
const KEYED_LEAF = killer(RESULT_KEY_TEST, "a leaf is scanned together with its key");
const KEY_REACHES_VALUE = killer(RESULT_KEY_SPAN_TEST, "a rule that matches from inside the key never leaves the value unmasked");
const KEY_REACHES_LONG_VALUE = killer(RESULT_KEY_SPAN_TEST, "a value longer than one chunk is masked as a whole when a rule reaches it from inside the key");
const KEY_ONLY_HIT = killer(RESULT_KEY_SPAN_TEST, "a hit that stays inside the key leaves the clean value next to it as it is");
const FILE_OPERAND = killer(OUTBOUND_TEST, "a file operand is read under 1 MB and a larger one is denied as too large");
const FILE_OPERAND_ROUTES = killer(ROUTES_TEST, "C107 and C164: file operands of release and gist commands are class-1 sends and a seeded token is denied");
const DECIDING_FIELD = killer(OUTBOUND_TEST, "an unreadable gh api query or deciding field is denied and names no part of the query");

const GLOB_AND_ARCHIVE = killer(ROUTES_TEST, "C164: a glob operand and a file that starts with an archive signature are an unresolved carrier, also when the archive holds only .env");
const SCAN_SHALLOW = killer(SHALLOW_TEST, "C85: a clone made with --depth 1 whose push range holds the boundary commit is denied and its scan clears nothing");

const DIFF_LINE = 'const DIFF = ["diff-tree", "-r", "-p", "--root", "-c", "--no-renames", "--no-ext-diff", "--no-textconv", "--text"];';
const RANGE_READ = "  if (found.status !== 0) return { ok: false, commits: [] };";
const SHALLOW_FLAG = "    shallow: range.shallow === true,";
const SHALLOW_GUARD = "  if (!resolved.ok || resolved.shallow) return refuse(deps, resolved, \"pushUnreadable\", now);";
const DIFF_STATUS = "    if (read.status !== 0 || read.stopped || read.mismatch) return { ...outcome, unreadable: true };";
const MESSAGE_STATUS = "    if (message.status !== 0 || message.stopped) return { ...outcome, unreadable: true };";
const MERGE_GATE = "      if (part.combined && part.binary) {";
const BINARY_MARK = "      if (/^Binary files(?: .*)? differ$/.test(text)) part.binary = true;";
const TREE_DIGEST = "    treeDigest: secretsTreeDigest(),";
const SUBFOLDER = "    if (entry.isDirectory()) found.push(...filesUnder(full, list));";
const EPOCH_DIGEST = "  return digestOf([version, treeDigest, datasetDigest ?? \"\", exactDigest, allowDigest, sorted(engines)]);";
const URL_COMPARE = "  return entry.urlId === urlId ? \"known\" : \"changed\";";
const KNOWN_REMOTE = "  const known = resolved.target.kind !== \"named\" || remoteStatus({ home: deps.home, atomic: deps.atomic, key, repo: deps.repo, name: resolved.remote, urlId: resolved.urlIdentity }) === \"known\";";
const BLOCK_WRITE = "{ v: ON_DISK_VERSION, id, rule: hit.rule, repo: hit.repo, file: hit.file, salt, mac, preview: hit.preview, at }";
const TERMINAL_GUARD = "  if (!isTerminal) return refusal(\"calmer: secrets allow needs a terminal on standard input and output\");";
const WALK_OBJECT = "  return walkObject(value, ctx);";
const KEY_PREFIX = "  const prefix = key === null ? \"\" : `${key}: `;";
const UNKNOWN_KEY = "    if (!KNOWN_KEYS.has(name)) ctx.unknownKeys.add(shown);";
const VALUE_REACHED = "  if (await reachesValue(keyed, prefix.length, ctx)) return genericToken(text.length);";
const VALUE_OVERLAP = "hits.some((hit) => hit.end > prefixLength)";
const FILE_OPERANDS = "for (const path of ghFileOperands(sub, verb, operands))";
const ARCHIVE_CHECK = "  if (SIGNATURES.some((signature) => signature.every((byte, at) => bytes[at] === byte))) return { unresolved: \"a compressed file\" };\n";
const DECIDING_SET = "const DECIDING = new Set([\"query\", \"event\", \"enforcement\"]);";
const DECIDING_DENY = "    if (send.deciding) return answer(\"deny\", texts.decidingField, ctx);";

const EVIL_RULE = '{"id":"x/evil","source":"betterleaks","tier":1,"literals":["evil_"],"regex":"(a+)+@@@","flags":"","examples":[["evil_","SEEDaaaa"]],"prefix":"evil_"}\n';
const FIRST_RULE = '{"id":"betterleaks/1password-secret-key",';
const FIRST_LITERALS = '"literals":["A3-"],"regex":"\\\\bA3-[A-Z0-9]{6}-';
const FIRST_ID = '"id":"betterleaks/1password-secret-key"';

const TAGS_TEST = "tests/secrets/controls/push-tags.test.mjs";
const TAG_MESSAGE_READ = killer(TAGS_TEST, "the hit of a tag message is saved under its own file label and no value");
const TAG_OF_TAG = killer(TAGS_TEST, "the secret of the inner tag of a tag of a tag is found when the outer tag is pushed");
const TAG_CAP = killer(TAGS_TEST, "a chain of tags deeper than the cap is denied as unreadable");
const TAG_RECORD = killer(TAGS_TEST, "a cleared record of a push of the commit does not clear a push of an annotated tag at that commit");
const FOLLOW_FLAG = killer(TAGS_TEST, "a push by --follow-tags reads the message of an annotated tag and is denied with the reason of a commit message");

const PUSHLFS = `${SECRETS}/pushlfs.mjs`;
const LFS_TEST = "tests/secrets/controls/push-lfs.test.mjs";
const LFS_SCANNED = killer(LFS_TEST, "R2-SE-5: a pushed LFS pointer is scanned through its local object and a secret in it is denied");
const LFS_MISSING = killer(LFS_TEST, "R2-SE-5: a pointer whose local object is missing is denied as unreadable");
const LFS_TOO_LARGE = killer(LFS_TEST, "R2-SE-5: a pointer whose local object is over 10 MB is denied as too large");
const LFS_STORAGE = killer(LFS_TEST, "R2-SE-5: lfs.storage moves the store and a relative value is read from the git folder");
const LFS_WORKTREE = killer(LFS_TEST, "R2-SE-5: the pointer works from a linked worktree because the store is in the common git folder");
const LFS_LOOK_ALIKE = killer(LFS_TEST, "R2-SE-5: text that only looks like a pointer, or an oid line in prose, needs no object");

const ENGINE = `${SECRETS}/engine.mjs`;
const CHUNK_HOLD_TEST = "tests/secrets/controls/chunk-hold.test.mjs";
const VALUE_FILTERS_TEST = "tests/secrets/core/value-filters.test.mjs";
const PEM_PLACEHOLDER_CHUNK = killer(CHUNK_HOLD_TEST, "a PEM block whose body holds fake across a chunk boundary leaves nothing in clear");
const PEM_PLACEHOLDER_HIT = killer(VALUE_FILTERS_TEST, "a PEM block whose body holds a placeholder word is a hit over the whole body");
const FILTERED_RULES_KEPT = killer(VALUE_FILTERS_TEST, "a core rule that declares a filter, an anchored rule and a contextual rule still drop a placeholder");
const PEM_BLOCK_CHUNK = killer(CHUNK_HOLD_TEST, "a PEM block across a chunk boundary leaves nothing in clear");
const WIDE_TOKEN_CHUNK = killer(CHUNK_HOLD_TEST, "a 14035-character wide-window token across a chunk boundary leaves nothing in clear");

export const rows = [
  { id: "m2-shard-byte-flipped", mutant: "M2", defect: "one byte of the shipped dataset is flipped", killedBy: [DATASET_LOADS, STATUS_PASSES], edits: [swap(SHARD, FIRST_ID, '"id":"github/pat-classiC"')] },
  { id: "m2-shard-deleted", mutant: "M2", defect: "the shipped shard file is deleted", killedBy: [DATASET_LOADS, DEFAULT_MASKS], edits: [{ file: SHARD, remove: true }] },

  { id: "m6-catastrophic-regex-added", mutant: "M6", defect: "a catastrophic regex is added to the shipped dataset", killedBy: [NO_REDOS], edits: [swap(SHARD, FIRST_RULE, `${EVIL_RULE}${FIRST_RULE}`)] },

  { id: "m7-rule-literal-removed", mutant: "M7", defect: "the literal of the first rule is removed, so the rule can never fire", killedBy: [OWN_EXAMPLES], edits: [swap(SHARD, FIRST_LITERALS, FIRST_LITERALS.replace('["A3-"]', "[]"))] },

  { id: "m8-allow-works-without-a-terminal", mutant: "M8", defect: "secrets allow works without a terminal", killedBy: [NEEDS_TERMINAL], edits: [swap(COMMAND, TERMINAL_GUARD, TERMINAL_GUARD.replace("!isTerminal", "isTerminal === undefined"))] },
  { id: "m8-allowlist-stores-the-plain-value", mutant: "M8", defect: "the block record stores the plain value next to its MAC", killedBy: [NO_PLAIN_VALUE], edits: [swap(ALLOW, BLOCK_WRITE, BLOCK_WRITE.replace("mac,", "mac, value: hit.value,"))] },

  { id: "m13-push-diff-drops-text", mutant: "M13", defect: "the diff command of the push scan drops --text, so a -diff or NUL file reads as binary", killedBy: [TEXT_FILES], edits: [swap(PUSHSCAN, DIFF_LINE, DIFF_LINE.replace(', "--text"', ""))] },

  { id: "m15-epoch-tree-digest-is-a-constant", mutant: "M15", defect: "the tree part of the scan epoch is a typed constant", killedBy: [EPOCH_PARTS], edits: [swap(PUSHSCAN, TREE_DIGEST, '    treeDigest: "constant",')] },
  { id: "m15-epoch-tree-digest-skips-subfolders", mutant: "M15", defect: "the tree digest leaves out every file in a subfolder of core/secrets", killedBy: [TREE_EPOCH], edits: [swap(SCANRECORD, SUBFOLDER, "    if (entry.isDirectory()) continue;")] },
  { id: "m15-epoch-leaves-out-the-dataset-digest", mutant: "M15", defect: "the scan epoch leaves out the dataset digest of the loader", killedBy: [PART_EPOCH], edits: [swap(SCANRECORD, EPOCH_DIGEST, EPOCH_DIGEST.replace('datasetDigest ?? "", ', ""))] },
  { id: "m15-epoch-is-a-constant", mutant: "M15", defect: "the scan epoch is a typed constant", killedBy: [PART_EPOCH], edits: [swap(SCANRECORD, EPOCH_DIGEST, '  return "constant";')] },

  { id: "m17-range-failure-is-a-clean-read", mutant: "M17", defect: "a non-zero exit of git rev-list reads as an empty range", killedBy: [UNREADABLE_READS], edits: [swap(PUSHRANGE, RANGE_READ, "  if (found.status !== 0) return { ok: true, commits: [], shallow: false };")] },
  { id: "m17-shallow-boundary-is-clean", mutant: "M17", defect: "a commit on the shallow boundary does not mark the range as shallow", killedBy: [UNREADABLE_SHALLOW], edits: [swap(PUSHRANGE, SHALLOW_FLAG, "    shallow: false,")] },
  { id: "m17-shallow-range-is-scanned", mutant: "M17", defect: "the push check scans a shallow range instead of refusing it", killedBy: [UNREADABLE_SHALLOW], edits: [swap(PUSHSCAN, SHALLOW_GUARD, SHALLOW_GUARD.replace(" || resolved.shallow", ""))] },
  { id: "m17-diff-tree-exit-is-clean", mutant: "M17", defect: "a non-zero exit of git diff-tree reads as a clean commit", killedBy: [UNREADABLE_READS], edits: [swap(PUSHSCAN, DIFF_STATUS, "    if (read.stopped || read.mismatch) return { ...outcome, unreadable: true };")] },
  { id: "m17-killed-git-is-clean", mutant: "M17", defect: "a git diff-tree that is stopped before its end reads as a clean commit", killedBy: [UNREADABLE_READS], edits: [swap(PUSHSCAN, DIFF_STATUS, "    if (read.status !== 0 || read.mismatch) return { ...outcome, unreadable: true };")] },
  { id: "m17-message-read-failure-is-clean", mutant: "M17", defect: "a failed read of the commit message reads as a clean message", killedBy: [UNREADABLE_READS], edits: [swap(PUSHSCAN, MESSAGE_STATUS, "    if (message.stopped) return { ...outcome, unreadable: true };")] },

  { id: "m18-combined-binary-part-is-no-content", mutant: "M18", defect: "a combined part that prints Binary files differ is taken as no content", killedBy: [MERGE_BINARY], edits: [swap(PUSHSCAN, MERGE_GATE, "      if (false) {")] },
  { id: "m18-binary-line-is-not-noticed", mutant: "M18", defect: "the reader does not notice the Binary files differ line", killedBy: [MERGE_BINARY], edits: [swap(PUSHSCAN, BINARY_MARK, "      if (false) part.binary = true;")] },

  { id: "m22-result-objects-are-not-walked", mutant: "M22", defect: "result masking handles only the top-level string and returns every object as it is", killedBy: [SEEDED_RESULT], edits: [swap(TOOLRESULT, WALK_OBJECT, "  return value;")] },
  { id: "m22-unknown-shape-is-dropped", mutant: "M22", defect: "a key that the walker does not know is dropped from the result and not masked", killedBy: [UNKNOWN_SHAPE], edits: [swap(TOOLRESULT, "    out[uniqueName(out, shown)] = await walk(item, ctx, name);", "    if (KNOWN_KEYS.has(name)) out[uniqueName(out, shown)] = await walk(item, ctx, name);")] },

  { id: "m32-url-change-is-not-noticed", mutant: "M32", defect: "the URL-change check compares no stored identity of the remote", killedBy: [CHANGED_URL], edits: [swap(SCANRECORD, URL_COMPARE, '  return "known";')] },
  { id: "m32-known-remote-skips-the-status", mutant: "M32", defect: "a named remote is always known, so the bare-URL widening never runs", killedBy: [REMOTE_STATUS], edits: [swap(PUSHSCAN, KNOWN_REMOTE, "  const known = true;")] },

  { id: "m34-release-file-operand-is-not-read", mutant: "M34", defect: "a file operand of gh release create or gh gist create is not read", killedBy: [FILE_OPERAND, FILE_OPERAND_ROUTES], edits: [swap(OUTBOUND, FILE_OPERANDS, "for (const path of [])")] },
  { id: "m34-archive-passes-as-clean", mutant: "M34", defect: "an archive that a send names is read as text and passes as clean", killedBy: [GLOB_AND_ARCHIVE], edits: [swap(OUTBOUND, ARCHIVE_CHECK, "")] },

  { id: "m43-result-leaf-is-scanned-without-its-key", mutant: "M43", defect: "a result leaf is scanned without its key", killedBy: [KEYED_LEAF], edits: [swap(TOOLRESULT, KEY_PREFIX, '  const prefix = "";')] },
  { id: "m43-key-names-are-recorded-as-they-are", mutant: "M43", defect: "an unknown key name is recorded as it is and not as its masked form", killedBy: [UNKNOWN_SHAPE], edits: [swap(TOOLRESULT, UNKNOWN_KEY, "    if (!KNOWN_KEYS.has(name)) ctx.unknownKeys.add(name);")] },

  { id: "m77-unreadable-query-is-not-deciding", mutant: "M77", defect: "a gh api call with a query that cannot be read is classified as an ordinary write", killedBy: [DECIDING_FIELD], edits: [swap(OUTBOUND, DECIDING_SET, 'const DECIDING = new Set(["event", "enforcement"]);')] },
  { id: "m77-unreadable-query-is-asked", mutant: "M77", defect: "a gh api call with a query that cannot be read is asked and not denied", killedBy: [DECIDING_FIELD], edits: [swap(OUTBOUND, DECIDING_DENY, '    if (send.deciding) return answer("ask", texts.decidingField, ctx);')] },

  { id: "m86-unreadable-event-is-not-deciding", mutant: "M86", defect: "a gh api write whose event cannot be read is classified as an ordinary write", killedBy: [DECIDING_FIELD], edits: [swap(OUTBOUND, DECIDING_SET, 'const DECIDING = new Set(["query", "enforcement"]);')] },
  { id: "m86-unreadable-enforcement-is-not-deciding", mutant: "M86", defect: "a gh api write whose enforcement cannot be read is classified as an ordinary write", killedBy: [DECIDING_FIELD], edits: [swap(OUTBOUND, DECIDING_SET, 'const DECIDING = new Set(["query", "event"]);')] },
  { id: "m1290-program-path-is-not-stripped", mutant: "M1290", defect: "a program given by its path is not matched by its name, so a send through /usr/bin/curl or /opt/homebrew/bin/gh skips the scan", killedBy: [PROGRAM_FORMS], edits: [swap(INVOCATION, PROGRAM_NAME, String.raw`word.replace(/^=(?![=(])/, "").toLowerCase()`)] },
  { id: "m1291-program-case-is-not-folded", mutant: "M1291", defect: "a program written in another case is not matched, so CURL or GH skips the scan on a case-insensitive disk", killedBy: [PROGRAM_FORMS], edits: [swap(INVOCATION, PROGRAM_NAME, String.raw`word.replace(/^=(?![=(])/, "").replace(/^.*[/\\]/, "")`)] },
  { id: "m1292-a-gh-flag-keeps-its-value-as-the-group", mutant: "M1292", defect: "a gh flag before the group or the verb does not take its value, so the value is read as the group and the verb is never found", killedBy: [GH_FLAG_ORDER], edits: [swap(INVOCATION, "at += takesNext(given[at]) ? 1 : 0;", "at += 0;")] },
  { id: "m1293-flags-after-the-verb-are-dropped", mutant: "M1293", defect: "the words that are not the group or the verb are dropped from a gh call, so no body flag is read", killedBy: [GH_FLAG_ORDER], edits: [swap(INVOCATION, "...named.map((at) => given[at]), ...rest]", "...named.map((at) => given[at])]")] },
  { id: "m1294-repo-create-push-is-not-refused", mutant: "M1294", defect: "gh repo create with --push sends the local history to a new repository without a scan", killedBy: [REPO_CREATE_PUSH], edits: [swap(OUTBOUND, 'if (sub === "repo" && verb === "create" && pushesRepo(words)) out.deny ??= ctx.texts.hiddenPush;', "")] },
  { id: "m1295-a-plain-push-flag-is-not-read", mutant: "M1295", defect: "the --push flag without a value is not read, so only the --push=true form is refused", killedBy: [REPO_CREATE_PUSH], edits: [swap(INVOCATION, 'word === "--push" || ', "")] },
  { id: "m1296-a-false-push-flag-is-refused", mutant: "M1296", defect: "--push=false is refused like a push, so the repository cannot be created without one", killedBy: [REPO_CREATE_PUSH], edits: [swap(INVOCATION, "!NOT_PUSHING.test(word.slice(7))", "true")] },
  { id: "m1297-an-input-file-is-not-decoded", mutant: "M1297", defect: "the base64 fields of the body that --input reads are not decoded, so a contents PUT or a createCommitOnBranch from a file carries a secret past the scan", killedBy: [ENCODED_CONTENT], edits: [swap(OUTBOUND, 'out.pieces.push(...decodedFields(addFile(out, expand(value ?? "-", ctx.env).text, ctx, true)));', 'addFile(out, expand(value ?? "-", ctx.env).text, ctx, true);')] },
  { id: "m1298-a-content-field-is-not-decoded", mutant: "M1298", defect: "the value of a content field is not decoded from base64, so a secret in a file that a contents PUT sends passes", killedBy: [ENCODED_CONTENT], edits: [swap(ENCODED, 'key === "content" ? [decodeBase64(text ?? "")] : []', "[]")] },
  { id: "m1299-nested-contents-are-not-walked", mutant: "M1299", defect: "a base64 field below the top level of a JSON body is not decoded, so the additions of a createCommitOnBranch pass", killedBy: [ENCODED_CONTENT], edits: [swap(ENCODED, "else walkEncoded(item, found);", 'else found.push("");')] },
  { id: "m1300-the-contents-key-is-not-decoded", mutant: "M1300", defect: "the contents key of a createCommitOnBranch addition is not decoded, so only the content key of a contents PUT is", killedBy: [ENCODED_CONTENT], edits: [swap(ENCODED, 'new Set(["content", "contents"])', 'new Set(["content"])')] },
  { id: "m1301-an-unreadable-content-file-is-not-deciding", mutant: "M1301", defect: "a content field whose file cannot be read only asks, so the commit that the file would make is not refused", killedBy: [ENCODED_CONTENT], edits: [swap(OUTBOUND, 'DECIDING.has(key) || key === "content"', "DECIDING.has(key)")] },
  { id: "m1302-a-file-body-is-not-given-back-for-decoding", mutant: "M1302", defect: "the text of a file that a body names is scanned but not given back, so its base64 fields are never decoded", killedBy: [ENCODED_CONTENT], edits: [swap(OUTBOUND, "return found.text;", "")] },
  { id: "m1303-the-program-name-is-not-normalised", mutant: "M1303", defect: "the extractor reads the program as it is typed, so a path or another case hides the command", killedBy: [PROGRAM_FORMS], edits: [swap(OUTBOUND, "[programName(words[start]), ...words.slice(start + 1)]", "words.slice(start)")] },
  { id: "m34-a-glob-operand-is-read-as-clean", mutant: "M34", defect: "a glob operand of gh release create is not an unresolved carrier", killedBy: [GLOB_AND_ARCHIVE], edits: [swap(OUTBOUND, 'if (/[*?[]/.test(path) || path === "-")', 'if (path === "-")')] },
  { id: "m17-the-scan-by-id-treats-a-shallow-boundary-as-clean", mutant: "M17", defect: "the scan by id clears a push record whose range holds a shallow boundary commit", killedBy: [SCAN_SHALLOW], edits: [swap(PUSHSCAN, "if (!listed.ok || listed.shallow) return", "if (!listed.ok) return")] },
  { id: "m17-tag-messages-are-not-read", mutant: "M265", defect: "the push scan reads no tag message, so a token in an annotated tag passes", killedBy: [TAG_MESSAGE_READ], edits: [swap(PUSHSCAN, "  return scanTags(ctx, tags, outcome);", "  return outcome;")] },
  { id: "m17-tag-of-tag-is-not-peeled", mutant: "M266", defect: "the push scan reads the outer tag only, so a token in the inner tag of a tag of a tag passes", killedBy: [TAG_OF_TAG], edits: [swap(PUSHRANGE, '    id = header[2] === "tag" ? header[1] : null;', "    id = null;")] },
  { id: "m17-tag-chain-over-the-cap-is-clean", mutant: "M267", defect: "a chain of tags deeper than the cap is read as far as the cap and then taken as clean", killedBy: [TAG_CAP], edits: [swap(PUSHRANGE, "    if (chain.length === TAG_CHAIN_CAP) return null;", "    if (chain.length === TAG_CHAIN_CAP) return chain;")] },
  { id: "m17-tag-objects-are-not-in-the-record", mutant: "M268", defect: "the record of a push leaves out its tag objects, so the cleared record of a commit push clears a tag push", killedBy: [TAG_RECORD], edits: [swap(PUSHRANGE, "    tips: sorted([...tips, ...tags]),", "    tips: sorted(tips),")] },
  { id: "m17-follow-tags-flag-is-ignored", mutant: "M269", defect: "the --follow-tags flag of git push is not read, so the tags it sends are not scanned", killedBy: [FOLLOW_FLAG], edits: [swap(PUSHRANGE, '    else if (name === "--follow-tags") flags.followTags = true;', '    else if (name === "--follow-tags") flags.followTags = null;')] },
  { id: "m18-short-push-option-value-is-the-remote", mutant: "M281", defect: "the value of -o is read as the remote of the push, so a push to an unscanned remote name hides its range", killedBy: [killer(PUSH_FORMS_TEST, "every push option that takes a value leaves the remote and the refspecs where they were")], edits: [swap(PUSHRANGE, "    if (word[at] === \"o\") return at === word.length - 1 ? 1 : 0;", "    if (word[at] === \"o\") return 0;")] },
  { id: "m18-bare-push-ignores-push-configuration", mutant: "M282", defect: "a bare push is read as the current branch whatever the push configuration says, so a push with push.default matching hides the commits of other branches", killedBy: [killer(PUSH_FORMS_TEST, "a bare push with push.default=matching scans the commits that git would send")], edits: [swap(PUSHRANGE, "else if (!flags.all && !flags.tags) listed = configuredRefs(exec, cwd, target);", "else if (!flags.all && !flags.tags) listed = [\"HEAD\"];")] },
  { id: "m18-global-option-values-are-read-as-the-verb", mutant: "M283", defect: "only the values of -c and -C are skipped before the git verb, so a commit behind --git-dir is not read as a commit and its message is not checked", killedBy: [killer(PUSH_FORMS_TEST, "git --git-dir /x commit and tag still carry their message to the secret check")], edits: [swap(PUSHRANGE, "    if (GIT_VALUE_OPTIONS.has(words[at])) at += 1;", "    if (words[at] === \"-C\" || words[at] === \"-c\") at += 1;")] },
  { id: "m18-joined-message-options-are-not-read", mutant: "M284", defect: "a message joined to its option (-mTEXT, -amTEXT, -Ffile) is not read, so it is not checked", killedBy: [killer(PUSH_FORMS_TEST, "a message or a message file that is joined to its option is checked like a separate one")], edits: [swap(PUSHRANGE, "const SHORT_VALUE = /^-[a-zA-Z]*?([mF])(.*)$/s;", "const SHORT_VALUE = /^-([mF])()$/s;")] },
  { id: "m288-an-attached-flag-value-is-not-separated", mutant: "M288", defect: "a value attached to its flag in a gh, gh api, curl or wget call, as -bTEXT, -b=TEXT or -Ffile, is left in one word, so the text is not scanned and the file is not read", killedBy: [ATTACHED_TEXT, ATTACHED_FILE], edits: [swap(CARRIER_FORMS, ATTACHED_SPLIT, "      return { parts: [word], takes: false };\n")] },
  { id: "m289-curl-and-wget-file-operands-are-not-read", mutant: "M289", defect: "the file named by -F f=@file, -T, --upload-file or --post-file is never read, so a token in it is sent and a path outside the repository is not refused", killedBy: [TRANSFER_FILES, TRANSFER_OUTSIDE], edits: [swap(OUTBOUND, TRANSFER_READ, "")] },
  { id: "m290-a-utf16-file-is-not-decoded-by-its-mark", mutant: "M290", defect: "a file that starts with a UTF-16 byte-order mark is read as it is, so its text is not decoded and the call only asks instead of denying the token", killedBy: [UTF16_FILE], edits: [swap(CARRIER_FORMS, UTF16_LE_READ, "")] },
  { id: "m303-scp-and-rsync-sources-are-not-read", mutant: "M303", defect: "the local sources of scp and rsync are never read, so a token in a file that is copied to a remote host is not scanned and a directory or a glob source does not ask", killedBy: [TRANSFER_DENIED, TRANSFER_ASKED], edits: [swap(TRANSFER_CARRIERS, SCP_RSYNC_READ, "")] },
  { id: "m304-a-curl-config-file-is-not-read", mutant: "M304", defect: "the file that curl reads with -K or --config is not a carrier, so a token in the config file is not scanned", killedBy: [TRANSFER_DENIED], edits: [swap(TRANSFER_CARRIERS, CURL_CONFIG_PATHS, 'curl: ["-T", "--upload-file"]')] },
  { id: "m305-gist-and-release-operands-are-not-read", mutant: "M305", defect: "the file operands of gh gist create, gh gist edit, gh release create and gh release upload are not read, so a token in an uploaded file is not scanned", killedBy: [TRANSFER_DENIED], edits: [swap(TRANSFER_CARRIERS, GIST_OPERANDS, '  if (sub === "gist") return [];\n'), swap(TRANSFER_CARRIERS, RELEASE_OPERANDS, '  if (sub === "release") return [];\n')] },
  { id: "m305-the-new-alias-of-a-create-verb-is-not-read", mutant: "M305", defect: "gh pr new, gh issue new, gh release new and gh gist new are read as unknown verbs, so their flags are not told apart and the value of a title flag that names a file is read as a file", killedBy: [killer(TRANSFER_TEST, "a clean source, a download, a copy that stays local and the values of flags are not read as carriers")], edits: [swap(TRANSFER_CARRIERS, NEW_ALIAS, "const GH_VERB_ALIASES = new Map();")] },
  { id: "m312-a-hit-from-inside-the-key-leaves-the-value-unmasked", mutant: "M312", defect: "a result leaf whose key and value are hit by one rule falls back to the bare value, which matches no rule, and returns it unmasked", killedBy: [KEY_REACHES_VALUE, KEY_REACHES_LONG_VALUE], edits: [swap(TOOLRESULT, VALUE_REACHED, "")] },
  { id: "m312-every-hit-in-the-keyed-line-counts-as-a-value-hit", mutant: "M312", defect: "a hit that stays inside the key masks the clean value next to it as well", killedBy: [KEY_ONLY_HIT], edits: [swap(TOOLRESULT, VALUE_OVERLAP, "hits.length > 0")] },
  { id: "m822-url-identity-keeps-the-case", mutant: "M822", defect: "the identity of a remote url keeps the case of its owner and name, so a fork recorded as Alex/Calmer is not found when git reports alex/calmer and a second clone of the fork passes", killedBy: [ONE_IDENTITY_PER_REPOSITORY], edits: [swap("plugins/calmer/skills/calmer/scripts/core/identity.mjs", LOWERED_IDENTITY, "{ owner: parts[0], repo: parts[1] }")] },
  { id: "m822-fork-ids-read-every-remote-name", mutant: "M822", defect: "every recorded remote counts as the fork, so a push to origin or to any other recorded remote is denied as a push to the fork", killedBy: [FORK_ENTRIES_ONLY], edits: [swap(SCANRECORD, FORK_NAME_FILTER, "")] },
  { id: "m822-fork-ids-trust-an-unsigned-entry", mutant: "M822", defect: "an entry whose MAC does not hold, or any entry when no key exists, counts as the fork, so a record that was written by hand names a fork", killedBy: [FORGED_ENTRY_SKIPPED, NO_KEY_NO_TRUST], edits: [swap(SCANRECORD, FORK_TRUST_CHECK, "")] },
  { id: "m826-close-reopen-and-merge-are-not-sends", mutant: "M826", defect: "gh issue close, gh issue reopen, gh pr close, gh pr reopen and gh pr merge are not send verbs, so their comment, body and subject are neither scanned nor checked for private strings", killedBy: [CLOSING_TEXT, CLOSING_EXTRA], edits: [swap(TRANSFER_CARRIERS, SEND_VERBS, 'export const GH_SENDS = { pr: ["create", "comment", "edit", "review"], issue: ["create", "comment", "edit"], release: ["create", "edit", "upload"], gist: ["create", "edit"] };')] },
  { id: "m826-the-close-comment-flag-is-not-text", mutant: "M826", defect: "-c and --comment of gh issue close, gh issue reopen, gh pr close and gh pr reopen are not read as text, so the comment is neither scanned nor checked for private strings", killedBy: [CLOSING_TEXT, CLOSING_EXTRA], edits: [swap(TRANSFER_CARRIERS, CLOSING_FLAGS, "  const closing = [];")] },
  { id: "m826-the-merge-subject-flag-is-not-text", mutant: "M826", defect: "--subject of gh pr merge is not read as text, so the merge subject is neither scanned nor checked for private strings", killedBy: [CLOSING_TEXT, CLOSING_EXTRA], edits: [swap(TRANSFER_CARRIERS, MERGE_SUBJECT, '  pr: { text: [], file: [], value: [] },')] },
  { id: "m826-an-attached-close-comment-is-not-separated", mutant: "M826", defect: "a close or reopen comment attached to its flag, as -cTEXT, is left in one word and is not read", killedBy: [CLOSING_TEXT], edits: [swap(CARRIER_FORMS, CLOSING_SPEC, "")] },
  { id: "m826-merge-short-flags-hide-an-attached-body", mutant: "M826", defect: "the short flags -s, -m and -r of gh pr merge are not bundling flags, so -sbTEXT or -sb TEXT leaves the body unread", killedBy: [CLOSING_TEXT], edits: [swap(CARRIER_FORMS, MERGE_BOOLS, 'ghMerge: { carry: "bntF", bool: "dewc",')] },
  { id: "m1040-an-installed-scanner-is-started-by-the-push-scan", mutant: "M1040", defect: "core/exec allows a scanner binary and the push scan starts the installed Kingfisher, so an external engine runs in 2.0.0", killedBy: [killer(ENGINES_TEST, "no external scanner starts when gitleaks, Betterleaks, TruffleHog, Kingfisher and Titus are installed")], edits: [swap(EXEC, 'Object.freeze(["git", "gh", "ps"])', 'Object.freeze(["git", "gh", "ps", "kingfisher"])'), swap(PUSHSCAN, "  const resolved = resolvePush({ exec, cwd, words });\n", '  const resolved = resolvePush({ exec, cwd, words });\n  await exec.execStream("kingfisher", ["scan"], { cwd });\n')] },
  { id: "m1310-a-matching-refspec-reads-no-branch", mutant: "M1310", defect: "a command-line refspec of a colon, or of a plus and a colon, names no source and reads no branch, so a secret on a branch that git sends as a matching branch is pushed unscanned", killedBy: [MATCHING_COLON, MATCHING_PLUS_COLON, MATCHING_TO_URL], edits: [swap(PUSHRANGE, "if (MATCHING.test(spec)) matched", "if (false) matched")] },
  { id: "m1311-the-forced-matching-refspec-is-a-source", mutant: "M1311", defect: "a plus and a colon is read as a source named by the empty string, so the forced matching push reads no branch", killedBy: [MATCHING_PLUS_COLON], edits: [swap(PUSHRANGE, "const MATCHING = /^\\+?:$/;", "const MATCHING = /^:$/;")] },
  { id: "m1312-the-matching-branches-are-read-from-nowhere", mutant: "M1312", defect: "the matching branches are listed under a prefix that holds no branch, so every matching push reads no commit", killedBy: [MATCHING_COLON, MATCHING_TO_URL], edits: [swap(PUSHRANGE, 'const localBranches = (exec, cwd) => refsUnder(exec, cwd, ["refs/heads"]);', 'const localBranches = (exec, cwd) => refsUnder(exec, cwd, ["refs/none"]);')] },
  { id: "m1313-a-target-that-is-no-remote-is-unknown-unless-it-has-a-scheme", mutant: "M1313", defect: "only a target with a scheme is a URL, so a host:path or a folder target is unknown and the push scan reads only the commits that no tracking ref has, which leaves out a secret that was pushed to another remote", killedBy: [FOREIGN_TARGET], edits: [swap(PUSHRANGE, 'if (!remotes.includes(name)) return { kind: "url", name: null, url: name };', 'if (!remotes.includes(name)) return /^[a-z][a-z0-9+.-]*:\\/\\//i.test(name) ? { kind: "url", name: null, url: name } : { kind: "unknown", name: null, url: null };')] },
  { id: "m1314-send-pack-is-not-a-push-verb-of-the-parser", mutant: "M1314", defect: "the push parser looks for the word push only, so git send-pack reads its verb as an operand and the destination as a refspec and the push scan cannot name what is sent", killedBy: [SEND_PACK_PARSED, SEND_PACK_DENIED], edits: [swap(PUSHRANGE, 'word === "push" || word === "send-pack"', 'word === "push"')] },
  { id: "m1315-send-pack-with-no-refs-follows-the-push-configuration", mutant: "M1315", defect: "git send-pack with no refs reads the refs that push.default and remote.<name>.push choose, though send-pack always sends every matching branch, so a secret on a branch other than the current one is not scanned", killedBy: [SEND_PACK_MATCHING, SEND_PACK_DENIED], edits: [swap(PUSHRANGE, 'words[verbAt] === "send-pack" && refspecs.length === 0', "false")] },
  { id: "m983-a-record-replaces-the-earlier-records", mutant: "M983", defect: "each result of an unknown shape replaces the file, so the earlier records are lost and the file never holds the latest 50", killedBy: [KEEPS_RECORDS], edits: [swap(TOOLRESULT, "records: [...before.records, entry].slice(-KEPT_RECORDS)", "records: [entry]")] },
  { id: "m983-the-count-does-not-grow", mutant: "M983", defect: "the count of a client stays at one, so doctor reports one result of an unknown shape however many there were", killedBy: [KEEPS_RECORDS, LISTS_CLIENTS], edits: [swap(TOOLRESULT, "count: before.count + 1", "count: 1")] },
  { id: "m983-a-record-holds-every-key-name", mutant: "M983", defect: "a record keeps every key name of the result, so one result with many keys writes a file of any size inside the hook", killedBy: [KEEPS_KEYS], edits: [swap(TOOLRESULT, "record.keys.slice(0, KEPT_KEYS)", "record.keys")] },
  { id: "m984-doctor-leaves-out-the-unknown-shape-line", mutant: "M984", defect: "the Secrets line never says how many results of an unknown shape there were, so the owner cannot see a new tool shape", killedBy: [DOCTOR_COUNTS], edits: [swap(DOCTOR_SECRETS, "if (unknown.length > 0) lines.push(", "if (false) lines.push(")] },
  { id: "m984-doctor-counts-only-one-client", mutant: "M984", defect: "the count reads the records of Claude Code only, so results of an unknown shape on OMP are never shown", killedBy: [LISTS_CLIENTS, DOCTOR_COUNTS], edits: [swap(TOOLRESULT, 'const UNKNOWN_CLIENTS = Object.freeze(["claude", "codex", "omp"]);', 'const UNKNOWN_CLIENTS = Object.freeze(["claude"]);')] },
  { id: "m984-an-unknown-shape-turns-the-check-yellow", mutant: "M984", defect: "a result of an unknown shape makes the Secrets check yellow, though the spec says it is not a failure", killedBy: [DOCTOR_COUNTS], edits: [swap(DOCTOR_SECRETS, '&& !guard.active ? "ok" : "warn"', '&& !guard.active && unknown.length === 0 ? "ok" : "warn"')] },
  { id: "m1330-the-push-scan-never-reads-an-lfs-object", mutant: "M1330", defect: "the push scan reads only the pointer text of an LFS file, so a secret in the local object is pushed to the LFS store unscanned", killedBy: [LFS_SCANNED], edits: [swap(PUSHSCAN, "    const lfs = lfsObjectParts(ctx, read.parts);\n", '    const lfs = { status: "ok", parts: [] };\n')] },
  { id: "m1331-a-missing-lfs-object-passes", mutant: "M1331", defect: "a pointer whose local object is missing is treated as scanned, so the push is allowed with the object unchecked", killedBy: [LFS_MISSING], edits: [swap(PUSHLFS, '  } catch {\n    return failure("unreadable");\n  }\n  if (!stat.isFile())', '  } catch {\n    return { status: "ok", parts: [] };\n  }\n  if (!stat.isFile())')] },
  { id: "m1332-an-lfs-object-has-no-size-cap", mutant: "M1332", defect: "an LFS object of any size is read whole, so the 10 MB cap of the push scan does not apply to it", killedBy: [LFS_TOO_LARGE], edits: [swap(PUSHLFS, '  if (stat.size > cap) return failure("tooLarge");\n', "")] },
  { id: "m1333-lfs-storage-is-ignored", mutant: "M1333", defect: "the store is always the lfs folder of the git directory, so a push with lfs.storage set reads the wrong place", killedBy: [LFS_STORAGE], edits: [swap(PUSHLFS, 'custom === "" ? "lfs" : custom', '"lfs"')] },
  { id: "m1334-the-store-is-the-worktree-git-folder", mutant: "M1334", defect: "the store is looked up in the git directory of the linked worktree, so the object that git-lfs keeps in the common folder is not found", killedBy: [LFS_WORKTREE], edits: [swap(PUSHLFS, '["rev-parse", "--git-common-dir"]', '["rev-parse", "--git-dir"]')] },
  { id: "m1335-any-oid-line-is-a-pointer", mutant: "M1335", defect: "a text with an oid line and no version line is taken for a pointer, so prose that quotes one needs an object and the push is refused", killedBy: [LFS_LOOK_ALIKE], edits: [swap(PUSHLFS, 'VERSION_LINE.test(rows[0] ?? "") && ', "")] },
  { id: "m1213-a-core-rule-without-a-value-filter-drops-a-placeholder", mutant: "M1213", defect: "a core rule that declares no value filter is checked for placeholder words like any other rule, so a PEM key or a JWT whose characters spell a word such as fake is not masked and stays in clear text", killedBy: [PEM_PLACEHOLDER_CHUNK, PEM_PLACEHOLDER_HIT], edits: [swap(ENGINE, "  if (isUnconditional(rule)) return true;\n", "")] },
  { id: "m1214-a-rule-of-any-kind-without-a-filter-is-unconditional", mutant: "M1214", defect: "an anchored or contextual rule that declares no value filter is exempt from the placeholder check, so a documented example value such as the AWS example key is a hit again", killedBy: [FILTERED_RULES_KEPT], edits: [swap(ENGINE, 'rule.kind === "core" && ', "")] },
  { id: "m1215-a-core-rule-with-its-own-filter-is-unconditional", mutant: "M1215", defect: "a core rule that declares an entropy or length filter is exempt from every value filter, so a placeholder password in a URL, a netrc file or an assignment is masked", killedBy: [FILTERED_RULES_KEPT], edits: [swap(ENGINE, " && !(rule.minEntropy > 0) && !(rule.minLength > 0)", "")] },
  { id: "m1216-a-chunk-is-masked-without-the-stream", mutant: "M1216", defect: "each chunk of a long tool result is masked on its own, so a key that crosses a chunk boundary is cut in two and half of it stays in clear text", killedBy: [PEM_BLOCK_CHUNK, WIDE_TOKEN_CHUNK], edits: [swap(TOOLRESULT, "{ stream, final: end >= text.length }", "{ final: end >= text.length }")] },
  { id: "m1217-every-chunk-is-the-final-one", mutant: "M1217", defect: "every chunk of a long tool result is masked as the final one, so the tail that the stream holds back for a key that continues in the next chunk is released in clear text", killedBy: [PEM_BLOCK_CHUNK, WIDE_TOKEN_CHUNK], edits: [swap(TOOLRESULT, "final: end >= text.length", "final: true")] },
  { id: "m1740-the-words-of-an-unlisted-gh-call-are-not-swept", mutant: "M1740", defect: "the words of a gh call that no send row names are never read, so a token in a flag value, an operand or a file of gh discussion create or gh label create leaves in clear text", killedBy: [GH_SWEEP_SECRET], edits: [swap(OUTBOUND, "    if (!isReadOnlyGh(sub, verb)) sweepGhWords(words, ctx, out, { addValue, addFile });\n", "")] },
  { id: "m1741-a-gh-standard-input-body-is-no-unresolved-carrier", mutant: "M1741", defect: "a lone - word of an unlisted gh call is taken as a plain word, so a body that gh reads from standard input and Calmer cannot read passes", killedBy: [GH_SWEEP_STDIN], edits: [swap(SWEEP, 'if (word === "-") {', "if (false) {")] },
  { id: "m1742-a-file-word-of-an-unlisted-gh-call-is-not-read", mutant: "M1742", defect: "a word of an unlisted gh call that names a file is not read, so a token in the file that gh sends leaves in clear text", killedBy: [GH_SWEEP_SECRET], edits: [swap(SWEEP, "else if (isFile(candidate, ctx)) addFile(out, candidate, ctx);", "else if (false) addFile(out, candidate, ctx);")] },
  { id: "m1743-a-glob-word-of-an-unlisted-gh-call-is-not-unresolved", mutant: "M1743", defect: "a word of an unlisted gh call that holds a glob is taken as a plain word, so the files that the shell would expand are never read", killedBy: [GH_SWEEP_STDIN], edits: [swap(SWEEP, "else if (GLOB_CHARS.test(candidate) && PATH_SHAPE", "else if (false && PATH_SHAPE")] },
  { id: "m1744-an-at-file-value-keeps-its-at-sign", mutant: "M1744", defect: "the value after the equals sign of an unlisted gh flag keeps its @, so the file that a -F key=@file field names is looked up under the wrong name and never read", killedBy: [GH_SWEEP_SECRET], edits: [swap(SWEEP, 'found.push(value.startsWith("@") ? value.slice(1) : value);', "found.push(value);")] },
];
