const REQUEST = "plugins/calmer/skills/calmer/scripts/core/request";
const STORE = `${REQUEST}/store.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const ASIDE = "tests/request/store-aside.test.mjs";
const CANDIDATES = killer(ASIDE, "damagedStores names the damaged, the unreadable and the foreign-format stores and never a healthy, a new, a held or a missing one");
const WITH_JOURNAL = killer(ASIDE, "moveStoreAside moves the store and its journal to the aside names, keeps every byte and leaves a path where the next write works");
const NO_OVERWRITE = killer(ASIDE, "moveStoreAside never overwrites an earlier aside file and leaves the store and its journal where they are");

const REPAIRABLE = 'const REPAIRABLE = new Set(["damaged", "unreadable", "format"]);';
const CANDIDATE_PUSH = "if (REPAIRABLE.has(state)) found.push({ ...store, state, detail });";
const JOURNAL_FIRST = "const files = [`${path}${JOURNAL_SUFFIX}`, path].filter((file) => existsSync(file));";
const EARLIER_ASIDE = "if (existsSync(asideTarget(file, now))) throw new Error(`calmer: ${asideTarget(file, now)} already exists, so ${path} stays where it is`);";

const RECORD_TESTS = "tests/request/changelog-record.test.mjs";
const RECORD_SOURCE = "plugins/calmer/skills/calmer/scripts/commands/validate-release/request-layer.mjs";
const MISSING_RECORD = "if (!existsSync(recordPath)) return [`${CHANGELOG_RECORD} is missing; the GitHub changelogs must be re-read before this layer ships (${CHANGELOG_DECISION})`];";
const MISSING_SOURCE = "if (!isObject(source)) return [`${label} is missing`];";
const record = (name) => killer(RECORD_TESTS, name);

const BOUNDS = "tests/request/hook-scope-bounds.test.mjs";
const SCOPE_DIR = "plugins/calmer/skills/calmer/scripts";
const bounds = (name) => killer(BOUNDS, name);
const TOGETHER = bounds("RL-3: with a hook budget the login read and the scope read together never get a spawn limit above 30 s");
const HOOK_PATH = bounds("RL-3: the hook path passes its budget on, so no spawn of the scope read runs longer than 30 s");
const GATE_AWAY = bounds("RL-4: the scope read over a gate five minutes away gives up within 30 s of sleep and never sends again");
const FOLLOWS_FRESH = bounds("RL-3: the spawn limit of the scope read follows the time left to the hook deadline and never passes 30 s (no time has passed)");
const FOLLOWS_LATE = bounds("RL-3: the spawn limit of the scope read follows the time left to the hook deadline and never passes 30 s (35 s have passed)");
const HOOK_LIMIT = "Math.min(scopeBudgetMs(ports) ?? LIMITS.hookMaxWaitMs, LIMITS.hookMaxWaitMs)";

const FAST_TESTS = "tests/request/fast-flag.test.mjs";
const LOGIN_TESTS = "tests/request/login-failure.test.mjs";
const DEAD_TESTS = "tests/request/dead-code.test.mjs";
const GLOBAL_FLAG = killer(FAST_TESTS, "RL-5: --fast is a global flag, so the dispatcher takes it before a command sees its arguments");
const FAST_PACING = killer(FAST_TESTS, "RL-5: a transport built with fast sends every write one second after the last, and one built without it slows to eight seconds after the burst");
const FAST_CLI = killer(FAST_TESTS, "RL-5: a CLI run with --fast builds the scheduler with fast, and a run without it does not");
const GATE_NAMED = killer(LOGIN_TESTS, "RL-9: a rate limit on the login read is named as one, ends with exit 3 and prints no stack");
const AUTH_NAMED = killer(LOGIN_TESTS, "RL-9: a login read that fails for another reason still says to run gh auth login, ends with exit 1 and prints no stack");
const LOOP_POLL = killer(DEAD_TESTS, "RL-7: the watch loop takes its poll delay from the request layer and keeps no interval of its own");
const ONE_POLL_HELPER = killer(DEAD_TESTS, "RL-7: the request layer keeps one poll helper, and it reads the interval and the jitter from the limits");
const NO_GUARDED_EXEC = killer(DEAD_TESTS, "RL-8: the transport exports no guarded exec, which nothing outside its own test ever used");
const D080_TEXT = killer("tests/request/decision-text.test.mjs", "RL-10: D080 names the exit code the store-unavailable path really returns and the command that prints the fix");
const LOGIN_FILE = `${SCOPE_DIR}/providers/github/login.mjs`;

const NAMED_OPERATION = killer("tests/request/transport.test.mjs", "a named operation decides whether a GraphQL call is a write, so a read-only ping that carries every shipped document is a read");
const OPERATION_TEXT = killer("tests/request/transport.test.mjs", "a comma, a comment or a string literal cannot make a mutation look like a read, and none of them hides a query");

export const rows = [
  { id: "m760-an-unreadable-store-is-no-repair-candidate", mutant: "M760", defect: "cleanup does not offer a store that cannot be read, such as one with a stray journal, so doctor tells the user to run a repair that skips it", killedBy: [CANDIDATES], edits: [swap(STORE, REPAIRABLE, 'const REPAIRABLE = new Set(["damaged", "format"]);')] },
  { id: "m760-a-foreign-format-store-is-no-repair-candidate", mutant: "M760", defect: "cleanup does not offer a store that another version of calmer made, so the repair that the error names does nothing for it", killedBy: [CANDIDATES], edits: [swap(STORE, REPAIRABLE, 'const REPAIRABLE = new Set(["damaged", "unreadable"]);')] },
  { id: "m760-a-damaged-store-is-no-repair-candidate", mutant: "M760", defect: "cleanup does not offer a damaged store, which is the one case that doctor and the store error send the user to repair", killedBy: [CANDIDATES], edits: [swap(STORE, REPAIRABLE, 'const REPAIRABLE = new Set(["unreadable", "format"]);')] },
  { id: "m760-every-store-is-a-repair-candidate", mutant: "M760", defect: "cleanup offers every store, so a healthy, a new and a held store would be moved aside too", killedBy: [CANDIDATES], edits: [swap(STORE, CANDIDATE_PUSH, "found.push({ ...store, state, detail });")] },
  { id: "m760-the-journal-stays-behind", mutant: "M760", defect: "moving a store aside leaves its journal where it was, so the next store starts beside a journal that belongs to the old file", killedBy: [WITH_JOURNAL], edits: [swap(STORE, JOURNAL_FIRST, "const files = [path].filter((file) => existsSync(file));")] },
  { id: "m760-an-earlier-aside-file-is-not-guarded", mutant: "M760", defect: "moving a store aside does not check for an earlier aside file, so the store is removed after a copy that never happened", killedBy: [NO_OVERWRITE], edits: [swap(STORE, EARLIER_ASIDE, "")] },
  { id: "m761-a-missing-changelog-record-passes", mutant: "M761", defect: "the release check passes when no wave-0 changelog record exists, so the slice ships without anyone having re-read the GitHub changelogs", killedBy: [record("without the wave-0 changelog record the release check fails and names the path")], edits: [swap(RECORD_SOURCE, MISSING_RECORD, "if (!existsSync(recordPath)) return [];")] },
  { id: "m761-a-record-for-another-api-version-passes", mutant: "M761", defect: "the release check accepts a record written for another API version, so bumping the pinned version needs no new read of the changelogs", killedBy: [record("a record for another API version than the transport sends fails and names both")], edits: [swap(RECORD_SOURCE, "record.apiVersion !== transportVersion", "record.apiVersion === undefined")] },
  { id: "m761-a-gap-after-the-version-date-passes", mutant: "M761", defect: "the release check accepts a read that starts after the API version date, so the entries between the version and the first one read stay unread", killedBy: [record("the release check rejects a source that starts after the API version date")], edits: [swap(RECORD_SOURCE, "source.readFrom > record.apiVersion", "false")] },
  { id: "m761-a-missing-source-passes", mutant: "M761", defect: "the release check accepts a record that holds only one of the two changelogs", killedBy: [record("the release check rejects no GraphQL source"), record("the release check rejects no REST source")], edits: [swap(RECORD_SOURCE, MISSING_SOURCE, "if (!isObject(source)) return [];")] },
  { id: "m761-an-uncovered-kind-passes", mutant: "M761", defect: "the release check accepts a record that found nothing of a kind the spec names, such as removed APIs", killedBy: [record("the release check rejects no finding of kind removed"), record("the release check rejects no finding of kind deprecated")], edits: [swap(RECORD_SOURCE, "!covered.has(kind)", "false")] },
  { id: "m762-the-scope-read-ignores-the-hook-limit", mutant: "M762", defect: "the scope read sends its query without the hook limit, so a gate minutes away makes the guard sleep and resend until the hook is killed", killedBy: [GATE_AWAY], edits: [swap(`${SCOPE_DIR}/providers/github/guard/scope-facts.mjs`, "{ owner, name, number }, { hook: true, maxWaitMs: limit })", "{ owner, name, number })")] },
  { id: "m762-the-hook-path-does-not-bound-the-scope-spawns", mutant: "M762", defect: "the hook builds the scope transport without a budget, so a stuck gh process freezes the hook for the full 60 s spawn limit", killedBy: [HOOK_PATH, FOLLOWS_FRESH], edits: [swap(`${SCOPE_DIR}/clients/hook-providers.mjs`, "exec: ports.exec, budgetMs: scopeLimitMs(ports) });", "exec: ports.exec });")] },
  { id: "m762-the-transport-ignores-the-budget", mutant: "M762", defect: "the production transport accepts a budget and then runs gh without it", killedBy: [TOGETHER], edits: [swap(`${SCOPE_DIR}/bootstrap/production-ports.mjs`, "const runner = budgetMs === null ? base : boundedExec(base, budgetMs);", "const runner = base;")] },
  { id: "m762-a-spawn-keeps-its-own-longer-limit", mutant: "M762", defect: "the bounded exec lets a call keep its own 60 s limit when that is longer than what is left of the budget", killedBy: [TOGETHER], edits: [swap(`${SCOPE_DIR}/core/exec.mjs`, "timeout: Math.min(options.timeout ?? left, left)", "timeout: options.timeout ?? left")] },
  { id: "m762-the-hook-limit-is-not-capped", mutant: "M762", defect: "the scope read gets all the time left to the hook deadline, about 39 s, so the login read and the scope read together can pass the 30 s the hook allows", killedBy: [FOLLOWS_FRESH], edits: [swap(`${SCOPE_DIR}/clients/hook-providers.mjs`, HOOK_LIMIT, "scopeBudgetMs(ports) ?? LIMITS.hookMaxWaitMs")] },
  { id: "m762-the-hook-limit-ignores-the-time-left", mutant: "M762", defect: "the scope read always gets 30 s, even when the hook has 4 s left before its deadline", killedBy: [FOLLOWS_LATE], edits: [swap(`${SCOPE_DIR}/clients/hook-providers.mjs`, HOOK_LIMIT, "LIMITS.hookMaxWaitMs")] },
  { id: "m763-the-flag-is-not-taken-as-a-global-flag", mutant: "M763", defect: "the dispatcher reads --fast and then drops it, so a run started with --fast still paces writes at the normal speed", killedBy: [GLOBAL_FLAG, FAST_CLI], edits: [swap(`${SCOPE_DIR}/calmer.mjs`, "else if (arg === GLOBAL_FLAGS.fast) flags.fast = true;", "else if (arg === GLOBAL_FLAGS.fast) flags.fast = false;")] },
  { id: "m763-the-context-ignores-the-flag", mutant: "M763", defect: "the production context builds the transport without the flag of the run, so --fast reaches the context and stops there", killedBy: [FAST_CLI], edits: [swap(`${SCOPE_DIR}/bootstrap.mjs`, "fast: base.flags?.fast === true", "fast: false")] },
  { id: "m763-the-transport-does-not-pass-fast-on", mutant: "M763", defect: "the production transport builds the login scheduler without the fast option, so the flag never reaches the write pacer", killedBy: [FAST_PACING, FAST_CLI], edits: [swap(`${SCOPE_DIR}/bootstrap/production-ports.mjs`, "({ home, host, login, atomic, fast })", "({ home, host, login, atomic })")] },
  { id: "m764-a-gate-is-reported-as-a-login-failure", mutant: "M764", defect: "a rate limit on the login read is reported as a missing gh login, so the user is told to log in again while GitHub only asks for a pause", killedBy: [GATE_NAMED], edits: [swap(LOGIN_FILE, "GATE.test(detail)", "false")] },
  { id: "m764-every-failure-is-reported-as-a-gate", mutant: "M764", defect: "every failed login read is reported as a rate limit, so a user who is not logged in is told to wait", killedBy: [AUTH_NAMED], edits: [swap(LOGIN_FILE, "GATE.test(detail)", "true")] },
  { id: "m764-a-gate-exits-as-a-plain-error", mutant: "M764", defect: "a rate limit on the login read ends with exit 1 instead of exit 3, so a script cannot tell a pause from a failure", killedBy: [GATE_NAMED], edits: [swap(LOGIN_FILE, '{ status, verdict: "secondary" }', '{ status, verdict: "client" }')] },
  { id: "m765-the-watch-loop-keeps-its-own-interval", mutant: "M765", defect: "the watch loop computes its own 60 s plus or minus 15 percent delay, so a change to the shared limit never reaches the watch", killedBy: [LOOP_POLL], edits: [swap(`${SCOPE_DIR}/core/watch/loop.mjs`, "const delay = pollDelayMs(random);", "const delay = Math.round(60_000 * (1 + (random() * 2 - 1) * 0.15));")] },
  { id: "m765-the-poll-helper-ignores-the-limits", mutant: "M765", defect: "the poll helper keeps its own interval instead of the one in the limits", killedBy: [ONE_POLL_HELPER], edits: [swap(`${SCOPE_DIR}/core/request/poll.mjs`, "intervalMs = LIMITS.pollMs", "intervalMs = 30_000")] },
  { id: "m765-the-guarded-exec-comes-back", mutant: "M765", defect: "the unused guarded exec returns to the transport, so dead code that only its own test calls is kept", killedBy: [NO_GUARDED_EXEC], edits: [swap(`${SCOPE_DIR}/providers/github/transport.mjs`, "export function createTransport(", "export const createGuardedExec = () => null;\nexport function createTransport(")] },
  { id: "m765-the-ledger-names-the-old-exit-code", mutant: "M765", defect: "decision D080 says exit 3 and rdm doctor again, so the ledger disagrees with the code and the spec", killedBy: [D080_TEXT], edits: [swap("docs/decisions/requests.md", "exit 7, `calmer doctor` prints the fix", "exit 3, `rdm doctor` prints the fix")] },
  { id: "m1249-any-named-graphql-operation-is-a-read", mutant: "M1249", defect: "the transport treats every named GraphQL operation as a read, so a request that selects a mutation by name skips write pacing and may be retried", killedBy: [NAMED_OPERATION], edits: [swap(`${SCOPE_DIR}/providers/github/transport.mjs`, "return headers.length !== 1 || headers[0][1] !== \"query\";", "return false;")] },
  { id: "m1560-a-comma-is-no-white-space-in-a-graphql-text", mutant: "M1560", defect: "the transport reads a comma as part of a word, so a mutation written after a comma is not seen and a second definition of the name behind a comma is taken for a read", killedBy: [OPERATION_TEXT], edits: [swap(`${SCOPE_DIR}/providers/github/transport.mjs`, String.raw`|#[^\n\r]*|,/g;`, String.raw`|#[^\n\r]*/g;`)] },
  { id: "m1561-a-comment-is-searched-for-operations", mutant: "M1561", defect: "the transport searches comments for operation names, so a comment that names a mutation turns a read into a write and a comment inside a header hides a query", killedBy: [OPERATION_TEXT], edits: [swap(`${SCOPE_DIR}/providers/github/transport.mjs`, String.raw`|#[^\n\r]*|,/g;`, "|,/g;")] },
  { id: "m1562-a-string-is-searched-for-operations", mutant: "M1562", defect: "the transport searches string literals for operation names, so text inside a string can pose as the operation a call names", killedBy: [OPERATION_TEXT], edits: [swap(`${SCOPE_DIR}/providers/github/transport.mjs`, String.raw`|"(?:\\.|[^"\\\n\r])*"|#`, "|#")] },
  { id: "m1563-a-block-string-is-searched-for-operations", mutant: "M1563", defect: "the transport searches block strings for operation names, so a quote inside a block string exposes text that poses as the operation a call names", killedBy: [OPERATION_TEXT], edits: [swap(`${SCOPE_DIR}/providers/github/transport.mjs`, String.raw`"""(?:\\"""|[^"\\]|\\(?!""")|"(?!""))*"""|`, "")] },
];
