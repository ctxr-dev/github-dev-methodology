const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const UPSTREAM = `${SCRIPTS}/providers/github/upstream.mjs`;
const PREVIEW = `${SCRIPTS}/core/contribute/preview.mjs`;
const SEND = `${SCRIPTS}/core/contribute/send.mjs`;
const DUPLICATES = `${SCRIPTS}/core/contribute/duplicates.mjs`;
const PR_TEMPLATE = "plugins/calmer/skills/calmer/assets/contribute/pr.md";
const CLONE = `${SCRIPTS}/core/contribute/clone.mjs`;
const PUSH_SCAN_FILE = `${SCRIPTS}/core/contribute/push-scan.mjs`;
const SCAN_DEDUP_FILE = `${SCRIPTS}/core/contribute/scan-dedup.mjs`;
const COMMIT_CHECKS = `${SCRIPTS}/core/contribute/commit-checks.mjs`;
const OUTCOME_CONTRIBUTION = `${SCRIPTS}/core/outcomes/contribution.mjs`;
const APPLY = `${SCRIPTS}/core/contribute/apply.mjs`;
const ENTRY = `${SCRIPTS}/core/contribute/entry.mjs`;
const PRIVATE_REPORT = `${SCRIPTS}/core/contribute/private-report.mjs`;
const NUMBERS = `${SCRIPTS}/core/contribute/numbers.mjs`;
const RECORD_FILE = `${SCRIPTS}/core/contribute/record.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const UPSTREAM_TEXT = `${SCRIPTS}/core/contribute/upstream-text.mjs`;
const UPSTREAM_TEXT_TEST = "tests/contribute/upstream-text.test.mjs";
const ATTACHED_REPO_FLAG = killer(UPSTREAM_TEXT_TEST, "an attached -R value names the target, with or without an equals sign");
const ATTACHED_REPO_DENIED = killer(UPSTREAM_TEXT_TEST, "a raw comment with an attached -R of the upstream is denied from an own-repository working directory");
const UNMAPPED_TARGET_DENIED = killer(UPSTREAM_TEXT_TEST, "a target that is a placeholder or a variable cannot be mapped, so the text counts as the upstream");
const UNMAPPED_TARGET_MAPS = killer(UPSTREAM_TEXT_TEST, "targetsOf maps only a real owner and repository");
const UNMAPPED_API_DENIED = killer(UPSTREAM_TEXT_TEST, "a GitHub API address that is not a repos path cannot be mapped, so the text counts as the upstream");
const API_ADDRESS_MAPS = killer(UPSTREAM_TEXT_TEST, "targetsOf reads an API address by its repos path only, and an operand of a tool call is never a bare slug");
const API_ADDRESS_FIRST_TWO = String.raw`const found = /^https?:\/\/(?:api\.)?github\.com\/(?:repos\/)?([^/\s]+)\/([^/\s?#]+)/i.exec(text) ?? REST_PATH.exec(text);`;
const FORK_RECORD = `${SCRIPTS}/core/contribute/fork-record.mjs`;
const FORK_RECORD_TEST = "tests/contribute/send-apply-fork-record.test.mjs";
const FORK_IS_RECORDED = killer(FORK_RECORD_TEST, "a send that pushes to the fork records the fork remote under the upstream, so a plain push to it can be found later");
const RECORDED_FORK_IS_THE_VIEWERS = killer(FORK_RECORD_TEST, "the fork that is recorded is the fork of the viewer and never the upstream");
const FORK_WITHOUT_DEFAULT = killer("tests/contribute/upstream-fork-push.test.mjs", "a fork whose default branch is not named is refused before any git push, so the default branch is never touched");
const FORK_DEFAULT_CHECK = `        if (typeof body.default_branch !== "string" || body.default_branch === "") throw new UpstreamRefused("fork_not_ready", \`the fork \${slug} does not name its default branch, so nothing is pushed\`);\n`;
const REPO_FLAG_PATTERN = "const REPO_FLAG = /^(?:-R|--repo)(?:=(.*))?$|^-R(.+)$/;";
const SLUG_GATE = "  return SLUG.test(candidate) ? candidate.toLowerCase() : null;";

const FULL_SHA_ONCE = killer("tests/contribute/full-sha-once.test.mjs", "the pattern of a full commit sha is written once, in the merge judge, and every other module imports it");
const COMMAND = `${SCRIPTS}/commands/contribute.mjs`;
const COMMAND_APPLY_TEST = "tests/contribute/command-apply.test.mjs";
const REFUSES_IN_TERMINAL = killer(COMMAND_APPLY_TEST, "L6: the command refuses send --apply in a terminal when the context names a client or a client binary is an ancestor, and writes nothing");
const ASKS_IN_TERMINAL = killer(COMMAND_APPLY_TEST, "L6: in a terminal with no client the command asks the owner, sends nothing on an n and sends on a y");
const START = `${SCRIPTS}/core/contribute/start.mjs`;
const START_TEST = "tests/contribute/start.test.mjs";
const GUIDE_IS_PRINTED = killer(START_TEST, "start makes the clone, the repo layer, the bundle, the worktree, the lease and the record and touches nothing else");
const SURVIVING_TOKEN_STOPS = killer(START_TEST, "a token that survives in the bundle stops the start before any bundle, worktree or record is written");
const BODY = `${SCRIPTS}/core/contribute/body.mjs`;
const KINDS_LABELLED = killer("tests/contribute/body.test.mjs", "the body labels the three kinds of evidence in order, and the repository template mirrors the labels");
const UNAVAILABLE_NAMED = killer("tests/contribute/send-preview.test.mjs", "E10: a green check record whose live step is unavailable gives a non-draft that names the step and its reason and shows no count for it");
const FAILING_CHECK_STOPS_APPLY = killer("tests/contribute/send-apply.test.mjs", "U3: a check of the commits that fails after the preview stops the apply before any fork, push or pull request");

const PRIVATE_STOP = killer("tests/contribute/preview.test.mjs", "a private string stops the preview with the kind and the place and stores nothing");
const PRIVATE_HIT = killer("tests/contribute/send-preview.test.mjs", "a hit of the private check stops the preview and stores nothing");
const COMMIT_STOP = killer("tests/contribute/preview.test.mjs", "a commit that fails the identity, date or trailer check stops the preview with the amend line and stores nothing");
const PUSH_TO_FORK = killer("tests/contribute/upstream-fork-push.test.mjs", "a push puts the previewed commit on the branch of the fork with one plain command, and a rerun pushes nothing");
const NO_UNLISTED_REMOTE = killer("tests/contribute/upstream-fork-push.test.mjs", "no push of the adapter forces, skips a hook or names an unlisted remote");
const HEAD_OWNER = killer("tests/contribute/upstream-writes.test.mjs", "a pull request is posted with the head owner, the draft flag and maintainer edits, and no label");
const PREVIEW_NO_WRITE = killer("tests/contribute/send-preview.test.mjs", "a fix preview proves red and green, stores one preview and makes no public write");
const ISSUE_PREVIEW_NO_WRITE = killer("tests/contribute/send-preview.test.mjs", "an issue preview needs no clone, no record and no fork and makes no write");
const AI_LINE_IN_BODY = killer("tests/contribute/body.test.mjs", "a pull request body has every section, the proof lines, the record and the AI line");
const AI_LINE_IN_TEMPLATES = killer("tests/contribute/templates.test.mjs", "both asset templates carry the AI line as a line of its own");
const FAILED_SEARCH_STOPS = killer("tests/contribute/flow.test.mjs", "a failed search stops the entry as an error with no write");
const FAILED_SEARCH_TRUSTS_NO_HIT = killer("tests/contribute/entry.test.mjs", "a failed search stops the flow and no hit is trusted");
const INCOMPLETE_SEARCH = killer("tests/contribute/upstream-reads.test.mjs", "a failed search rejects and an incomplete answer is refused as not clean");
const SIGNING_OFF = killer("tests/contribute/clone.test.mjs", "a global config that turns signing on still gives an unsigned commit with the noreply identity in a managed clone");
const SECRET_IN_MESSAGE_STOP = killer("tests/contribute/push-scan.test.mjs", "checkContribution refuses a pull whose commit message holds a token, with every switch on");
const SECRET_IN_DIFF_STOP = killer("tests/contribute/push-scan.test.mjs", "checkContribution refuses a pull whose diff holds a token on an added line, with every switch on");
const LIMITED_MASKER_STOP = killer("tests/contribute/push-scan.test.mjs", "a masker that has not loaded its full pattern list stops the scan before any commit is read");
const UNREADABLE_COMMIT_STOP = killer("tests/contribute/push-scan.test.mjs", "a read that git fails never passes as clean");
const MISSING_COMMIT_STOP = killer("tests/contribute/push-scan.test.mjs", "a commit that git cannot find never passes as clean");
const OVERLAP_TEST = "tests/contribute/push-scan-overlap.test.mjs";
const ONE_LINE_MESSAGE = killer(OVERLAP_TEST, "two rules that hit one token in a commit message give one line named by the lower tier");
const ONE_LINE_DIFF = killer(OVERLAP_TEST, "a hit that only overlaps the token with a wider span still gives one line");
const ONE_LINE_ON_TIE = killer(OVERLAP_TEST, "two rules that hit one token on a diff line give one line named by the lower rule id on a tie");
const CAP_COUNTS_SECRETS = killer(OVERLAP_TEST, "the five-line cap counts secrets, not hits");
const TOUCHING_HITS = killer(OVERLAP_TEST, "hits that only touch end to end are two secrets");
const SPANS_EVERY_HIT = killer(OVERLAP_TEST, "a collapsed secret spans every hit that joined it");
const COMMIT_CHECKS_TEST = "tests/contribute/commit-checks.test.mjs";
const BOTH_DATES = killer(COMMIT_CHECKS_TEST, "one date at +0000 and the other at +0200 still fails");
const AMEND_WITH_WORKTREE = killer(COMMIT_CHECKS_TEST, "an author set by the shell fails the identity check and gets the amend line with the worktree");
const ROUND_PRIVATE_STOP = killer("tests/outcomes/pr-round-contribute.test.mjs", "C217: a reply that holds a private name stops the round when a record names the pull request, and nothing is stored or sent");
const APPLY_SCAN_TEST = "tests/contribute/send-apply-scan.test.mjs";
const APPLY_HANDS_THE_RANGE = killer(APPLY_SCAN_TEST, "apply hands the checks every commit that it pushes, the head that it pushes and the diff of both, before any write");
const APPLY_STOPS_ON_REFUSAL = killer(APPLY_SCAN_TEST, "a refusal of the checks stops apply before any write, prints the refusal as it is and leaves the record previewed");
const SCAN_EVERY_COMMIT = killer(APPLY_SCAN_TEST, "checkContribution scans every commit of the pull, so a token in the first of two commits is refused");
const PRIVATE_REPORT_NO_WRITE = killer("tests/contribute/flow.test.mjs", "a yes or unsure answer gives the private report only and makes no search and no write");
const PRIVATE_REPORT_SAYS_NO_API = killer("tests/contribute/entry.test.mjs", "an unsure answer prints the private report address and the text and calls nothing");

const PRIVATE_CHECK = "if (!privates.ok) lines.push(privateStringsReason(privates));";
const PRIVATE_STRINGS = `${SCRIPTS}/core/contribute/private-strings.mjs`;
const TOKEN_FLOOR = "(exact !== true && text.length < MIN_TOKEN)";
const FLOOR_EVERY_KIND = killer("tests/contribute/private-strings.test.mjs", "every kind that is found as a whole token needs six characters");
const PAIR_AT_ANY_LENGTH = killer("tests/contribute/private-strings.test.mjs", "a single name of fewer than six characters is not checked alone while a pair is checked at any length");
const COMMIT_CHECK = "if (facts.mode === \"pull\") lines.push(...checkCommits({ ...checks, base: facts.baseTip, head: facts.headSha }).lines);";
const SECRET_SCAN = "if (facts.mode === \"pull\") lines.push(...(await scanCommits({ ...checks, commits: facts.commits ?? [] })));";
const MASKER_LOADED = "if (!(await loaded(masker))) return [CANNOT_RUN];";
const UNCHECKED_RANGE = "const unchecked = outcome.unreadable || outcome.tooLarge || outcome.binaryMerge;";
const PUSH_REMOTE = "\"push\", \"--porcelain\", REMOTE,";
const POST_HEAD = "head: `${login}:${branch}`, base, draft,";
const PREVIEW_RETURN = "return issueOnly ? previewIssue({ deps, pre, key, text }) : previewPull({ deps, pre, key, text });";
const AI_LINE = "Assisted by {assistant}.\n";
const SEARCH_FAILURE = "return { ok: false, reason: reasonOf(error) };";
const INCOMPLETE_ANSWER = "body.incomplete_results === true";
const SIGNING_SETTING = "[\"commit.gpgsign\", \"false\"]";
const SCAN_DEDUP_USE = "masker: onePerSecret(masker),";
const DEDUP_ORDER = "const outranks = (a, b) => a.tier - b.tier || (a.rule < b.rule ? -1 : 1);";
const DEDUP_BREAK = "if (cluster.length > 0 && hit.start >= reach) {";
const DEDUP_END = "  const end = cluster.reduce((high, hit) => Math.max(high, hit.end), 0);";
const DATE_CHECK = "if (!UTC_DATE.test(commit.authorDate) || !UTC_DATE.test(commit.committerDate)) failures.push(\"date\");";
const AMEND_WORDS = "const words = [\"git\", \"-C\", quoted(worktree), \"commit\", \"--amend\", \"--reset-author\"];";
const ROUND_PRIVATE_CHECK = "return (text) => checkPrivateStrings(ports, [{ place: \"text\", text }]);";
const APPLY_CHECK_RESULT = "if (!checked.ok) return fail(...checked.lines);";
const APPLY_RANGE = "...gitFacts({ git: deps.git, cwd: record.worktree, base, head })";
const REPORT_BUILT = "const report = buildPrivateReport({ bundle, policy: pre.policy, checks: deps.checks, ports: deps.ports });";
const NO_API_LINE = "Open the page for the user and paste the text below. Do not file it through the API: the user must see the report before it is sent.";
const PULLS_CLOSED_GUARD = "if (preview.mode !== \"issue\" && pre.mode === \"issue\") return pullsClosedStop(pre);";
const PULLS_CLOSED_AFTER_PREVIEW = killer("tests/contribute/apply-pulls-closed.test.mjs", "U4: pull requests that close after the preview stop the apply before the fork, the push and the pull request");
const ISSUE_AFTER_PULLS_CLOSE = killer("tests/contribute/apply-pulls-closed.test.mjs", "U4: an issue preview is still sent when the pull requests close after it");
const OPEN_FILTER = "record.state === \"opened\" && record.id !== id && held.has(record.key)";
const OPEN_WARNS = killer("tests/contribute/start-opened.test.mjs", "L4: a start while another contribution is open warns once, names it and still starts");
const OPEN_NOT_ITSELF = killer("tests/contribute/start-opened.test.mjs", "L4: no warning when no other contribution is open, and a restart of the open one does not warn about itself");
const DONE_NOT_OPEN = killer("tests/contribute/start-opened.test.mjs", "L4: a merged, a closed and a handed-off contribution are not open");
const RELEASED_NOT_OPEN = killer("tests/contribute/start-opened.test.mjs", "L4: a contribution whose record still says opened but whose lease was released is not open");

const COMMAND_START_TEST = "tests/contribute/command-start.test.mjs";
const APPLY_FORM_ONLY = killer("tests/contribute/command.test.mjs", "C177: the apply flag is read only as --apply <id> directly after send, and every other form is a usage failure that prints the usage line");
const ISSUE_NUMBER_KEY = killer(COMMAND_START_TEST, "L8: start takes an issue number as its key and works on fix/issue-<number>");
const BAD_KEYS_REFUSED = killer(COMMAND_START_TEST, "L8: a key that is neither an issue number nor FIX-<number> is a usage failure that writes nothing");
const TRAILER_NAMES_CLIENT = killer(COMMAND_START_TEST, "E12: start tells the agent to end every commit with an Assisted-by trailer that names the detected client");
const TRAILER_FALLBACK = killer(COMMAND_START_TEST, "E12: with no client detected the trailer line names <tool>:<model> for the agent to fill in");
const FIX_LINE_NAMES_TRAILER = killer("tests/contribute/commit-checks.test.mjs", "E12: the Fix line for a missing Assisted-by trailer names the detected client as the tool and leaves the model to the agent");
const APPLY_WITHOUT_TERMINAL = killer("tests/contribute/send-apply.test.mjs", "L7: with no terminal a client binary as an ancestor does not refuse the apply, the hook of the client gates it");
const KEY_PATTERN = "/^(?:FIX-[1-9][0-9]*|[1-9][0-9]*)$/";
const TERMINAL_GATE = "if (deps.isTerminal && ((deps.exec.clientAncestor?.() ?? null) !== null || (deps.client ?? null) !== null)) return fail(NEEDS_YOU);";
const SEND_NUMBERS_TEST = "tests/contribute/send-numbers.test.mjs";
const NUMBERS_TEST = "tests/contribute/numbers.test.mjs";
const STRAY_REFUSED = killer(SEND_NUMBERS_TEST, "E16: a count of tests that the record does not hold stops the preview, names it and stores nothing");
const EVERY_KEY_READ = killer(SEND_NUMBERS_TEST, "E16: the count is read in every free-text key of the pull request");
const PROOF_COUNTS_HELD = killer(SEND_NUMBERS_TEST, "E16: a count that the proof lines hold and numbers that count nothing go through");
const RECORD_COUNTS_HELD = killer(SEND_NUMBERS_TEST, "E16: a count that the check record holds goes through and another one beside it is refused");
const TREE_ID_NOT_A_COUNT = killer(SEND_NUMBERS_TEST, "E16: digits inside the tree id of the record do not make a count true");
const PHRASES_READ = killer(NUMBERS_TEST, "E16: a count of tests or checks that the record does not hold is stray in every kind of phrase");
const OTHER_NUMBERS_FREE = killer(NUMBERS_TEST, "E16: other numbers are the agent's own words and are not stray");
const LEADING_ZEROS = killer(NUMBERS_TEST, "E16: a number is judged by its digits, so leading zeros and a repeated number do not hide it");
const KEYS_ALL_READ = killer(NUMBERS_TEST, "E16: every free-text key of the pull request is read");
const MISSING_KEY_EMPTY = killer(NUMBERS_TEST, "E16: a missing or non-text key and a record without lines are read as empty");
const STRAY_CALL = "const stray = strayCounts({ text, keys: REQUIRED_KEYS.pull, allowed: [proof.red?.line, proof.green?.line, ...recordLines(checked)] });";
const FACTS_FILE = `${SCRIPTS}/core/contribute/facts.mjs`;
const BUNDLE_FILE = `${SCRIPTS}/core/contribute/bundle.mjs`;
const EVIDENCE_FILE = `${SCRIPTS}/core/contribute/evidence.mjs`;
const VERSIONS_TEST = "tests/contribute/versions.test.mjs";
const ADAPTER_VERSION_STORED = killer(VERSIONS_TEST, "E7: start stores the client version that the client adapter reads from the environment");
const NO_VERSION_STAYS_NULL = killer(VERSIONS_TEST, "E7: a client whose adapter states no version is stored with a null version and named unknown in the posted line");
const NO_COMMIT_STORED = killer(VERSIONS_TEST, "E7: the bundle holds the Calmer version and no commit, because an installed copy carries none");
const BOOTSTRAP = `${SCRIPTS}/bootstrap.mjs`;
const PRODUCTION_PORTS = `${SCRIPTS}/bootstrap/production-ports.mjs`;
const UPSTREAM_SIGNATURE = "export function productionUpstream({ home, env = process.env, atomic, exec, assertSendable }) {";
const UPSTREAM_ROOT_GUARD = "if (root === null) throw new Error(NOT_SET_UP);\n    const { createGithubUpstream }";
const UPSTREAM_CALL = "const upstream = productionUpstream({ home, env, atomic: () => view().atomic, exec, assertSendable: seams.assertSendable });";
const NO_ORIGIN_REACHES_UPSTREAM = killer("tests/seams/compose-contribute.test.mjs", "calmer contribute runs from a repository with no origin, and its first call that reaches GitHub targets ctxr-dev/calmer");
const CLIENT_VERSION_READ = "const clientVersionOf = (client, env) => (typeof client?.version === \"function\" ? client.version(env) : null);";
const CALMER_FACT = "calmer: { version: matching(VERSION, calmer.version) },";
const FACTS_CALL = "client: deps.client ?? null, env: deps.env });";
const SEND_KIND_NAMED = killer("tests/contribute/record.test.mjs", "the record module holds the stored name of every kind of a contribution, the send preview among them");

const PRIVATE_STRINGS_SRC = `${SCRIPTS}/core/contribute/private-strings.mjs`;
const MASK_SRC = `${SCRIPTS}/core/secrets/mask.mjs`;
const SCAN_IGNORES_SWITCHES = killer("tests/contribute/push-scan.test.mjs", "the scan reads neither a switch variable of the hooks nor a switch file, so a token is still found");
const PRIVATE_IGNORES_SWITCHES = killer("tests/contribute/private-strings.test.mjs", "the switches of the hooks are never read by the check");
const TITLE_CHECKED_WITH_SWITCH_FILE = killer("tests/contribute/send-preview.test.mjs", "the title is put through the send check while a switch file says the secret check is off");
const SEND_CHECK_IGNORES_SWITCH_VARIABLE = killer("tests/contribute/assert-sendable-switches.test.mjs", "the check that a text may be sent reads no switch of the hooks, so a token is refused while the variable is off");
const ACCOUNT_FROM_DATABASE = killer("tests/contribute/private-strings.test.mjs", "the account is the one of the account database, whatever HOME and USER say");
export const rows = [
  { id: "m214-the-private-strings-check-is-skipped", mutant: "M214", defect: "a contribution is previewed, and so sent, without the private-strings check over its diff, messages, branch and text", killedBy: [PRIVATE_STOP, PRIVATE_HIT], edits: [swap(PREVIEW, PRIVATE_CHECK, PRIVATE_CHECK.replace("!privates.ok", "false"))] },
  { id: "m843-the-floor-of-a-name-is-one-character-too-high", mutant: "M843", defect: "a private name of exactly six characters is not checked, so a six-character owner, repository, login, team, tracker hint, reviewer name or task key goes into a public text", killedBy: [FLOOR_EVERY_KIND], edits: [swap(PRIVATE_STRINGS, TOKEN_FLOOR, TOKEN_FLOOR.replace("< MIN_TOKEN", "<= MIN_TOKEN"))] },
  { id: "m844-the-floor-of-a-name-is-one-character-too-low", mutant: "M844", defect: "a name of five characters is checked as a whole token, so a common short word stops a contribution that holds no private string", killedBy: [FLOOR_EVERY_KIND], edits: [swap(PRIVATE_STRINGS, TOKEN_FLOOR, TOKEN_FLOOR.replace("< MIN_TOKEN", "< MIN_TOKEN - 1"))] },
  { id: "m845-the-floor-holds-for-the-user-name-only", mutant: "M845", defect: "only the user name is held to the floor of six characters, so every short owner, repository, login, team, tracker hint, reviewer name and task key stops a contribution that holds a common word", killedBy: [FLOOR_EVERY_KIND], edits: [swap(PRIVATE_STRINGS, TOKEN_FLOOR, TOKEN_FLOOR.replace("exact !== true &&", "exact !== true && kind === \"user-name\" &&"))] },
  { id: "m846-a-value-that-is-kept-whole-is-held-to-the-floor", mutant: "M846", defect: "a host or a pair of an owner and a repository of fewer than six characters is dropped from the check, so it goes into a public text", killedBy: [FLOOR_EVERY_KIND, PAIR_AT_ANY_LENGTH], edits: [swap(PRIVATE_STRINGS, TOKEN_FLOOR, "(text.length < MIN_TOKEN)")] },
  { id: "m214-the-commit-check-is-skipped", mutant: "M214", defect: "a contribution is previewed, and so sent, without the identity, signature, date and trailer check of every commit it pushes", killedBy: [COMMIT_STOP], edits: [swap(PREVIEW, COMMIT_CHECK, COMMIT_CHECK.replace("facts.mode === \"pull\"", "false"))] },
  { id: "m214-the-secret-scan-of-the-commits-is-skipped", mutant: "M214", defect: "a contribution is previewed, and so sent, without the secret scan of every commit message and every added line that it pushes", killedBy: [SECRET_IN_MESSAGE_STOP, SECRET_IN_DIFF_STOP], edits: [swap(PREVIEW, SECRET_SCAN, SECRET_SCAN.replace("facts.mode === \"pull\"", "false"))] },
  { id: "m214-a-masker-without-its-pattern-list-passes-the-commits", mutant: "M214", defect: "the secret scan of the commits goes on with a masker that has not loaded its full pattern list, so every commit passes as clean", killedBy: [LIMITED_MASKER_STOP], edits: [swap(PUSH_SCAN_FILE, MASKER_LOADED, MASKER_LOADED.replace("!(await loaded(masker))", "false"))] },
  { id: "m214-a-commit-that-git-cannot-read-passes-the-secret-scan", mutant: "M214", defect: "a range of commits that git cannot read gives no finding and no stop, so the secret scan passes what it did not read", killedBy: [UNREADABLE_COMMIT_STOP], edits: [swap(PUSH_SCAN_FILE, UNCHECKED_RANGE, UNCHECKED_RANGE.replace("outcome.unreadable || ", ""))] },
  { id: "m214-a-range-that-git-cannot-find-passes-the-secret-scan", mutant: "M214", defect: "a commit that git cannot find gives no finding and no stop, so the secret scan passes what it did not read", killedBy: [MISSING_COMMIT_STOP], edits: [swap(PUSH_SCAN_FILE, UNCHECKED_RANGE, UNCHECKED_RANGE.replace("outcome.tooLarge || ", ""))] },
  { id: "m215-the-push-goes-to-origin-instead-of-the-fork", mutant: "M215", defect: "the push names the origin remote, which is the upstream, instead of the fork remote", killedBy: [PUSH_TO_FORK, NO_UNLISTED_REMOTE], edits: [swap(UPSTREAM, PUSH_REMOTE, PUSH_REMOTE.replace("REMOTE", "\"origin\""))] },
  { id: "m216-the-pull-request-head-has-no-owner", mutant: "M216", defect: "the pull request is posted with the bare branch as its head, so it names no fork owner", killedBy: [HEAD_OWNER], edits: [swap(UPSTREAM, POST_HEAD, "head: branch, base, draft,")] },
  { id: "m217-the-preview-makes-the-fork", mutant: "M217", defect: "a preview makes the fork of the upstream, which is a public write before the user said yes", killedBy: [PREVIEW_NO_WRITE, ISSUE_PREVIEW_NO_WRITE], edits: [swap(SEND, PREVIEW_RETURN, `await deps.upstream.fork();\n  ${PREVIEW_RETURN}`)] },
  { id: "m218-the-ai-line-is-dropped-from-the-pull-request", mutant: "M218", defect: "the pull request template has no line that says an AI assistant helped", killedBy: [AI_LINE_IN_BODY, AI_LINE_IN_TEMPLATES], edits: [swap(PR_TEMPLATE, AI_LINE, "")] },
  { id: "m219-a-failed-search-is-read-as-no-duplicate", mutant: "M219", defect: "a duplicate search that failed lets the flow go on as if no duplicate was found", killedBy: [FAILED_SEARCH_STOPS, FAILED_SEARCH_TRUSTS_NO_HIT], edits: [swap(DUPLICATES, SEARCH_FAILURE, "void reasonOf(error);")] },
  { id: "m219-an-incomplete-search-answer-is-read-as-clean", mutant: "M219", defect: "a search that GitHub marks as incomplete is taken for a complete and clean answer", killedBy: [INCOMPLETE_SEARCH], edits: [swap(UPSTREAM, INCOMPLETE_ANSWER, INCOMPLETE_ANSWER.replace("=== true", "=== \"never\""))] },
  { id: "m220-the-managed-clone-keeps-the-signing-of-the-user", mutant: "M220", defect: "the managed clone no longer switches commit signing off, so a global signing setting signs the commits of a contribution", killedBy: [SIGNING_OFF], edits: [swap(CLONE, SIGNING_SETTING, SIGNING_SETTING.replace("\"false\"", "\"true\""))] },
  { id: "m690-the-command-reads-no-terminal", mutant: "M690", defect: "send --apply reads the run as no terminal whatever the context says, so a client that runs it in a terminal is not refused and no question is asked", killedBy: [REFUSES_IN_TERMINAL, ASKS_IN_TERMINAL], edits: [swap(COMMAND, "isTerminal: ctx.isTerminal ?? (isatty(0) && isatty(1))", "isTerminal: false")] },
  { id: "m690-the-command-drops-the-named-client", mutant: "M690", defect: "send --apply drops the client that the context names, so a named client in a terminal is not refused", killedBy: [REFUSES_IN_TERMINAL], edits: [swap(COMMAND, "client: ctx.client ?? null,", "client: null,")] },
  { id: "m690-a-client-ancestor-does-not-refuse-the-apply", mutant: "M690", defect: "send --apply in a terminal no longer looks for a client binary among its ancestors, so a client that is only an ancestor is not refused", killedBy: [REFUSES_IN_TERMINAL], edits: [swap(APPLY, "(deps.exec.clientAncestor?.() ?? null) !== null || ", "")] },
  { id: "m691-the-guide-drops-the-archive-rule", mutant: "M691", defect: "the brief that start prints no longer tells the contributor not to archive the OpenSpec change, so the contributor archives what only the maintainer archives", killedBy: [GUIDE_IS_PRINTED], edits: [swap(START, "; do not archive the change, the maintainer does", "")] },
  { id: "m692-start-skips-the-surviving-token-check", mutant: "M692", defect: "start writes the evidence bundle without asking whether a token survives in it", killedBy: [SURVIVING_TOKEN_STOPS], edits: [swap(START, "await assertBundleSendable(bundle, deps.assertSendable);", "")] },
  { id: "m693-the-body-drops-the-maintainer-record-label", mutant: "M693", defect: "the pull request template no longer says that the maintainer runs the check of the head, so the posted body labels two kinds of evidence and not three", killedBy: [KINDS_LABELLED], edits: [swap(PR_TEMPLATE, "- Run by the maintainer: the check of the head that the merge needs anyway.\n", "")] },
  { id: "m694-the-not-run-line-drops-an-unavailable-step", mutant: "M694", defect: "the Not run here line leaves out a step that the record names as unavailable, so a pull request that did not run the live step says that every step ran", killedBy: [UNAVAILABLE_NAMED], edits: [swap(BODY, "const lines = [...record.notRun.map(({ name, reason }) => `- ${name}: ${reason}`), ...record.problems.map((problem) => `- ${problem}`)];", "const lines = record.problems.map((problem) => `- ${problem}`);")] },
  { id: "m695-the-apply-skips-the-check-of-the-commits", mutant: "M695", defect: "send --apply no longer runs the push range and push scan checks over the commits before it pushes", killedBy: [FAILING_CHECK_STOPS_APPLY], edits: [swap(APPLY, "const checked = await deps.checks.checkContribution({ checks: checksArgument({ deps, viewer: pre.viewer, worktree: record?.worktree ?? null }), facts });", "const checked = { ok: true, lines: [] };")] },
  { id: "m696-the-apply-ignores-a-failing-check-of-the-commits", mutant: "M696", defect: "send --apply runs the check of the commits and goes on to push when the check fails", killedBy: [FAILING_CHECK_STOPS_APPLY], edits: [swap(APPLY, "if (!checked.ok) return fail(...checked.lines);", "")] },
  { id: "m840-a-stray-count-is-not-refused", mutant: "M840", defect: "send previews a pull request whose text states a count of tests that the record does not hold", killedBy: [STRAY_REFUSED], edits: [swap(SEND, "if (stray.length > 0) return fail(strayLine(stray));", "")] },
  { id: "m840-the-count-is-read-in-one-key", mutant: "M840", defect: "send reads only the changed key of the pull request for a count, so the same claim in the area, the summary or the wrong text goes through", killedBy: [EVERY_KEY_READ], edits: [swap(SEND, STRAY_CALL, STRAY_CALL.replace("REQUIRED_KEYS.pull", "[\"changed\"]"))] },
  { id: "m840-the-proof-lines-hold-no-count", mutant: "M840", defect: "send does not read the red and green lines of the proof as the record of a count, so a count that the proof holds is refused", killedBy: [PROOF_COUNTS_HELD], edits: [swap(SEND, STRAY_CALL, STRAY_CALL.replace("proof.red?.line, proof.green?.line, ", ""))] },
  { id: "m840-the-check-record-holds-no-count", mutant: "M840", defect: "send does not read the check record as the record of a count, so a count that the record holds is refused", killedBy: [RECORD_COUNTS_HELD], edits: [swap(SEND, STRAY_CALL, STRAY_CALL.replace(", ...recordLines(checked)", ""))] },
  { id: "m840-the-tree-id-holds-a-count", mutant: "M840", defect: "send reads the tree id of the record as a source of counts, so a number that sits in the hash makes a made-up count pass", killedBy: [TREE_ID_NOT_A_COUNT], edits: [swap(SEND, STRAY_CALL, STRAY_CALL.replace("...recordLines(checked)", "block"))] },
  { id: "m841-a-count-after-an-equals-sign-is-not-read", mutant: "M841", defect: "a count that follows a word such as passed or tests and an equals sign is not read as a count", killedBy: [PHRASES_READ], edits: [swap(NUMBERS, "[:=]", "[:]")] },
  { id: "m841-a-failing-count-is-not-read", mutant: "M841", defect: "a count beside the word failing or failed is not read as a count", killedBy: [PHRASES_READ], edits: [swap(NUMBERS, "(?:passed|passing|failed|failing)", "(?:passed|passing)")] },
  { id: "m841-a-count-with-a-word-between-is-not-read", mutant: "M841", defect: "a count with one word between the number and the word tests, as in 7 new tests, is not read as a count", killedBy: [PHRASES_READ], edits: [swap(NUMBERS, "(?:\\\\s+[\\\\p{L}-]+)?", "")] },
  { id: "m841-the-end-of-a-word-counts-as-a-number", mutant: "M841", defect: "the digits at the end of a word such as v2 or es2020 are read as a count of tests", killedBy: [OTHER_NUMBERS_FREE], edits: [swap(NUMBERS, "const FREE_STANDING = \"(?<![\\\\p{L}\\\\p{N}_.])\";", "const FREE_STANDING = \"\";")] },
  { id: "m820-send-does-not-record-the-fork", mutant: "M820", defect: "a send that pushes to the fork does not record the fork remote, so no later push to the fork is found and a plain push from a second clone of the fork passes", killedBy: [FORK_IS_RECORDED], edits: [swap(APPLY, "await recordFork({ deps, fork: pushed.repo });", "")] },
  { id: "m820-the-upstream-is-recorded-as-the-fork", mutant: "M820", defect: "the identity that is recorded for the fork remote is the identity of the upstream, so a plain push to the upstream is denied as a push to the fork and the fork is not found", killedBy: [FORK_IS_RECORDED, RECORDED_FORK_IS_THE_VIEWERS], edits: [swap(FORK_RECORD, "urlIdentity(`https://${HOST}/${fork}.git`)", "urlIdentity(`https://${UPSTREAM_TARGET}.git`)")] },
  { id: "m820-the-fork-is-recorded-without-a-key", mutant: "M820", defect: "the fork remote is recorded with no key, and a record without a key is not written, so a fresh install never records its fork", killedBy: [FORK_IS_RECORDED], edits: [swap(FORK_RECORD, "const key = await ensureKey({ home, atomic });", "const key = null;")] },
  { id: "m841-leading-zeros-hide-a-count", mutant: "M841", defect: "a number is judged by its text and not its digits, so 007 and 7 are two numbers", killedBy: [LEADING_ZEROS], edits: [swap(NUMBERS, "digits.replace(/^0+(?=\\d)/, \"\")", "digits")] },
  { id: "m841-only-the-first-key-is-read", mutant: "M841", defect: "only the first key of the text is read for a count", killedBy: [KEYS_ALL_READ], edits: [swap(NUMBERS, "for (const key of keys) {", "for (const key of keys.slice(0, 1)) {")] },
  { id: "m841-a-missing-key-is-not-read-as-empty", mutant: "M841", defect: "a key that is missing or is not text stops the read with an error instead of being read as empty", killedBy: [MISSING_KEY_EMPTY], edits: [swap(NUMBERS, "typeof text[key] === \"string\" ? text[key] : \"\"", "text[key]")] },
  { id: "m315-the-scan-lists-one-line-per-hit", mutant: "M315", defect: "the secret scan of the commits hands every raw hit on, so one token that several rules hit is listed once for each rule", killedBy: [ONE_LINE_MESSAGE, ONE_LINE_DIFF, CAP_COUNTS_SECRETS], edits: [swap(PUSH_SCAN_FILE, SCAN_DEDUP_USE, "masker,")] },
  { id: "m315-the-higher-tier-names-the-secret", mutant: "M315", defect: "a secret that rules of two tiers hit is named by the tier 2 rule and not the tier 1 rule", killedBy: [ONE_LINE_MESSAGE], edits: [swap(SCAN_DEDUP_FILE, DEDUP_ORDER, DEDUP_ORDER.replace("a.tier - b.tier", "b.tier - a.tier"))] },
  { id: "m315-the-higher-rule-id-names-the-secret", mutant: "M315", defect: "a secret that two rules of one tier hit is named by the higher rule id and not the lower one", killedBy: [ONE_LINE_ON_TIE], edits: [swap(SCAN_DEDUP_FILE, DEDUP_ORDER, DEDUP_ORDER.replace("-1 : 1", "1 : -1"))] },
  { id: "m315-hits-that-only-touch-are-one-secret", mutant: "M315", defect: "two hits where one starts at the end of the other are collapsed into one secret", killedBy: [TOUCHING_HITS], edits: [swap(SCAN_DEDUP_FILE, DEDUP_BREAK, DEDUP_BREAK.replace(">=", ">"))] },
  { id: "m315-a-secret-ends-with-its-first-hit", mutant: "M315", defect: "a collapsed secret ends where its first hit ends, so a longer hit that overlaps it is cut short", killedBy: [SPANS_EVERY_HIT], edits: [swap(SCAN_DEDUP_FILE, DEDUP_END, "  const end = first.end;")] },
  { id: "m66-author-date-is-not-checked", mutant: "M66", defect: "the author date of a commit is not checked, so a commit whose author date is not in UTC passes when its committer date is", killedBy: [BOTH_DATES], edits: [swap(COMMIT_CHECKS, DATE_CHECK, "if (!UTC_DATE.test(commit.committerDate)) failures.push(\"date\");")] },
  { id: "m66-committer-date-is-not-checked", mutant: "M66", defect: "the committer date of a commit is not checked, so a commit whose committer date is not in UTC passes when its author date is", killedBy: [BOTH_DATES], edits: [swap(COMMIT_CHECKS, DATE_CHECK, "if (!UTC_DATE.test(commit.authorDate)) failures.push(\"date\");")] },
  { id: "m146-amend-line-names-no-folder", mutant: "M146", defect: "the amend line that the preview prints names no folder, so it runs in whatever folder the owner is in", killedBy: [AMEND_WITH_WORKTREE], edits: [swap(COMMIT_CHECKS, AMEND_WORDS, "const words = [\"git\", \"commit\", \"--amend\", \"--reset-author\"];")] },
  { id: "m146-amend-line-starts-with-cd", mutant: "M146", defect: "the amend line that the preview prints starts with a cd into the worktree and not with git -C", killedBy: [AMEND_WITH_WORKTREE], edits: [swap(COMMIT_CHECKS, AMEND_WORDS, "const words = [\"cd\", quoted(worktree), \"&&\", \"git\", \"commit\", \"--amend\", \"--reset-author\"];")] },
  { id: "m70-pr-round-skips-the-private-strings-check", mutant: "M70", defect: "a round on a contribution pull request posts its reply with no private-strings check", killedBy: [ROUND_PRIVATE_STOP], edits: [swap(OUTCOME_CONTRIBUTION, ROUND_PRIVATE_CHECK, "return () => ({ ok: true, hits: [] });")] },
  { id: "m23-apply-sends-when-the-checks-refuse", mutant: "M23", defect: "send --apply ignores what the checks say, so a commit message or an added line that holds a secret is pushed", killedBy: [APPLY_STOPS_ON_REFUSAL], edits: [swap(APPLY, APPLY_CHECK_RESULT, "if (checked.ok === undefined) return fail(...checked.lines);")] },
  { id: "m23-apply-checks-an-empty-range", mutant: "M23", defect: "send --apply gives the checks the commits of an empty range, so what it pushes is never scanned", killedBy: [APPLY_HANDS_THE_RANGE], edits: [swap(APPLY, APPLY_RANGE, "...gitFacts({ git: deps.git, cwd: record.worktree, base: head, head })")] },
  { id: "m23-the-scan-covers-only-the-last-commit", mutant: "M23", defect: "the secret scan covers only the last commit of the range that is pushed, so a secret in an earlier commit is pushed", killedBy: [SCAN_EVERY_COMMIT], edits: [swap(PREVIEW, SECRET_SCAN, SECRET_SCAN.replace("facts.commits ?? []", "(facts.commits ?? []).slice(-1)"))] },
  { id: "m71-the-private-report-is-filed-through-the-api", mutant: "M71", defect: "a yes or unsure answer to the safety question files the private report through the API as an issue, so the user never sees it before it is sent", killedBy: [PRIVATE_REPORT_NO_WRITE], edits: [swap(ENTRY, REPORT_BUILT, `${REPORT_BUILT}\n    if (report.ok) await deps.upstream.createIssue({ title: "Private report", body: report.text, since: null, onPosted: () => {} });`)] },
  { id: "m71-the-private-report-drops-the-line-against-the-api", mutant: "M71", defect: "the private report no longer tells the agent not to file it through the API, so an agent that holds the token may send it", killedBy: [PRIVATE_REPORT_SAYS_NO_API], edits: [swap(PRIVATE_REPORT, NO_API_LINE, "Open the page for the user and paste the text below.")] },
  { id: "m827-an-attached-repo-flag-is-not-read", mutant: "M827", defect: "the repository flag in its attached form -Rowner/repo is not read as the target, so a text sent to the upstream from an own-repository working directory is never checked for private strings", killedBy: [ATTACHED_REPO_FLAG, ATTACHED_REPO_DENIED], edits: [swap(UPSTREAM_TEXT, REPO_FLAG_PATTERN, "const REPO_FLAG = /^(?:-R|--repo)(?:=(.*))?$/;")] },
  { id: "m828-a-placeholder-target-is-read-as-a-repository", mutant: "M828", defect: "a target such as repos/{owner}/{repo} or repos/$VAR is read as a repository that is not the upstream, so the text sent to it is never checked for private strings", killedBy: [UNMAPPED_TARGET_DENIED, UNMAPPED_TARGET_MAPS], edits: [swap(UPSTREAM_TEXT, SLUG_GATE, "  return candidate.toLowerCase();")] },
  { id: "m829-a-fork-without-a-default-branch-name-is-pushed-to", mutant: "M829", defect: "a fork whose answer names no default branch is read as ready, so the comparison with the pushed branch is false and the fork's default branch can be pushed to", killedBy: [FORK_WITHOUT_DEFAULT], edits: [swap(UPSTREAM, FORK_DEFAULT_CHECK, "")] },
  { id: "m550-closed-pull-requests-do-not-stop-the-apply", mutant: "M550", defect: "pull requests that closed after the preview do not stop the apply of a pull request, so the fork and the push are made before the pull request is refused", killedBy: [PULLS_CLOSED_AFTER_PREVIEW], edits: [swap(APPLY, PULLS_CLOSED_GUARD, PULLS_CLOSED_GUARD.replace("preview.mode !== \"issue\" && pre.mode === \"issue\"", "false"))] },
  { id: "m550-closed-pull-requests-stop-an-issue-apply", mutant: "M550", defect: "pull requests that closed after the preview stop the apply of an issue too, which the project still takes", killedBy: [ISSUE_AFTER_PULLS_CLOSE], edits: [swap(APPLY, PULLS_CLOSED_GUARD, PULLS_CLOSED_GUARD.replace("preview.mode !== \"issue\" && ", ""))] },
  { id: "m551-an-open-contribution-gives-no-warning", mutant: "M551", defect: "a start while another contribution is open prints no warning", killedBy: [OPEN_WARNS], edits: [swap(START, OPEN_FILTER, "false")] },
  { id: "m551-a-contribution-warns-about-itself", mutant: "M551", defect: "a restart of the open contribution warns about the contribution itself", killedBy: [OPEN_NOT_ITSELF], edits: [swap(START, OPEN_FILTER, "record.state === \"opened\" && held.has(record.key)")] },
  { id: "m551-a-finished-contribution-counts-as-open", mutant: "M551", defect: "a merged, closed or handed-off contribution is warned about as open", killedBy: [DONE_NOT_OPEN], edits: [swap(START, OPEN_FILTER, "record.state !== \"started\" && record.id !== id && held.has(record.key)")] },
  { id: "m551-a-released-lease-counts-as-open", mutant: "M551", defect: "a contribution whose lease was released after the maintainers closed it is still warned about as open", killedBy: [RELEASED_NOT_OPEN], edits: [swap(START, OPEN_FILTER, "record.state === \"opened\" && record.id !== id")] },
  { id: "m830-apply-in-the-wrong-form-prints-no-form", mutant: "M830", defect: "a send --apply that is not the form send --apply <id> prints only the generic usage line and never says how to write it", killedBy: [APPLY_FORM_ONLY], edits: [swap(COMMAND, "args.some(isApplyToken) && !isApplyForm(args)", "false")] },
  { id: "m831-start-refuses-an-issue-number", mutant: "M831", defect: "start refuses an issue number as its key, so the fix/issue-<number> branch cannot be reached", killedBy: [ISSUE_NUMBER_KEY], edits: [swap(COMMAND, KEY_PATTERN, "/^FIX-[1-9][0-9]*$/")] },
  { id: "m832-start-takes-any-digits-as-a-key", mutant: "M832", defect: "start takes 0 or a number with a leading zero as a key", killedBy: [BAD_KEYS_REFUSED], edits: [swap(COMMAND, KEY_PATTERN, "/^(?:FIX-[1-9][0-9]*|[0-9]+)$/")] },
  { id: "m833-start-prints-no-trailer-line", mutant: "M833", defect: "start prints no line about the Assisted-by trailer, so the agent finds out only when the commit check refuses", killedBy: [TRAILER_NAMES_CLIENT, TRAILER_FALLBACK], edits: [swap(START, "end every commit message with the trailer Assisted-by:", "end every commit message with a trailer:")] },
  { id: "m834-the-trailer-line-ignores-the-client", mutant: "M834", defect: "the trailer line of start names <tool> even when a client is detected", killedBy: [TRAILER_NAMES_CLIENT], edits: [swap(START, "${client?.id ?? \"<tool>\"}", "<tool>")] },
  { id: "m835-the-fix-line-omits-the-trailer", mutant: "M835", defect: "the check of the commits does not say which trailer to add when it is missing", killedBy: [FIX_LINE_NAMES_TRAILER], edits: [swap(COMMIT_CHECKS, "failures.includes(\"disclosure\") ? [trailerFix(tool)] : []", "[]")] },
  { id: "m838-apply-without-a-terminal-is-refused-for-a-client", mutant: "M838", defect: "send --apply is refused when a client binary is an ancestor even with no terminal, so an agent can never apply", killedBy: [APPLY_WITHOUT_TERMINAL], edits: [swap(APPLY, TERMINAL_GATE, TERMINAL_GATE.replace("deps.isTerminal && ", ""))] },
  { id: "m994-the-upstream-push-keeps-its-own-sha-pattern", mutant: "M994", defect: "the upstream push check holds its own copy of the full sha pattern, so a change to the pattern in the merge judge leaves the push check on the old one", killedBy: [FULL_SHA_ONCE], edits: [swap(UPSTREAM, 'import { FULL_SHA } from "../../core/merge/judge.mjs";\n', "const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;\n")] },
  { id: "m842-the-client-version-is-never-read", mutant: "M842", defect: "start does not ask the client adapter for its version, so the posted line always says the client is unknown", killedBy: [ADAPTER_VERSION_STORED], edits: [swap(FACTS_FILE, CLIENT_VERSION_READ, "const clientVersionOf = () => null;")] },
  { id: "m842-the-adapter-gets-no-environment", mutant: "M842", defect: "the client adapter is asked for its version with no environment, so a client that reads its version from the environment states none", killedBy: [ADAPTER_VERSION_STORED], edits: [swap(FACTS_FILE, CLIENT_VERSION_READ, "const clientVersionOf = (client) => (typeof client?.version === \"function\" ? client.version({}) : null);")] },
  { id: "m842-the-evidence-drops-the-environment", mutant: "M842", defect: "the evidence collector is not handed the environment of the command, so the version of the client is never found", killedBy: [ADAPTER_VERSION_STORED], edits: [swap(EVIDENCE_FILE, FACTS_CALL, "client: deps.client ?? null });")] },
  { id: "m842-a-missing-version-is-a-word", mutant: "M842", defect: "a client whose adapter states no version is stored with the word unknown as its version and not with null", killedBy: [NO_VERSION_STAYS_NULL], edits: [swap(FACTS_FILE, CLIENT_VERSION_READ, "const clientVersionOf = (client, env) => (typeof client?.version === \"function\" ? client.version(env) ?? \"unknown\" : \"unknown\");")] },
  { id: "m842-the-bundle-keeps-a-commit-field", mutant: "M842", defect: "the bundle holds a commit field again, which an installed copy of Calmer cannot fill", killedBy: [NO_COMMIT_STORED], edits: [swap(BUNDLE_FILE, CALMER_FACT, "calmer: { version: matching(VERSION, calmer.version), commit: null },")] },
  { id: "m1075-an-api-address-is-read-by-its-first-two-segments", mutant: "M1075", defect: "a GitHub API address such as api.github.com/repositories/1234 or api.github.com/user/repos is read as a repository named by its first two path segments, which is never the upstream, so a text sent to it is never checked for private strings", killedBy: [UNMAPPED_API_DENIED, API_ADDRESS_MAPS], edits: [swap(UPSTREAM_TEXT, "const found = API_URL.exec(text) ?? WEB_URL.exec(text) ?? REST_PATH.exec(text);", API_ADDRESS_FIRST_TWO)] },
  { id: "m1076-a-bare-word-of-a-tool-call-is-a-repository", mutant: "M1076", defect: "a word such as user/repos or out/file on a gh api, curl or wget call is read as the owner and name of a repository that is never the upstream, so a text sent by that call is never checked for private strings", killedBy: [UNMAPPED_API_DENIED, API_ADDRESS_MAPS], edits: [swap(UPSTREAM_TEXT, "  const bare = hasPositionalRepo(words);", "  const bare = true;")] },
  { id: "m1077-an-unmapped-target-is-the-working-directory", mutant: "M1077", defect: "a call whose target the reader cannot map, such as gh api orgs/acme/repos or a repository given by its numeric id, is read as a call that names no target, so the remotes of the working directory decide and a text sent to the upstream from an own-repository working directory is never checked", killedBy: [UNMAPPED_API_DENIED, UNMAPPED_TARGET_DENIED], edits: [swap(UPSTREAM_TEXT, "  return named.length === 0 && isApiCall(words) ? [null] : named;", "  return named;")] },
  { id: "m1078-an-unmapped-address-beside-a-mapped-one-is-dropped", mutant: "M1078", defect: "a GitHub address that cannot be mapped to a repository is dropped when the same call names another address that can, so the call is read as aimed at that one repository only and the text sent to the upstream is never checked", killedBy: [UNMAPPED_API_DENIED, API_ADDRESS_MAPS], edits: [swap(UPSTREAM_TEXT, "  return GITHUB_ADDRESS.test(word) ? null : undefined;", "  return undefined;")] },
  { id: "m1115-the-send-kind-changes-its-stored-name", mutant: "M1115", defect: "the send preview kind is spelled with another word, so a stored send preview is refused as no contribution", killedBy: [SEND_KIND_NAMED], edits: [swap(RECORD_FILE, 'export const SEND_KIND = "contribute-send";', 'export const SEND_KIND = "contribute-sent";')] },
  { id: "m847-from-drift-keeps-its-own-group-id", mutant: "M847", defect: "the contribute reader of a drift report defines the pattern of a group id again, so the two copies can drift apart", killedBy: [killer("tests/contribute/group-id-once.test.mjs", "the pattern of a drift group id is written once, in the drift state, and every other module imports it")], edits: [swap(`${SCRIPTS}/core/contribute/from-drift.mjs`, "import { GROUP_ID } from \"../drift/state.mjs\";", "const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+$/;")] },
  { id: "m849-the-merge-trusts-a-record-of-another-account", mutant: "M849", defect: "the merge no longer refuses a head that has no record in the maintainer's own account, so a contributor's record would do", killedBy: [killer("tests/contribute/owner-merge.test.mjs", "a record of the head that sits in the contributor's account is not trusted")], edits: [swap("tests/tools/gate/merge-run.mjs", "if (!verdict.ok) throw new GateError(", "if (false) throw new GateError(")] },
  { id: "m1150-the-upstream-needs-a-repository-with-a-host", mutant: "M1150", defect: "the upstream port refuses to build when the working directory is a repository with no origin, which has the local host, so a calmer contribute run from it cannot reach the upstream", killedBy: [NO_ORIGIN_REACHES_UPSTREAM], edits: [swap(PRODUCTION_PORTS, UPSTREAM_SIGNATURE, UPSTREAM_SIGNATURE.replace("assertSendable }", "assertSendable, identity }")), swap(PRODUCTION_PORTS, UPSTREAM_ROOT_GUARD, UPSTREAM_ROOT_GUARD.replace("root === null", "root === null || identity()?.host === \"local\"")), swap(BOOTSTRAP, UPSTREAM_CALL, UPSTREAM_CALL.replace("assertSendable: seams.assertSendable }", "assertSendable: seams.assertSendable, identity }"))] },
  { id: "m152-the-push-scan-skips-on-the-secrets-variable", mutant: "M152", defect: "the push scan of send --apply returns no line while CALMER_SECRETS is off in the environment, so a token in a commit is sent", killedBy: [SCAN_IGNORES_SWITCHES], edits: [swap(PUSH_SCAN_FILE, "  if (commits.length === 0) return [];\n", "  if (commits.length === 0 || process.env.CALMER_SECRETS === \"off\") return [];\n")] },
  { id: "m152-the-private-strings-check-skips-on-a-switch-file", mutant: "M152", defect: "the private-strings check finds nothing while a switch file says the guard is off, so a private name is sent", killedBy: [PRIVATE_IGNORES_SWITCHES], edits: [swap(PRIVATE_STRINGS_SRC, "  const full = { ...ports, who: ports.who ?? accountOf() };\n", "  if (readSwitches({ home: ports.home }).guard.active) return { ok: true, hits: [], lines: [] };\n  const full = { ...ports, who: ports.who ?? accountOf() };\n"), swap(PRIVATE_STRINGS_SRC, "import { parseRemote } from \"../identity.mjs\";", "import { parseRemote } from \"../identity.mjs\";\nimport { readSwitches } from \"../switch.mjs\";")] },
  { id: "m152-the-title-check-skips-on-a-switch-file", mutant: "M152", defect: "the title of a preview is not put through the send check while a switch file says the secret check is off", killedBy: [TITLE_CHECKED_WITH_SWITCH_FILE], edits: [swap(SEND, "  await deps.assertSendable(rendered.title, { repo: UPSTREAM_SLUG });\n", "  if (!readSwitches({ home: deps.home }).secrets.active) await deps.assertSendable(rendered.title, { repo: UPSTREAM_SLUG });\n"), swap(SEND, "async function lintTexts(", "import { readSwitches } from \"../switch.mjs\";\nasync function lintTexts(")] },
  { id: "m152-the-send-check-skips-on-the-secrets-variable", mutant: "M152", defect: "the check that a text may be sent returns at once while CALMER_SECRETS is off in the environment, so a token is let through", killedBy: [SEND_CHECK_IGNORES_SWITCH_VARIABLE], edits: [swap(MASK_SRC, "  async function assertSendable(text, context = {}) {\n", "  async function assertSendable(text, context = {}) {\n    if (process.env.CALMER_SECRETS === \"off\") return;\n")] },
  { id: "m153-the-private-strings-account-comes-from-the-environment", mutant: "M153", defect: "the private-strings check takes the home and the user name from HOME and USER, so a variable in front of the CLI hides the real home path and name from it", killedBy: [ACCOUNT_FROM_DATABASE], edits: [swap(PRIVATE_STRINGS_SRC, "  const { homedir, username } = userInfo();\n  return { home: homedir, user: username };", "  const { homedir, username } = userInfo();\n  return { home: process.env.HOME ?? homedir, user: process.env.USER ?? username };")] },
];
