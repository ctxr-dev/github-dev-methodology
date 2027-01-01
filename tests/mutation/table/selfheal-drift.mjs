const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const DRIFT = `${SCRIPTS}/core/drift`;
const CAP = `${DRIFT}/cap.mjs`;
const STORE = `${DRIFT}/store.mjs`;
const STATE = `${DRIFT}/state.mjs`;
const EVALUATE = `${DRIFT}/evaluate.mjs`;
const VERSION = `${DRIFT}/version.mjs`;
const ALLOWLIST = `${DRIFT}/allowlist.mjs`;
const EXEC_PROBE = `${DRIFT}/exec-probe.mjs`;
const TIERS = `${DRIFT}/tiers.mjs`;
const CLASSIFY = `${DRIFT}/classify.mjs`;
const PAYLOAD = `${DRIFT}/hook-payload.mjs`;
const NOTICE = `${DRIFT}/notice.mjs`;
const REDACT = `${DRIFT}/redact.mjs`;
const COMMAND = `${SCRIPTS}/commands/drift.mjs`;
const DRIFT_VARS = `${DRIFT}/vars.mjs`;
const CACHE_KEY = "const key = `${cwd ?? \"\"}\\u0000${argv.join(\"\\u0000\")}`;";
const CACHE_KEY_WITHOUT_FOLDER = "const key = argv.join(\"\\u0000\");";

const test = (name) => `tests/drift/${name}.test.mjs`;
const swap = (file, find, replace) => ({ file, find, replace });
const killer = (name, part) => ({ file: test(name), test: part });

const LOWERS = killer("cap", "a broken lock for this client lowers scoped to ask and never raises or lowers the rest");
const UNUSABLE = killer("cap", "a file that is missing, unreadable, corrupt or newer means capped until a check passes");
const DELETED = killer("cap", "a deleted state file gains nothing: it caps exactly like a file with a broken lock");
const NOT_A_LEVEL = killer("cap", "a value that is not a level is handed back unchanged");
const RESOLVED = killer("cap", "a resolved group does not cap and a relapse caps again");
const WARNING = killer("cap", "a warning on a lock row does not cap");
const NOT_A_LOCK = killer("cap", "a broken row that is no lock never caps");
const OTHER_CLIENT = killer("cap", "a broken lock of another client does not cap, a tool shared by all clients does");
const DISMISSED = killer("cap", "dismissing or reporting never lifts the cap and only a passing check does");
const DUE_WHEN_UNUSABLE = killer("cap", "a file that is not usable makes the next session check due");
const ONCE_A_DAY = killer("cap", "the session check runs at most once in 24 hours");
const BAD_DATE = killer("cap", "a date in the future or a date that is no date is not trusted");

const NO_OVERWRITE = killer("store", "a corrupt, newer or unreadable file is never overwritten by a save");
const NEWER_EXITS = killer("store", "doctor never rewrites a file from a newer Calmer and the error exits 6");
const NO_REPAIR = killer("store", "a good or missing file needs no repair");

const FORMAT = killer("state", "the state format is the on-disk version of the file seam");
const READS_BACK = killer("state", "a file that holds a valid state reads back");
const UNREADABLE = killer("state", "a path that cannot be read is unreadable and not missing");
const LIFECYCLE = killer("state", "a group is resolved only when every failing check passes again, and a relapse reopens it");
const ONE_GROUP = killer("state", "two failing checks of one tool and version make one group");
const KEPT = killer("state", "only the newest groups are kept and unresolved ones are never dropped");
const SORTED = killer("state", "broken groups sort before heads-ups");
const NOTHING_RAN = killer("state", "a result that could not run changes nothing");
const CUT = killer("state", "a long detail and a long output are cut before they are kept");
const RESOLVES = killer("state", "a dismissed or reported group resolves when its checks pass");

const FLOOR = killer("evaluate", "a version below its floor is a floor failure and nothing else");
const NEWEST = killer("evaluate", "a version above the newest tested one is an untested failure and nothing else");
const TOO_OLD = killer("evaluate", "only-too-old needs at least one failure and every failure to be a floor failure");
const EACH_FAILURE = killer("evaluate", "a wrong exit code, a missing word and a forbidden word are each a failure");
const BOTH_STREAMS = killer("evaluate", "words are searched in standard output and in standard error together");
const NUMERIC = killer("version", "text that does not match, a capture that is not a number and a missing text give null");
const BY_NUMBER = killer("version", "versions compare by number and not by text");
const NOT_COMPARED = killer("version", "a part that is not a number is refused and never compared");

const REFUSED = killer("allowlist", "a mutation, a token read, an extension stub, an installer, an unknown tool and a malformed command are refused");
const SIXTEEN = killer("allowlist", "the allowlist has 16 lines, each with an id and a reason");
const ONLY_GET = killer("allowlist", "only a GET to a plain path is a read");
const PING_ONLY = killer("allowlist", "a mutation, a document that runs something else and a request with no operation named are refused");
const NO_SMUGGLE = killer("exec-probe", "a value cannot smuggle an option into the command");

const CEILING = killer("exec-probe", "every spawn has a 30 second ceiling and runs in the folder it is given");
const INNER_READ = killer("exec-probe", "the probe ceiling is an inner read: no more than a git read and below the deadline of node");
const NOT_LISTED = killer("exec-probe", "a command that is not on the allowlist is refused and nothing is spawned");
const NEEDS_REPO = killer("exec-probe", "a check that needs a repository is not checked outside one");
const PER_FOLDER = killer("exec-probe", "the same command in two folders is spawned twice");
const SPAWNED_ONCE = killer("exec-probe", "one command that two rows share is spawned once when a cache is given");
const TOO_OLD_ROW = killer("exec-probe", "a version below its floor is broken and marked too old");
const UNTESTED_ROW = killer("exec-probe", "a version above the newest tested one is a warning and never broken");
const FILLED = killer("exec-probe", "placeholders are filled from the values given and a missing value is not checked");

const TIER_RANK = killer("tiers", "the session tier selects only the session rows that can run, and the doctor tier adds the rest");
const THROWING_PROBE = killer("tiers", "a probe that throws is NOT CHECKED and the others still run");
const UNRESOLVED_RUNS = killer("tiers", "an unresolved group makes its tool's rows run again");
const VERSION_TRIGGER = killer("tiers", "a version that changed is a trigger: the doctor-tier rows of that tool run, not an alarm");
const SLOW_ROWS = killer("tiers", "a version that did not change triggers nothing and slow rows never run in a session");
const DATE_RECORDED = killer("tiers", "every row of the doctor tier is checked and the date is recorded");

const OWN_TOOL = killer("classify", "the error text of one tool is only recognised for that tool");
const STATUS_AND_CODE = killer("classify", "a status or a code must match as well as the text");
const NOT_GUESSED = killer("classify", "anything unrecognised stays unknown and is not guessed");

const MISSING_VALUE = killer("hook-payload", "an empty, null or non-existent value counts as missing, and zero does not");
const DENIES = killer("hook-payload", "a message without cwd is a broken lock row and a denial");
const KEYS_ONLY = killer("hook-payload", "the keys seen are listed in order, and values are never copied");
const SHELL_ONLY = killer("hook-payload", "a shell call without a command is broken, and a call that is not a shell call needs none");

const FIVE_HUNDRED = killer("notice", "a notice is at most 500 characters, whatever the plain text says");
const OWN_WORDS = killer("notice", "a notice is built only from Calmer's own words and the row's plain text");
const NOTICED_ONCE = killer("notice", "a group is noticed once, and a newer-client banner repeats at most once in 24 hours");
const FORTY_LINES = killer("report", "a report keeps 40 lines, redacts the home path, the user name, emails and tokens, and carries the label");
const TOKEN_SHAPES = killer("report", "the redactor handles every token shape, assignments and bearer values");
const WHOLE_WORD = killer("report", "the user name is replaced only as a whole word, and a one-letter name is left alone");
const SIZE_STEP = (shape) => killer("redact-linear", `redactText takes time in step with the size on ${shape}`);
const GLUED_HEADS = SIZE_STEP("tokens glued by hyphens");
const HYPHENATED_WORD = SIZE_STEP("hyphenated word");
const MATCH_THEN_ADDRESS = killer("redact-linear", "a hyphen-glued token run and a mail address that follow a match are still redacted");
const NO_LOCAL_PART = killer("redact-linear", "an at sign with no local part is left alone");
const CUT_REPORTED = killer("report", "lines are cut at the limit and the cut is reported");

const NEWER_FILE = killer("command", "a state file from a newer Calmer exits 6 and is never rewritten");
const REPORTED = killer("command", "a report is written, marked reported, and nothing else is sent");
const BELOW_FLOOR = killer("command", "a group for a client below its floor offers no report");
const SESSION_ONCE = killer("command", "a session check runs once in 24 hours and a second one in the same day does nothing");
const DAMAGED = killer("command", "a corrupt state file is reported and left exactly as it was by every verb");
const GROUP_ID_MINTED = killer("group-id", "the group id pattern accepts every id the state mints, for a versioned tool and for a row with no version");
const GROUP_ID_REFUSES = killer("group-id", "the group id pattern refuses a path, a missing part, an upper-case tool, a second at sign and a line break");
const OFFER_AFTER_REPORT = killer("report-offer", "a written report ends with the approved offer to send a fix, once, after the line that names the report");
const NO_OFFER_WITHOUT_REPORT = killer("report-offer", "no report written means no offer: a client below its floor, a list and a dismissal print none");

const PING_AS_READ = killer("github-probes", "the document check sends Ping first, every shipped document after it, and names Ping as the one to run through the read path");

const ADDRESS_USER_HIDDEN = killer("redact-names", "the user and the password of an address are hidden, the scheme and the host stay");
const THROUGH_BUNDLE = killer("redact-names", "an address with the user part and the password is hidden through the bundle of a contribution too");
const TOKEN_IN_ADDRESS = killer("redact-names", "a token in the user part of an address stays a token");
const OTHER_HOME_HIDDEN = killer("redact-names", "a home folder of another person is hidden after the tilde");
const TILDE_KEPT = killer("redact-names", "a tilde that is a version range, a revision or the home folder is kept");
const USER_SIX_EDGE = killer("redact-names", "a user name of exactly six characters is held to the letter rule and one of five is not");
const USER_IN_CAPITALS = killer("redact-names", "a user name of six or more characters is hidden in capitals too");

export const rows = [
  { id: "m201-cap-lowers-to-a-higher-level", mutant: "M201", defect: "the cap lowers scoped to a level above ask, so a broken lock raises the cap's result", killedBy: [LOWERS], edits: [swap(CAP, 'const LOWERED = "ask";', 'const LOWERED = "allow";')] },
  { id: "m201-cap-raises-never-to-ask", mutant: "M201", defect: "the cap touches never, so it raises never to ask when the file is unusable", killedBy: [LOWERS, UNUSABLE], edits: [swap(CAP, 'if (authority !== "scoped") return authority;', 'if (authority === "ask") return authority;')] },
  { id: "m201-cap-touches-a-value-that-is-no-level", mutant: "M201", defect: "the cap lowers a value that is no authority level instead of handing it back", killedBy: [NOT_A_LEVEL, UNUSABLE], edits: [swap(CAP, 'if (authority !== "scoped") return authority;', 'if (authority === "never") return authority;')] },
  { id: "m201-missing-cap-file-is-no-cap", mutant: "M201", defect: "a missing, unreadable, corrupt or newer state file counts as no cap", killedBy: [UNUSABLE, DELETED], edits: [swap(CAP, 'if (loaded.status !== "ok") return LOWERED;', 'if (loaded.status !== "ok") return authority;')] },
  { id: "m201-only-a-corrupt-file-caps", mutant: "M201", defect: "only a corrupt state file caps, and a missing, unreadable or newer one does not", killedBy: [UNUSABLE, DELETED], edits: [swap(CAP, 'if (loaded.status !== "ok") return LOWERED;', 'if (loaded.status === "corrupt") return LOWERED;')] },
  { id: "m201-resolved-group-still-caps", mutant: "M201", defect: "a resolved group still caps, so a passing check never lifts the cap", killedBy: [RESOLVED], edits: [swap(CAP, 'group.status !== "resolved" && ', "")] },
  { id: "m201-dismissed-group-stops-capping", mutant: "M201", defect: "a dismissed or reported group stops capping, so dismissing lifts the cap", killedBy: [DISMISSED], edits: [swap(CAP, 'group.status !== "resolved" && ', 'group.status === "open" && ')] },
  { id: "m201-warning-caps", mutant: "M201", defect: "a warning on a lock row caps like a broken row", killedBy: [WARNING], edits: [swap(CAP, 'found.severity === "broken" && ids.has(id)', "ids.has(id)")] },
  { id: "m201-any-broken-row-caps", mutant: "M201", defect: "a broken row that is no lock row caps", killedBy: [NOT_A_LOCK, killer("cap", "the lock rows of a client are the lock rows of that client and the shared ones")], edits: [swap(CAP, "found.lock === true && ", "")] },
  { id: "m201-lock-of-another-client-caps", mutant: "M201", defect: "a broken lock row of another client caps this client", killedBy: [OTHER_CLIENT], edits: [swap(CAP, "(found.client === undefined || found.client === client)", "true")] },
  { id: "m201-shared-lock-does-not-cap", mutant: "M201", defect: "a lock row of a tool that all clients share caps no client", killedBy: [OTHER_CLIENT], edits: [swap(CAP, "found.client === undefined || ", "")] },
  { id: "m201-unusable-file-needs-no-check", mutant: "M201", defect: "an unusable state file does not make the next session check due", killedBy: [DUE_WHEN_UNUSABLE], edits: [swap(CAP, 'if (loaded.status !== "ok") return true;', 'if (loaded.status !== "ok") return false;')] },
  { id: "m201-check-waits-two-days", mutant: "M201", defect: "the session check waits 48 hours and not 24", killedBy: [ONCE_A_DAY], edits: [swap(CAP, "const DAY_MS = 24 * 60 * 60 * 1000;", "const DAY_MS = 48 * 60 * 60 * 1000;")] },
  { id: "m201-future-date-is-trusted", mutant: "M201", defect: "a recorded date in the future is trusted, so the check never becomes due", killedBy: [BAD_DATE], edits: [swap(CAP, "elapsed < 0 || ", "")] },
  { id: "m201-date-that-is-no-date-is-trusted", mutant: "M201", defect: "a recorded date that is no date is trusted, so the check never becomes due", killedBy: [BAD_DATE], edits: [swap(CAP, "!Number.isFinite(elapsed) || ", "")] },

  { id: "m202-save-overwrites-a-damaged-file", mutant: "M202", defect: "a save overwrites a corrupt, newer or unreadable state file", killedBy: [NO_OVERWRITE], edits: [swap(STORE, '  if (loaded.status !== "ok" && loaded.status !== "missing") return { saved: false, reason: loaded.status };\n', "")] },
  { id: "m202-doctor-rewrites-a-newer-file", mutant: "M202", defect: "doctor repairs a state file that a newer Calmer wrote", killedBy: [NEWER_EXITS], edits: [swap(STORE, '  if (before.status === "newer") throw new IncompatibleFormat(`${path} was written by a newer calmer, so update calmer`);\n', "")] },
  { id: "m202-doctor-repairs-a-good-file", mutant: "M202", defect: "doctor replaces a state file that is fine", killedBy: [NO_REPAIR], edits: [swap(STORE, '  if (before.status !== "corrupt") return { status: before.status, loaded: before };\n', "")] },

  { id: "m203-state-format-is-not-the-file-format", mutant: "M203", defect: "the state format number differs from the on-disk version of the file seam", killedBy: [FORMAT], edits: [swap(STATE, "export const STATE_VERSION = 2;", "export const STATE_VERSION = 1;")] },
  { id: "m203-same-format-reads-as-newer", mutant: "M203", defect: "a file of the current format reads as newer", killedBy: [READS_BACK], edits: [swap(STATE, "value.v > STATE_VERSION", "value.v >= STATE_VERSION")] },
  { id: "m203-unreadable-reads-as-missing", mutant: "M203", defect: "a file that cannot be read reads as missing, so it gains a fresh start", killedBy: [UNREADABLE], edits: [swap(STATE, 'return error?.code === "ENOENT" ? { status: "missing" } : { status: "unreadable", error: error?.code ?? "unreadable" };', 'return { status: "missing" };')] },
  { id: "m203-one-passing-row-resolves-a-group", mutant: "M203", defect: "a group is resolved when one of its failing rows passes", killedBy: [LIFECYCLE], edits: [swap(STATE, "if (Object.keys(group.rows).length === 0) Object.assign(", "if (Object.keys(group.rows).length >= 0) Object.assign(")] },
  { id: "m203-passing-row-stays-in-its-group", mutant: "M203", defect: "a passing row stays in its group, so a group never resolves", killedBy: [LIFECYCLE, RESOLVES], edits: [swap(STATE, "    delete group.rows[result.row.id];\n", "")] },
  { id: "m203-relapse-does-not-reopen", mutant: "M203", defect: "a failing row of a resolved group does not reopen it", killedBy: [LIFECYCLE], edits: [swap(STATE, 'const reopened = group.status === "resolved";', "const reopened = false;")] },
  { id: "m203-group-per-row", mutant: "M203", defect: "every failing row makes its own group and not one per tool and version", killedBy: [ONE_GROUP], edits: [swap(STATE, "const id = `${result.row.surface}@${observed}`;", "const id = result.row.id;")] },
  { id: "m203-unresolved-groups-dropped-first", mutant: "M203", defect: "the group limit drops unresolved groups and keeps the resolved ones", killedBy: [KEPT], edits: [swap(STATE, '.filter((id) => state.groups[id].status === "resolved")', '.filter((id) => state.groups[id].status !== "resolved")')] },
  { id: "m203-no-group-limit", mutant: "M203", defect: "the number of kept groups is not limited", killedBy: [KEPT], edits: [swap(STATE, "export const MAX_GROUPS = 50;", "export const MAX_GROUPS = 5000;")] },
  { id: "m203-warning-recorded-as-broken", mutant: "M203", defect: "a warning is recorded as broken, so it can cap and it sorts first", killedBy: [SORTED, WARNING], edits: [swap(STATE, '{ severity: result.status === "broken" ? "broken" : "warn",', '{ severity: "broken",')] },
  { id: "m203-unrun-check-opens-a-group", mutant: "M203", defect: "a check that could not run is recorded as a finding", killedBy: [NOTHING_RAN], edits: [swap(STATE, 'else if (result.status === "broken" || result.status === "warn") events.push(', "else events.push(")] },
  { id: "m203-detail-kept-whole", mutant: "M203", defect: "a long detail is kept whole in the state file", killedBy: [CUT], edits: [swap(STATE, 'clip(result.detail, DETAIL_LIMIT) ?? ""', 'result.detail ?? ""')] },

  { id: "m204-floor-compare-inverted", mutant: "M204", defect: "a version above its floor is a floor failure and one below passes", killedBy: [FLOOR], edits: [swap(EVALUATE, "compareVersions(version, expect.version.min) < 0", "compareVersions(version, expect.version.min) > 0")] },
  { id: "m204-newest-compare-inverted", mutant: "M204", defect: "a version below the newest tested one is untested and a newer one passes", killedBy: [NEWEST], edits: [swap(EVALUATE, "compareVersions(version, expect.version.max) > 0", "compareVersions(version, expect.version.max) < 0")] },
  { id: "m204-no-failure-is-too-old", mutant: "M204", defect: "a result with no failure counts as only too old", killedBy: [TOO_OLD], edits: [swap(EVALUATE, "failures.length > 0 && failures.every((failure) => failure.code === \"floor\")", 'failures.every((failure) => failure.code === "floor")')] },
  { id: "m204-wrong-exit-passes", mutant: "M204", defect: "a wrong exit code passes and the right one fails", killedBy: [EACH_FAILURE], edits: [swap(EVALUATE, "result.exit !== expect.exit", "result.exit === expect.exit")] },
  { id: "m204-missing-word-passes", mutant: "M204", defect: "a missing word passes and a present one fails", killedBy: [EACH_FAILURE], edits: [swap(EVALUATE, ".filter((token) => !text.includes(token)).map((token) => fail(\"missing\"", '.filter((token) => text.includes(token)).map((token) => fail("missing"')] },
  { id: "m204-standard-error-not-read", mutant: "M204", defect: "words are searched in standard output only", killedBy: [BOTH_STREAMS], edits: [swap(EVALUATE, "  const text = `${result.stdout}${result.stderr}`;\n  return [...checkExit", "  const text = `${result.stdout}`;\n  return [...checkExit")] },
  { id: "m204-version-capture-not-numeric", mutant: "M204", defect: "a version capture that is not a number is accepted", killedBy: [NUMERIC], edits: [swap(VERSION, 'return typeof found === "string" && NUMERIC.test(found) ? found : null;', 'return typeof found === "string" ? found : null;')] },
  { id: "m204-non-numeric-part-compared", mutant: "M204", defect: "a version part that is not a number is compared and not refused", killedBy: [NOT_COMPARED], edits: [swap(VERSION, '  if (!NUMERIC.test(text)) throw new TypeError(`calmer: "${text}" is not a version number`);\n', "")] },
  { id: "m204-versions-compare-backwards", mutant: "M204", defect: "the version comparison returns the opposite order", killedBy: [BY_NUMBER], edits: [swap(VERSION, "if (diff !== 0) return Math.sign(diff);", "if (diff !== 0) return -Math.sign(diff);")] },

  { id: "m205-allowlist-ignores-the-tool", mutant: "M205", defect: "the allowlist matches the arguments and not the tool, so another tool passes", killedBy: [REFUSED], edits: [swap(ALLOWLIST, "entry.tools?.includes(tool) === true && entry.test(args)", "entry.test?.(args) === true")] },
  { id: "m205-token-read-allowed", mutant: "M205", defect: "a line that reads the gh token is added to the allowlist", killedBy: [SIXTEEN, REFUSED], edits: [swap(ALLOWLIST, '  request("rest-get", "a REST GET to a plain path"),\n', '  line("gh-auth-token", "gh auth token", ["gh"], (args) => same(args, "auth", "token")),\n  request("rest-get", "a REST GET to a plain path"),\n')] },
  { id: "m205-option-passes-as-an-operand", mutant: "M205", defect: "a value that starts with a dash is accepted as a plain operand", killedBy: [NO_SMUGGLE, REFUSED], edits: [swap(ALLOWLIST, '!value.startsWith("-") && ', "")] },
  { id: "m205-rest-post-allowed", mutant: "M205", defect: "a REST call is a read whatever its method", killedBy: [ONLY_GET], edits: [swap(ALLOWLIST, 'if (typeof method !== "string" || method.toUpperCase() !== "GET") return refusal("only a GET is a read");', 'if (typeof method !== "string") return refusal("only a GET is a read");')] },
  { id: "m205-rest-path-climbs-out", mutant: "M205", defect: "a REST path with a double dot is a plain path", killedBy: [ONLY_GET], edits: [swap(ALLOWLIST, '!path.includes("..") && ', "")] },
  { id: "m205-ping-by-name-only", mutant: "M205", defect: "a document named Ping is a read without checking that it is the plain Ping", killedBy: [PING_ONLY], edits: [swap(ALLOWLIST, 'return PING_HEAD.test(bare) ? verdictFor("graphql-query") : refusal("the operation that runs is not the plain Ping");', 'return verdictFor("graphql-query");')] },
  { id: "m205-one-introspection-field-is-enough", mutant: "M205", defect: "a document with one introspection field and other fields is a read", killedBy: [PING_ONLY], edits: [swap(ALLOWLIST, 'found.fields.every((name) => name === "__type" || name === "__schema")', 'found.fields.some((name) => name === "__type" || name === "__schema")')] },

  { id: "m206-timeout-is-eight-seconds", mutant: "M206", defect: "a probe is cut off after 8 seconds and not 30", killedBy: [CEILING], edits: [swap(EXEC_PROBE, "export const TIMEOUT_MS = 30_000;", "export const TIMEOUT_MS = 8000;")] },
  { id: "m328-timeout-is-the-client-timeout", mutant: "M328", defect: "a probe may wait 60 seconds, as long as the client timeout and longer than the deadline of node", killedBy: [CEILING, INNER_READ], edits: [swap(EXEC_PROBE, "export const TIMEOUT_MS = 30_000;", "export const TIMEOUT_MS = 60_000;")] },
  { id: "m206-refusal-ignored", mutant: "M206", defect: "a command that the allowlist refuses is run all the same", killedBy: [NOT_LISTED], edits: [swap(EXEC_PROBE, "  if (!verdict.allowed) return notChecked(`refused: ${verdict.why}`, { refused: true });\n", "")] },
  { id: "m206-repo-check-runs-outside-a-repo", mutant: "M206", defect: "a check that needs a repository runs outside one", killedBy: [NEEDS_REPO], edits: [swap(EXEC_PROBE, '  if (needsRepo && vars.cwd === undefined) return notChecked("this folder is not inside a repository");\n', "")] },
  { id: "m206-cache-ignores-the-folder", mutant: "M206", defect: "the spawn cache is keyed without the folder", killedBy: [PER_FOLDER], edits: [swap(EXEC_PROBE, CACHE_KEY, CACHE_KEY_WITHOUT_FOLDER)] },
  { id: "m206-cache-never-hits", mutant: "M206", defect: "the spawn cache is written but never read", killedBy: [SPAWNED_ONCE], edits: [swap(EXEC_PROBE, "  if (cache?.has(key)) return cache.get(key);\n", "")] },
  { id: "m206-too-old-is-a-warning", mutant: "M206", defect: "a client below its floor is a warning and not broken", killedBy: [TOO_OLD_ROW], edits: [swap(EXEC_PROBE, 'if (onlyTooOld(failures)) return { status: "broken", cause: "too-old"', 'if (onlyTooOld(failures)) return { status: "warn", cause: "too-old"')] },
  { id: "m206-untested-is-broken", mutant: "M206", defect: "a client newer than the tested version is broken and not a warning", killedBy: [UNTESTED_ROW], edits: [swap(EXEC_PROBE, 'if (onlyUntested(failures)) return { status: "warn", cause: "untested"', 'if (onlyUntested(failures)) return { status: "broken", cause: "untested"')] },
  { id: "m206-missing-value-runs-the-command", mutant: "M206", defect: "a placeholder with no value is run as written", killedBy: [FILLED], edits: [swap(EXEC_PROBE, "  if (missing !== undefined) return notChecked(`a value is missing for ${missing}`);\n", "")] },
  { id: "m206-tier-rank-inverted", mutant: "M206", defect: "the session tier runs the rows of a higher tier and the doctor tier runs fewer", killedBy: [TIER_RANK], edits: [swap(TIERS, "RANK[row.tier] <= RANK[tier]", "RANK[row.tier] >= RANK[tier]")] },
  { id: "m206-throwing-probe-stops-the-run", mutant: "M206", defect: "a probe that throws stops the whole check", killedBy: [THROWING_PROBE], edits: [swap(TIERS, '    return { status: "unknown", detail: "the check could not run" };', '    throw new Error("the check could not run");')] },
  { id: "m206-open-group-does-not-trigger", mutant: "M206", defect: "a tool with an unresolved group is not checked again in a session", killedBy: [UNRESOLVED_RUNS], edits: [swap(TIERS, '  for (const group of Object.values(state.groups)) if (group.status !== "resolved") changed.add(group.surface);\n', "")] },
  { id: "m206-version-change-is-no-trigger", mutant: "M206", defect: "a changed tool version does not trigger the detail rows of that tool", killedBy: [VERSION_TRIGGER], edits: [swap(TIERS, "result.version !== undefined && result.version !== state.versions[result.row.surface]", "false")] },
  { id: "m206-slow-rows-run-in-a-session", mutant: "M206", defect: "a slow row runs in the session tier", killedBy: [SLOW_ROWS], edits: [swap(TIERS, "row.tier === \"doctor\" && row.slow !== true && ", 'row.tier === "doctor" && ')] },
  { id: "m206-doctor-forgets-the-date", mutant: "M206", defect: "the doctor tier does not record the date of its check", killedBy: [DATE_RECORDED], edits: [swap(TIERS, 'tier: "doctor", now, dataDir, only });\n  state.session_checked_at = now;', 'tier: "doctor", now, dataDir, only });')] },

  { id: "m207-error-text-of-any-tool", mutant: "M207", defect: "an error text of one tool is recognised for every tool", killedBy: [OWN_TOOL], edits: [swap(CLASSIFY, '(signature.surface === surface || signature.surface === "*") && ', "")] },
  { id: "m207-status-ignored", mutant: "M207", defect: "a signature with a status matches whatever the status is", killedBy: [STATUS_AND_CODE], edits: [swap(CLASSIFY, "const statusOk = signature.status === undefined || signature.status === evidence.status;", "const statusOk = true;")] },
  { id: "m207-code-ignored", mutant: "M207", defect: "a signature with a code matches whatever the code is", killedBy: [STATUS_AND_CODE], edits: [swap(CLASSIFY, "const codeOk = signature.code === undefined || signature.code === evidence.code;", "const codeOk = true;")] },
  { id: "m207-unknown-text-is-a-changed-surface", mutant: "M207", defect: "a text that no signature knows is classed as a changed surface", killedBy: [NOT_GUESSED], edits: [swap(CLASSIFY, "return hit === undefined ? UNKNOWN_CLASS : hit.class;", 'return hit === undefined ? "surface-changed" : hit.class;')] },
  { id: "m207-empty-value-counts-as-present", mutant: "M207", defect: "an empty string counts as a present hook value", killedBy: [MISSING_VALUE], edits: [swap(PAYLOAD, ' && value !== ""', "")] },
  { id: "m207-broken-payload-is-allowed", mutant: "M207", defect: "a hook message that lacks cwd or command is allowed", killedBy: [DENIES], edits: [swap(PAYLOAD, '{ decision: "deny", reason: DENIAL_REASON }', '{ decision: "allow", reason: DENIAL_REASON }')] },
  { id: "m207-payload-values-copied", mutant: "M207", defect: "the finding for a broken hook message copies its values and not only its key names", killedBy: [KEYS_ONLY], edits: [swap(PAYLOAD, 'Object.keys(payload).sort().join(", ")', "JSON.stringify(payload)")] },
  { id: "m207-shell-keys-always-required", mutant: "M207", defect: "a call that is not a shell call needs a command too", killedBy: [SHELL_ONLY], edits: [swap(PAYLOAD, "shell ? (events[`${event}${SHELL_SUFFIX}`] ?? []) : []", "events[`${event}${SHELL_SUFFIX}`] ?? []")] },

  { id: "m208-notice-limit-lifted", mutant: "M208", defect: "the notice limit is 5000 characters and not 500", killedBy: [FIVE_HUNDRED], edits: [swap(NOTICE, "export const NOTICE_LIMIT = 500;", "export const NOTICE_LIMIT = 5000;")] },
  { id: "m208-long-notice-kept-whole", mutant: "M208", defect: "a notice that is too long is shown whole", killedBy: [FIVE_HUNDRED], edits: [swap(NOTICE, "return text.length <= NOTICE_LIMIT ? text : fill(copy.notice.short, vars);", "return text;")] },
  { id: "m208-tool-output-in-the-notice", mutant: "M208", defect: "the notice says what the tool's own failure text says", killedBy: [OWN_WORDS], edits: [swap(NOTICE, "const what = fill(row?.plain.what ?? copy.runtime.what, vars);", "const what = fill(Object.values(group.rows)[0].detail, vars);")] },
  { id: "m208-banner-repeats-every-session", mutant: "M208", defect: "the banner for a newer client repeats every session", killedBy: [NOTICED_ONCE], edits: [swap(NOTICE, "return isUntested(group) && Date.parse(now) - Date.parse(group.noticed_at) >= DAY_MS;", "return isUntested(group);")] },
  { id: "m208-notice-repeats-for-ever", mutant: "M208", defect: "a group that was noticed is noticed again", killedBy: [NOTICED_ONCE], edits: [swap(NOTICE, "  if (group.noticed_at === undefined) return true;\n", "  return true;\n")] },
  { id: "m208-report-keeps-400-lines", mutant: "M208", defect: "a report keeps 400 lines of tool output and not 40", killedBy: [FORTY_LINES], edits: [swap(REDACT, "export const LINE_LIMIT = 40;", "export const LINE_LIMIT = 400;")] },
  { id: "m208-lines-not-cut", mutant: "M208", defect: "the line cut keeps every line", killedBy: [CUT_REPORTED, FORTY_LINES], edits: [swap(REDACT, "lines.slice(0, limit).join", "lines.join")] },
  { id: "m208-tokens-not-redacted", mutant: "M208", defect: "known token shapes are not redacted", killedBy: [TOKEN_SHAPES, FORTY_LINES], edits: [swap(REDACT, '    .replace(TOKENS, "<token>")\n', "")] },
  { id: "m208-emails-not-redacted", mutant: "M208", defect: "email addresses are not redacted", killedBy: [FORTY_LINES], edits: [swap(REDACT, "if (start === at || !EMAIL_DOMAIN.test(text)) continue;", "continue;")] },
  { id: "m208-home-path-not-redacted", mutant: "M208", defect: "the home path is not replaced by a tilde", killedBy: [FORTY_LINES], edits: [swap(REDACT, '  if (typeof home === "string" && home.length > 1) out = out.replaceAll(home, "~");\n', "")] },
  { id: "m208-user-name-inside-words", mutant: "M208", defect: "the user name is replaced inside other words", killedBy: [WHOLE_WORD], edits: [swap(REDACT, "(?<![A-Za-z0-9_])${escape(user)}(?![A-Za-z0-9_])", "${escape(user)}")] },
  { id: "m208-one-letter-user-redacted", mutant: "M208", defect: "a one-letter user name is replaced everywhere", killedBy: [WHOLE_WORD], edits: [swap(REDACT, 'typeof user === "string" && user.length > 1', 'typeof user === "string" && user.length > 0')] },

  { id: "m209-newer-file-exits-1", mutant: "M209", defect: "a state file from a newer Calmer exits with a general error and not 6", killedBy: [NEWER_FILE], edits: [swap(COMMAND, "return refusal(copy.newer, EXIT.incompatible);", "return refusal(copy.newer, EXIT.error);")] },
  { id: "m209-report-leaves-the-group-open", mutant: "M209", defect: "a written report does not mark its group as reported", killedBy: [REPORTED], edits: [swap(COMMAND, '  setStatus(loaded.state, group.id, "reported", now);\n', "")] },
  { id: "m209-floor-group-offers-a-report", mutant: "M209", defect: "a client below its floor is offered a report to send", killedBy: [BELOW_FLOOR], edits: [swap(COMMAND, "  if (!shown.offersReport) return { exit: EXIT.ok, lines: [shown.text], data: { id: group.id, written: false } };\n", "")] },
  { id: "m209-session-check-runs-twice-a-day", mutant: "M209", defect: "a session check runs again within 24 hours", killedBy: [SESSION_ONCE], edits: [swap(COMMAND, '  if (args.includes("--session") && !sessionCheckDue(loaded, now)) return { exit: EXIT.ok, lines: [], data: { ran: false } };\n', "")] },
  { id: "m209-damaged-file-reads-as-empty", mutant: "M209", defect: "a corrupt or unreadable state file reads as nothing changed", killedBy: [DAMAGED], edits: [swap(COMMAND, '  if (loaded.status === "corrupt" || loaded.status === "unreadable") return refusal(copy.damaged, EXIT.error);\n', "")] },

  { id: "m848-the-group-id-accepts-a-path", mutant: "M848", defect: "the group id pattern accepts a slash, a space and a path in its version part", killedBy: [GROUP_ID_REFUSES], edits: [swap(STATE, "export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+$/;", "export const GROUP_ID = /^[a-z]+@.+$/;")] },
  { id: "m848-the-group-id-is-open-at-the-end", mutant: "M848", defect: "the group id pattern stops checking after its first characters", killedBy: [GROUP_ID_REFUSES], edits: [swap(STATE, "export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+$/;", "export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+/;")] },
  { id: "m848-the-group-id-accepts-an-upper-case-tool", mutant: "M848", defect: "the group id pattern accepts an upper-case tool name", killedBy: [GROUP_ID_REFUSES], edits: [swap(STATE, "export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+$/;", "export const GROUP_ID = /^[A-Za-z]+@[A-Za-z0-9._-]+$/;")] },
  { id: "m848-the-group-id-needs-no-version", mutant: "M848", defect: "the group id pattern accepts an id with no version part", killedBy: [GROUP_ID_REFUSES], edits: [swap(STATE, "export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+$/;", "export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]*$/;")] },
  { id: "m848-the-group-id-needs-no-tool", mutant: "M848", defect: "the group id pattern accepts an id with no tool part", killedBy: [GROUP_ID_REFUSES], edits: [swap(STATE, "export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+$/;", "export const GROUP_ID = /^[a-z]*@[A-Za-z0-9._-]+$/;")] },
  { id: "m848-the-group-id-is-not-what-the-state-mints", mutant: "M848", defect: "the group id pattern refuses the ids of rows that have no tool version", killedBy: [GROUP_ID_MINTED], edits: [swap(STATE, "export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+$/;", "export const GROUP_ID = /^[a-z]+@[0-9][A-Za-z0-9._-]*$/;")] },
  { id: "m1045-the-offer-is-missing-after-a-report", mutant: "M1045", defect: "a written report is not followed by the offer to send a fix", killedBy: [OFFER_AFTER_REPORT], edits: [swap(COMMAND, "[fill(copy.reported, { path: written.path }), offer]", "[fill(copy.reported, { path: written.path })]")] },
  { id: "m1046-the-offer-is-printed-twice", mutant: "M1046", defect: "a written report prints the offer twice", killedBy: [OFFER_AFTER_REPORT], edits: [swap(COMMAND, "[fill(copy.reported, { path: written.path }), offer]", "[fill(copy.reported, { path: written.path }), offer, offer]")] },
  { id: "m1047-the-offer-is-printed-before-the-report-line", mutant: "M1047", defect: "the offer comes before the line that names the report", killedBy: [OFFER_AFTER_REPORT], edits: [swap(COMMAND, "[fill(copy.reported, { path: written.path }), offer]", "[offer, fill(copy.reported, { path: written.path })]")] },
  { id: "m1048-the-offer-is-another-approved-text", mutant: "M1048", defect: "the offer is read from a different approved text than CT-REPORT", killedBy: [OFFER_AFTER_REPORT], edits: [swap(`${DRIFT}/copy.mjs`, '.texts["CT-REPORT"]', '.texts["CT-SEND"]')] },
  { id: "m1049-the-offer-follows-a-group-with-no-report", mutant: "M1049", defect: "a group that offers no report is followed by the offer", killedBy: [NO_OFFER_WITHOUT_REPORT], edits: [swap(COMMAND, "lines: [shown.text], data: { id: group.id, written: false } };", "lines: [shown.text, reportOffer()], data: { id: group.id, written: false } };")] },
  { id: "m1249-the-ping-goes-out-as-a-write", mutant: "M1249", defect: "the document check sends its read-only ping as a REST POST, so every session-start probe takes a write slot and is never retried", killedBy: [PING_AS_READ], edits: [swap(`${SCRIPTS}/providers/github/contracts/probes.mjs`, "transport.graphql(body.query, {}, { operationName: body.operationName })", "transport.rest(\"POST\", \"graphql\", { body })")] },
  { id: "m2390-a-failed-token-head-rescans-its-run", mutant: "M2390", defect: "after a token head that does not complete, the scan restarts at every later head of the same word, so a long run of heads costs time in proportion to its square", killedBy: [GLUED_HEADS], edits: [swap(REDACT, "      JWT_HEAD.lastIndex = WORD_RUN.lastIndex;\n", "")] },
  { id: "m2391-an-assignment-key-starts-at-every-boundary", mutant: "M2391", defect: "an assignment key may start at every word boundary inside a hyphenated word, so a long hyphenated word costs time in proportion to its square", killedBy: [HYPHENATED_WORD], edits: [swap(REDACT, "const ASSIGNED = /(?<![A-Za-z0-9_-])(", "const ASSIGNED = /\\b(")] },
  { id: "m2392-the-end-of-an-address-is-kept", mutant: "M2392", defect: "the text after the local part of a redacted address is kept, so the domain is copied back into the report", killedBy: [MATCH_THEN_ADDRESS], edits: [swap(REDACT, "kept = EMAIL_DOMAIN.lastIndex;", "kept = at;")] },
  { id: "m2393-an-at-sign-with-no-local-part-is-an-address", mutant: "M2393", defect: "an at sign with no local part in front of it is replaced as an address", killedBy: [NO_LOCAL_PART], edits: [swap(REDACT, "if (start === at || !EMAIL_DOMAIN.test(text)) continue;", "if (!EMAIL_DOMAIN.test(text)) continue;")] },
  { id: "m2600-a-user-name-of-exactly-six-characters-takes-the-short-rule", mutant: "M2600", defect: "the redactor holds a user name of exactly six characters to the rule of the short names, so a six-character user name with a digit glued to it stays in the report", killedBy: [USER_SIX_EDGE], edits: [swap(REDACT, "const LETTER_ONLY_FROM = 6;", "const LETTER_ONLY_FROM = 7;")] },
  { id: "m2601-the-user-of-an-address-is-kept", mutant: "M2601", defect: "the redactor keeps the user and the password in front of the at sign of an address with a scheme, so a clone address with a login and a password goes into the report", killedBy: [ADDRESS_USER_HIDDEN, THROUGH_BUNDLE], edits: [swap(REDACT, '.replace(USERINFO, "://<user>@")', '.replace(USERINFO, "$&")')] },
  { id: "m2602-the-password-of-an-address-is-kept", mutant: "M2602", defect: "the redactor stops the user part of an address at a colon, so an address with a login and a password is not found and both go into the report", killedBy: [ADDRESS_USER_HIDDEN], edits: [swap(REDACT, "const USERINFO = /:\\/\\/(?!<token>@)[^\\s/?#@]+@(?=[^\\s/?#@])/g;", "const USERINFO = /:\\/\\/(?!<token>@)[^\\s/?#@:]+@(?=[^\\s/?#@])/g;")] },
  { id: "m2603-a-token-in-an-address-becomes-a-user", mutant: "M2603", defect: "the redactor renames a token that stands in the user part of an address to a user, so a report no longer says that a token was there", killedBy: [TOKEN_IN_ADDRESS], edits: [swap(REDACT, "(?!<token>@)", "")] },
  { id: "m2604-a-version-range-is-read-as-a-home-of-another-person", mutant: "M2604", defect: "the redactor reads a tilde in front of a digit as the home of another person, so a version range such as ~1.2.3 is changed in the report", killedBy: [TILDE_KEPT], edits: [swap(REDACT, "~(?=[A-Za-z_])", "~(?=[A-Za-z0-9_])")] },
  { id: "m2605-a-revision-is-read-as-a-home-of-another-person", mutant: "M2605", defect: "the redactor reads a tilde after a word as the home of another person, so a revision such as main~foo or a~b is changed in the report", killedBy: [TILDE_KEPT], edits: [swap(REDACT, "(?<![A-Za-z0-9_~])~", "(?<![~])~")] },
  { id: "m2606-the-home-of-another-person-is-kept", mutant: "M2606", defect: "the redactor keeps the login after a tilde, so the name of another person on the machine goes into the report", killedBy: [OTHER_HOME_HIDDEN, THROUGH_BUNDLE], edits: [swap(REDACT, '.replace(OTHER_HOME, "~<user>")', '.replace(OTHER_HOME, "$&")')] },
  { id: "m2607-a-user-name-in-capitals-is-kept", mutant: "M2607", defect: "the redactor hides a user name of six or more characters only in the case in which it was told, so the same name in capitals with a digit glued to it stays in the report", killedBy: [USER_IN_CAPITALS], edits: [swap(REDACT, "(?![A-Za-z])`, \"gi\")", "(?![A-Za-z])`, \"g\")")] },
  { id: "m3392-the-report-takes-the-home-from-the-environment", mutant: "M3392", defect: "the drift report asks os.homedir for the home to redact, which follows HOME, so with HOME moved the account home path stays in the report", killedBy: [killer("report-account-home", "the drift report hides the account home path when HOME points somewhere else")], edits: [swap(COMMAND, 'import { userInfo } from "node:os";', 'import { homedir, userInfo } from "node:os";'), swap(COMMAND, "home: accountFolder(), user", "home: homedir(), user")] },
  { id: "m3474-a-relapse-keeps-its-old-notice-mark", mutant: "M3474", defect: "a resolved group that breaks again reopens with the time it was announced before, so no notice is due and the owner never hears that the tool broke again", killedBy: [killer("relapse-notice", "a group that resolves and then breaks again is announced again")], edits: [swap(STATE, "    delete group.noticed_at;\n", "")] },
  { id: "m3475-a-relapse-keeps-its-old-dismissal", mutant: "M3475", defect: "a resolved group that was dismissed and breaks again reopens with the time it was dismissed, so the group reads as open and as dismissed at once", killedBy: [killer("relapse-notice", "a dismissed group that resolves and breaks again is announced again and no longer reads as dismissed")], edits: [swap(STATE, "    delete group.dismissed_at;\n", "")] },
  { id: "m3476-a-reported-group-asks-for-a-report", mutant: "M3476", defect: "calmer drift lists a group whose report is already written with the question whether to write a report, so the owner is asked to do a step that is done", killedBy: [killer("command-reported", "a group whose report is already written is listed without the question to write one")], edits: [swap(NOTICE, 'group.status === "reported" ? "" :', 'false ? "" :')] },
  { id: "m3477-the-doctor-check-has-no-plugin-folder", mutant: "M3477", defect: "the doctor drift check does not pass the plugin folder, so the row claude.plugin-manifest has no value for {plugin_root} and is never run in doctor", killedBy: [killer("doctor-vars", "the doctor check names the plugin folder to the Claude plugin check")], edits: [swap(DRIFT_VARS, 'plugin_root: join(skillDir, "..", ".."), ', "")] },
  { id: "m3478-the-doctor-check-has-no-rules-file", mutant: "M3478", defect: "the doctor drift check does not pass the Codex rules file, so the row codex.rules-engine has no value for {rules_file} and is never run in doctor", killedBy: [killer("doctor-vars", "the doctor check names the Codex rules file that init writes to the Codex rules check")], edits: [swap(DRIFT_VARS, ", ...rulesFileVar({ account, env, exists }) })", " })")] },
  { id: "m3479-the-rules-file-ignores-the-codex-home", mutant: "M3479", defect: "the doctor drift check looks for the Codex rules file in the account folder even when CODEX_HOME moves it, so the row checks a file that init did not write", killedBy: [killer("doctor-vars", "a Codex home from the environment decides where the rules file is")], edits: [swap(DRIFT_VARS, "rulesPath({ account, env })", "rulesPath({ account, env: {} })")] },
  { id: "m3480-a-missing-rules-file-is-checked", mutant: "M3480", defect: "the doctor drift check passes a rules file that does not exist, so the Codex rules row runs against nothing and reports a false drift on a machine with no Codex rules", killedBy: [killer("doctor-vars", "a machine with no Codex rules file does not run the rules check and reads it as not checked")], edits: [swap(DRIFT_VARS, "return exists(path) ? { rules_file: path } : {};", "return { rules_file: path };")] },
  { id: "m3551-the-drift-command-has-no-rules-file", mutant: "M3551", defect: "calmer drift check fills only the plugin folder, so the row codex.rules-engine has no value for {rules_file} and the Codex merge rule is never checked by the command", killedBy: [killer("command-vars", "calmer drift check names the plugin folder to the Claude plugin check and the rules file that init writes")], edits: [swap(COMMAND, "...driftVars({ skillDir: SKILL, account, env: ctx.env ?? process.env }), ", 'plugin_root: join(SKILL, "..", ".."), ')] },
  { id: "m3552-the-drift-command-ignores-the-codex-home", mutant: "M3552", defect: "calmer drift check looks for the Codex rules file in the account folder even when CODEX_HOME moves it, so the row checks a file that init did not write or none at all", killedBy: [killer("command-vars", "calmer drift check reads the Codex rules file under the Codex home of the environment")], edits: [swap(COMMAND, "env: ctx.env ?? process.env", "env: {}")] },
];
