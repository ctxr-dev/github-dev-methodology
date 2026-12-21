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

const ENV_TESTS = "tests/request/gh-environment.test.mjs";
const COLOUR_GRAPHQL = killer(ENV_TESTS, "RL-11: a forced colour or TTY variable in the shell never colours the headers or the body of a GraphQL call");
const SHELL_HOST = killer(ENV_TESTS, "RL-11: a GH_HOST of another host in the shell never aims a github.com call at that host");
const LOGIN_READ = killer(ENV_TESTS, "RL-11: the login read returns the login whatever colour, TTY, host or pager the shell forces");
const PINNED = killer(ENV_TESTS, "RL-11: gh never colours, pages or prompts: no forced colour, no TTY, GH_PAGER is cat, PAGER is gone, NO_COLOR and GH_PROMPT_DISABLED are 1");
const CLEAN_SHELL = killer(ENV_TESTS, "RL-11: a clean shell gives the same pinned environment, so the pin never depends on what the shell held");
const TRANSPORT_FILE = `${SCOPE_DIR}/providers/github/transport.mjs`;
const BUDGET_FILE = `${REQUEST}/budget.mjs`;
const SPACING = "const spacing = timing.spacingMs * 2 ** Math.min(timing.maxSpacingShift, recentStrikes(now));";
const JOURNAL_LINE = '  db.exec("PRAGMA journal_mode = DELETE");\n';
const OVERFLOW = "tests/request/pacer-overflow.test.mjs";
const overflow = (name) => killer(OVERFLOW, name);
const FAST_STRIKES = overflow("R5-OU-31: a strike keeps the doubled spacing under --fast, and with no strike --fast is a flat second");
const HERD_SPACED = overflow("R5-OU-35: 150 reservations at one instant never share a slot, never leave the horizon and the rest are refused");
const FAST_HERD = overflow("R5-OU-35: a fast herd keeps one second between slots until the horizon and refuses the rest");
const HEALS = overflow("R5-OU-35: a store whose last slot and next slot are days ahead heals, grants within the horizon and then keeps the spacing");
const STALE_READER = overflow("R5-OU-35: a reader whose clock is one lock wait behind the writer never shares a slot with it");
const DATE_TESTS = "tests/request/retry-after-date.test.mjs";
const DATE_WAIT = killer(DATE_TESTS, "R5-OU-32: a retry-after that is an HTTP-date is the wait from the response date to that date");
const DATE_PAST = killer(DATE_TESTS, "R5-OU-32: an HTTP-date in the past is a wait of zero and still a secondary limit");
const DATE_NO_REFERENCE = killer(DATE_TESTS, "R5-OU-32: an HTTP-date with no readable response date is still a secondary limit, and the gate ladder sets the wait");
const DATE_LOOSE = killer(DATE_TESTS, "R5-OU-32: a retry-after that is neither seconds nor an HTTP-date is still ignored, and so is a loose date");
const DATE_THROUGH = killer(DATE_TESTS, "R5-OU-32: through the whole transport a 429 with an HTTP-date waits for that date before the second request");
const JOURNAL_TESTS = "tests/request/store-journal.test.mjs";
const WAL_SWITCHED = killer(JOURNAL_TESTS, "R5-OU-33: a store file left in WAL is switched to DELETE on open, keeps its rows and leaves no -wal or -shm file");
const WAL_EMPTY = killer(JOURNAL_TESTS, "R5-OU-33: an empty file that was set to WAL before the table existed is switched too");
const WAL_BUSY = killer(JOURNAL_TESTS, "R5-OU-33: a WAL store that another connection still holds open is refused as busy, never used in WAL");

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
  { id: "m2043-the-transport-sends-the-shell-environment", mutant: "M2043", defect: "the transport runs gh with no environment overlay, so a forced colour or a foreign host in the shell colours or misdirects every GitHub call", killedBy: [COLOUR_GRAPHQL, SHELL_HOST], edits: [swap(TRANSPORT_FILE, "timeout: timeoutMs, env })", "timeout: timeoutMs })")] },
  { id: "m2044-the-login-read-sends-the-shell-environment", mutant: "M2044", defect: "the login read runs gh with no environment overlay, so a forced TTY or a foreign host in the shell makes the login unreadable", killedBy: [LOGIN_READ], edits: [swap(LOGIN_FILE, "{ timeout: LOGIN_TIMEOUT_MS, env: ghEnvironment(host) }", "{ timeout: LOGIN_TIMEOUT_MS }")] },
  { id: "m2045-a-forced-colour-is-kept", mutant: "M2045", defect: "the overlay keeps CLICOLOR_FORCE, so gh colours the header names and the body and no header or request id is read", killedBy: [COLOUR_GRAPHQL, PINNED], edits: [swap(TRANSPORT_FILE, "CLICOLOR_FORCE: undefined,", "")] },
  { id: "m2046-a-forced-tty-is-kept", mutant: "M2046", defect: "the overlay keeps GH_FORCE_TTY, so gh writes the output as for a terminal and the body no longer parses", killedBy: [COLOUR_GRAPHQL, PINNED], edits: [swap(TRANSPORT_FILE, "GH_FORCE_TTY: undefined,", "")] },
  { id: "m2047-the-host-of-the-shell-is-kept", mutant: "M2047", defect: "the overlay does not name the host, so a GH_HOST of the shell aims a github.com call at another host", killedBy: [SHELL_HOST, LOGIN_READ], edits: [swap(TRANSPORT_FILE, "GH_HOST: host ?? GITHUB_HOST,", "")] },
  { id: "m2047-a-transport-without-a-host-names-no-host", mutant: "M2047", defect: "a transport built without a host sends GH_HOST as null, so gh is aimed at a host called null", killedBy: [SHELL_HOST], edits: [swap(TRANSPORT_FILE, "GH_HOST: host ?? GITHUB_HOST,", "GH_HOST: host,")] },
  { id: "m2048-the-pager-of-the-shell-is-kept", mutant: "M2048", defect: "the overlay keeps PAGER, so gh may hand its output to the pager of the shell", killedBy: [PINNED], edits: [swap(TRANSPORT_FILE, "PAGER: undefined,", "")] },
  { id: "m2048-gh-pager-is-not-cat", mutant: "M2048", defect: "the overlay unsets GH_PAGER instead of setting it to cat, so gh uses the pager of the shell configuration", killedBy: [PINNED], edits: [swap(TRANSPORT_FILE, 'GH_PAGER: "cat"', "GH_PAGER: undefined")] },
  { id: "m2049-colour-is-not-switched-off", mutant: "M2049", defect: "the overlay does not set NO_COLOR, so a colour setting of the shell or the gh configuration can colour the output", killedBy: [PINNED, CLEAN_SHELL], edits: [swap(TRANSPORT_FILE, 'NO_COLOR: "1",', "")] },
  { id: "m2050-prompts-are-not-switched-off", mutant: "M2050", defect: "the overlay does not set GH_PROMPT_DISABLED, so gh may stop and wait for an answer that nobody gives", killedBy: [COLOUR_GRAPHQL, PINNED], edits: [swap(TRANSPORT_FILE, 'GH_PROMPT_DISABLED: "1",', "")] },
  { id: "m2740-fast-ignores-the-strikes", mutant: "M2740", defect: "--fast spaces writes by a flat second even while a secondary limit was answered in the last 30 minutes, so the run keeps sending at full speed into a host that just asked it to slow down", killedBy: [FAST_STRIKES], edits: [swap(BUDGET_FILE, SPACING, "const spacing = fast ? timing.spacingMs : timing.spacingMs * 2 ** Math.min(timing.maxSpacingShift, recentStrikes(now));")] },
  { id: "m2741-a-queue-past-the-horizon-is-granted", mutant: "M2741", defect: "the pacer grants a slot beyond the 256 second horizon, so a herd of processes ends on one shared slot and sends several writes at one instant", killedBy: [HERD_SPACED, FAST_HERD], edits: [swap(BUDGET_FILE, "paced - now > horizonMs || ", "")] },
  { id: "m2742-a-last-slot-days-ahead-is-trusted", mutant: "M2742", defect: "the pacer trusts a last write slot that is days ahead, so a clock that jumped back refuses every write until it catches up", killedBy: [HEALS], edits: [swap(BUDGET_FILE, "const lastStart = last > now + horizonMs + timing.staleMarginMs ? 0 : last;", "const lastStart = last;")] },
  { id: "m2743-the-stale-margin-is-gone", mutant: "M2743", defect: "the pacer treats a last slot as corrupt as soon as it is ahead of a clock that was read before a lock wait, so a late reader ignores a real slot and shares it", killedBy: [STALE_READER], edits: [swap(BUDGET_FILE, " + timing.staleMarginMs", "")] },
  { id: "m2744-a-date-retry-after-is-ignored", mutant: "M2744", defect: "a Retry-After given as an HTTP-date is read as no wait at all, so the scheduler sends again into a block the server said lasts minutes", killedBy: [DATE_WAIT, DATE_THROUGH], edits: [swap(TRANSPORT_FILE, "if (!Number.isFinite(until)) return undefined;", "return undefined;")] },
  { id: "m2745-a-past-date-is-a-negative-wait", mutant: "M2745", defect: "a Retry-After date before the response date gives a negative wait instead of none", killedBy: [DATE_PAST], edits: [swap(TRANSPORT_FILE, "Math.max(0, until - sent)", "until - sent")] },
  { id: "m2746-a-date-with-no-response-date-sets-no-gate", mutant: "M2746", defect: "a Retry-After date with no readable response date is taken for no Retry-After, so a plain 403 is no gate and no retry", killedBy: [DATE_NO_REFERENCE], edits: [swap(TRANSPORT_FILE, "return Number.isFinite(sent) ? Math.max(0, until - sent) : null;", "return Number.isFinite(sent) ? Math.max(0, until - sent) : undefined;")] },
  { id: "m2747-a-loose-date-is-read", mutant: "M2747", defect: "any text that Date.parse accepts is a Retry-After date, so a loose or guessed date sets a wait that the server never gave", killedBy: [DATE_LOOSE], edits: [swap(TRANSPORT_FILE, 'HTTP_DATE.test(text ?? "") ? Date.parse(text) : Number.NaN', "Date.parse(text)")] },
  { id: "m2748-the-journal-mode-is-not-set", mutant: "M2748", defect: "opening the store never sets the journal mode, so a file left in WAL stays in WAL and grows -wal and -shm files beside it", killedBy: [WAL_SWITCHED, WAL_EMPTY, WAL_BUSY], edits: [swap(STORE, JOURNAL_LINE, "")] },
];
