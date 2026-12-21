const AUTHORITY = "plugins/calmer/skills/calmer/scripts/core/authority";
const MATRIX = `${AUTHORITY}/lock-matrix.mjs`;
const JUDGE = `${AUTHORITY}/lock-judge.mjs`;
const GATE = `${AUTHORITY}/apply-gate.mjs`;
const ENGINE = `${AUTHORITY}/decide-engine.mjs`;
const SEVERITY = `${AUTHORITY}/severity.mjs`;
const ENDPOINT = `${AUTHORITY}/gh-endpoint.mjs`;
const API = `${AUTHORITY}/gh-api.mjs`;
const OPERATIONS = `${AUTHORITY}/gh-operations.mjs`;
const FACTS = `${AUTHORITY}/lock-facts.mjs`;
const UNWRAP = `${AUTHORITY}/unwrap.mjs`;

const TERMINAL_TEST = "tests/authority/terminal-ask.test.mjs";
const APPLY_TEST = "tests/authority/lock-apply.test.mjs";
const ENDPOINT_TEST = "tests/authority/gh-endpoint.test.mjs";
const API_TEST = "tests/authority/gh-api.test.mjs";
const DENY_TEST = "tests/authority/rows-deny-gh.test.mjs";
const ASK_TEST = "tests/authority/rows-ask-github.test.mjs";
const GENERIC_TEST = "tests/authority/generic-asks.test.mjs";
const ADMIN_TEST = "tests/authority/gh-admin-asks.test.mjs";
const GENERIC_ASKS = `${AUTHORITY}/generic-asks.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const R6A_UNIT = "tests/authority/raw-tokens-spellings.test.mjs";
const R6A_HOOK = "tests/authority/raw-program-spellings-hook.test.mjs";
const ADMIN_EVERY_ROW = killer(ADMIN_TEST, "every gh admin row asks under every authority value, and it reads no setting to do so");
const ADMIN_NAMED = killer(ADMIN_TEST, "the named probe commands of the review are no longer allowed");
const ADMIN_WRAPPED = killer(ADMIN_TEST, "an admin command inside a wrapper is still asked");
const ALWAYS_DENY_TEST = "tests/authority/always-deny-data.test.mjs";
const ALWAYS_DENY_ROWS_GH = `${AUTHORITY}/rows-deny-gh.mjs`;
const ALWAYS_DENY_EVERY_ROW = killer(ALWAYS_DENY_TEST, "every always-deny row of every form is denied under every authority value");
const ALWAYS_DENY_NAMED = killer(ALWAYS_DENY_TEST, "a graphql row that the data names always-deny is denied, and a similar name the data does not list is only asked");
const ALWAYS_DENY_REST = killer(ALWAYS_DENY_TEST, "a rest row that the data names always-deny is denied for its method and route only");
const CONTRIBUTE_FACTS = `${AUTHORITY}/contribute-facts.mjs`;
const CONTRIBUTE_PUSH = `${AUTHORITY}/contribute-push.mjs`;
const CONTRIBUTE_PUSH_TEST = "tests/authority/rows-contribute-push.test.mjs";
const COMMON_DIR_ALONE_DENIES = killer(CONTRIBUTE_PUSH_TEST, "a worktree of the managed clone is denied by its git common dir alone, with no fork identity held");
const FACTS_READ_THE_COMMON_DIR = killer(CONTRIBUTE_PUSH_TEST, "the facts read the common dir with git and compare the real path");
const SECOND_CLONE_DENIED = killer(CONTRIBUTE_PUSH_TEST, "a second clone of the fork made elsewhere is denied by the identity of its push url");
const FORK_URL_DENIED = killer(CONTRIBUTE_PUSH_TEST, "a push to the url of the fork from any repository is denied");
const MANAGED_CLONE_BY_COMMON_DIR = "managedClone: common !== undefined && inClones(resolve(where, common)),";
const MANAGED_OR_FORK_PUSH = "return facts.managedClone || facts.targetsFork(command.operands.map(valueOf));";

const QUESTION = `${AUTHORITY}/preview-question.mjs`;
const ITERATIONS_TEST = "tests/authority/iterations-gate.test.mjs";
const ITERATIONS_ASKS = killer(ITERATIONS_TEST, "the apply of an iterations preview asks on Claude and OMP and the question names the project, the field and every added iteration");
const ITERATIONS_COMMAND = killer(ITERATIONS_TEST, "the apply on Codex is a deny that names the iterations command of this preview and what it would do");
const ITERATIONS_RULE = killer(ITERATIONS_TEST, "decide on the apply call of an iterations preview asks on Claude and OMP, denies on Codex and names the iterations rule");
const ITERATIONS_FIELD = killer(ITERATIONS_TEST, "a preview for a field other than the default names that field in the question and in the command");
const ITERATIONS_REFUSED = killer(ITERATIONS_TEST, "a stored iterations preview without a valid project, field, count, kept number or list of iterations is refused and shows no question");
const ITERATIONS_BUILDER = '"config-move": moveQuestion, "iterations-extend": iterationsQuestion };';
const ITERATIONS_COMMAND_USE = '"iterations-extend": (preview) => "calmer iterations extend --count "';
const ITERATIONS_RULE_USE = 'rule: "apply-iterations-extend"';
const ITERATIONS_FIELD_FLAG = '(field === "Iteration" ? "" : " --field \'" + field + "\'")';
const ITERATIONS_PROJECT_CHECK = "PROJECT_URL.test(project)";
const ITERATIONS_FIELD_CHECK = "FIELD_NAME.test(field)";
const ITERATIONS_COUNT_CHECK = "added.length !== count";

const SECRETS_ONLY = `${AUTHORITY}/decide-secrets-only.mjs`;
const SECRETS_ONLY_TEST = "tests/authority/decide-secrets-only.test.mjs";

const SENDS_DENIED = killer(SECRETS_ONLY_TEST, "a send that the scan finds anchored is denied as a secret on every client, with no lock row among the findings");
const WRAPPED_SENDS = killer(SECRETS_ONLY_TEST, "a wrapped send is found and scanned as the command that runs");
const UNREADABLE_DENIED = killer(SECRETS_ONLY_TEST, "a call whose command cannot be read is denied as a send that cannot be checked, on every client");
const NO_SCAN_FUNCTION = killer(SECRETS_ONLY_TEST, "with no scan function nothing is judged: every send and every unreadable call is allowed");
const MCP_SCANNED = killer(SECRETS_ONLY_TEST, "an MCP call has its fields scanned and no write-tool question, and a file call is not judged");
const BROKEN_CALL_DENIED = killer(SECRETS_ONLY_TEST, "a call that cannot be judged is denied, and an unknown client is refused as the locks refuse it");
const SECRETS_ONLY_UNREADABLE_USE = "...unreadableFindings(unresolved), ";
const SECRETS_ONLY_KINDS = 'new Set(["variable-command", "unresolved-carrier"])';
const SECRETS_ONLY_SEND_SCAN = "...(await sendFindings(units, { ...context, units }))";
const SECRETS_ONLY_MCP = "mcp: mcpSendFindings";
const SECRETS_ONLY_NO_SCAN_GATE = 'if (typeof context.outbound !== "function") return finalize(await unscannedFindings(rawCall, context), context);';
const SECRETS_ONLY_FAILURE = "finalize([failure()], context)";
const PAUSED_PUSH_TEST = "tests/authority/decide-secrets-only-push.test.mjs";
const IDENTIFY_TEST = "tests/authority/contribute-identify.test.mjs";
const DECIDE_DEFAULTS = `${AUTHORITY}/decide-defaults.mjs`;
const PAUSED_CLONE_PUSH_DENIED = killer(PAUSED_PUSH_TEST, "while the guard is paused a plain push from a managed clone is denied by the plain-push rule, in every form of the call");
const UNSCANNED_CLONE_PUSH_DENIED = killer(PAUSED_PUSH_TEST, "a push from a managed clone is denied with no scan function too, so the secrets switch does not lift it");
const PAUSED_FORK_PUSH_DENIED = killer(PAUSED_PUSH_TEST, "a push that names a fork the facts hold is denied from any repository while the guard is paused");
const PAUSED_FACT_FAILURE_DENIED = killer(PAUSED_PUSH_TEST, "a fact that cannot be read denies the push, and a context with no exec port judges no push");
const IDENTIFY_URLS = killer(IDENTIFY_TEST, "the facts compare the push urls of the remotes through the identify function they are given");
const IDENTIFY_OPERANDS = killer(IDENTIFY_TEST, "the facts compare the operands of a push through the identify function they are given");
const IDENTIFY_FORWARDED = killer(IDENTIFY_TEST, "the production context hands the identify function of its context to the facts");
const SECRETS_ONLY_PUSH_USE = "...pushFindings(units, context), ";
const SECRETS_ONLY_UNSCANNED_PUSHES = "pushFindings(unwrapped(call, context).units, context)";
const SECRETS_ONLY_HOME = "context.calmerHome ?? context.protectedFacts?.calmerHome";
const FACTS_IDENTIFY_USE = "[...pushUrls(), ...operands].map(identify)";
const DEFAULTS_IDENTIFY_FORWARD = "identify: context.identifyRemote";

const PLAIN_ROUTE = killer(ENDPOINT_TEST, "a plain route is kept, and leading and trailing slashes, a query and a fragment are cut");
const FULL_URL = killer(ENDPOINT_TEST, "a full URL is the route that its host serves");
const ENTERPRISE_URL = killer(ENDPOINT_TEST, "a GitHub Enterprise Server URL is read without the mount path of its API");
const MOUNT_OF_A_URL = killer(ENDPOINT_TEST, "a mount path is cut only from a URL and only as a whole prefix");
const CANONICAL_ROUTE = killer(ENDPOINT_TEST, "dot segments, repeated slashes and escaped letters, digits and marks resolve to the route that a server reads");
const KEPT_AS_WRITTEN = killer(ENDPOINT_TEST, "an escaped slash, an escaped percent sign and a malformed escape stay as written");
const AT_SIGN_IS_HEAD = killer("tests/authority/lock-rows.test.mjs", "the alias @ names the checked-out branch like HEAD");
const HEAD_ALIAS_USE = '.replace(HEAD_ALIAS, "HEAD")';
const PATTERN_IS_UNRESOLVED = killer("tests/authority/lock-rows.test.mjs", "a pattern refspec can reach the default branch");
const PATTERN_USE = "if (PATTERN.test(target)) return null;";
const SHORT_FORM_IS_UNRESOLVED = killer("tests/authority/lock-rows.test.mjs", "a short ref name that git completes to a branch can be the default branch");
const SHORT_FORM_USE = "if (SHORT_BRANCH_FORM.test(target)) return null;";
const SCOPE = `${AUTHORITY}/lock-scope.mjs`;
const OWN_PULL_SCOPED = killer("tests/authority/lock-rows.test.mjs", "scoped pull request steps stay on the leased branch, in the base repository, by the authenticated login");
const REF_WRITES = `${AUTHORITY}/ref-writes.mjs`;
const FORCE_OPTION_FORCES = killer("tests/authority/ref-writes.test.mjs", "the force option forces every refspec of a fetch and of a pull");
const FORCED_FETCH_DENIED = killer("tests/authority/rows-ref-fixtures.test.mjs", "a live lease on an unpushed branch denies every write of the table");
const PATTERN_DESTINATION = killer("tests/authority/ref-writes.test.mjs", "a forced refspec whose destination is a pattern can overwrite every branch");
const FIND_EXEC_UNWRAPPED = killer("tests/authority/unwrap.test.mjs", "find runs the command of each -exec, -execdir, -ok and -okdir clause");
const FIND_PUSH_JUDGED = killer("tests/authority/lock-rows.test.mjs", "find -exec runs a push");
const FIND_BRANCH = 'else if (name === "find" || name === "gfind") visitFind(state, scope, segment, stdin);';
const FIND_PRIMARIES = 'new Set(["-exec", "-execdir", "-ok", "-okdir"])';
const FIND_FIRST_CLAUSE = "if (FIND_EXEC.has(word.value)) clause = [];";
const FIND_PLUS = ' || (word.value === "+" && clause.at(-1)?.value === "{}")';
const ROUTE_IN_BOTH_READERS = killer(API_TEST, "give the endpoint of the plain call, in both readers");
const GRAPHQL_IN_BOTH_READERS = killer(API_TEST, "is the graphql endpoint, in both readers");
const APPROVAL_BY_URL = killer(DENY_TEST, "review-approve: a full URL, a GitHub Enterprise URL, a shouted scheme and a fragment");
const EDIT_BY_URL = killer(DENY_TEST, "comment-edit and barrier: the routes of a comment edit");
const UNREADABLE_BY_URL = killer(DENY_TEST, "api-unreadable: a deciding field that cannot be read is denied through a URL");
const CANONICAL_DENY = killer(DENY_TEST, "dot segments, repeated slashes and escaped letters name the same approval, comment edit, ruleset or unreadable field");
const CANONICAL_MISS = killer(DENY_TEST, "an escaped slash, a dot segment that leaves the route and a malformed escape do not name an approval");
const RESOLVE_BY_URL = killer(ASK_TEST, "thread-resolve: a full URL, a GitHub Enterprise URL, a shouted scheme, a fragment and a dot segment");
const WRITE_BY_URL = killer(GENERIC_TEST, "a non-GET gh api call asks, a read passes and the method default follows the fields");

const ROW_READER_ENDPOINT = 'const endpoint = endpointOf(valueOf(command.operands[0] ?? ""));';
const OPERATION_READER_ENDPOINT = "endpointOf(command.operands[0].value)";
const SERVER_PATTERN = "const SERVER = /^https?:\\/\\/[^/?#]*/i;";
const MOUNT_PATTERN = "const ENTERPRISE_REST = /^api\\/v3\\//;";
const ESCAPE_PATTERN = "const ESCAPE = /%([0-9a-f]{2})/gi;";
const ROUTE_STOP = "text.search(/[?#]/)";
const PLAIN_RETURN = "if (!SERVER.test(text)) return routeOf(text);";
const MOUNT_CUT = 'route === ENTERPRISE_GRAPHQL ? "graphql" : route.replace(ENTERPRISE_REST, "")';
const PARENT_SEGMENT = 'if (segment === "..") segments.pop();';
const KEPT_SEGMENT = 'else if (segment !== "" && segment !== ".") segments.push(segment);';
const ESCAPE_DECODED = "return UNRESERVED.test(character) ? character : escape;";

const MATRIX_MARK = killer(TERMINAL_TEST, "the matrix marks the deny of an ask that the client cannot show, and no other answer");
const FINDING_MARK = killer(TERMINAL_TEST, "a lock finding says it came from an ask only when the client could not show that ask");
const VERDICT_MARK = killer(TERMINAL_TEST, "a verdict that denies only because the client cannot show its ask says so, on every such client");
const REAL_DENY = killer(TERMINAL_TEST, "a verdict with a deny that is not an ask never says it was asked, whatever the order of the findings");
const WORD_DENY = killer(TERMINAL_TEST, "a deny of a word that the shell builds is a real deny, though it carries the mapped marker");
const ROW_ASK = killer(TERMINAL_TEST, "an ask of any row that the engine turns into a deny says so, and a row deny beside it takes the mark away");
const APPLY_MARK = killer(APPLY_TEST, "an apply that the client cannot show as a question comes from an ask, and an apply that the gate refuses does not");

const MATRIX_DENY = 'return { decision: "deny", reason: terminalReason(rule, label, outcome, command), mapped: true };';
const NEVER_DENY = 'if (authority === "never") return { decision: "deny", reason: neverReason(rule, meta) };';
const LOCK_FINDING = "mapped: true, ...askMark(result), ...extra };";
const FIXED_FINDING = "mapped: true, ...askMark(result), action: fixed.label";
const ENGINE_DENY = 'return { ...finding, decision: "deny", reason, mapped: true, fromAsk: true };';
const ASK_RANK = "(SEVERITY.ask + SEVERITY.deny) / 2";
const VERDICT_MARKED = "return top.fromAsk === true ? { ...verdict, asked: true } : verdict;";
const SEND_FORMS = "plugins/calmer/skills/calmer/assets/guard/send-forms.json";
const CURL_CONFIG_DENIED = killer("tests/authority/send-config-hook.test.mjs", "a seeded token in the config file that curl is told to read is denied by the outbound scan");
const CURL_CONFIG_OPTIONS = '            "json",\n            "K",\n            "config"\n          ]';

const DEFAULTS = `${AUTHORITY}/decide-defaults.mjs`;
const VANISHED_HOOK_TEST = "tests/authority/hook-vanished.test.mjs";
const VANISHED_HOOK_CALLS = killer(VANISHED_HOOK_TEST, "a real hook call denies a merge, asks for a locked push and passes an ordinary call");
const VANISHED_HOOK_RESTORE = killer(VANISHED_HOOK_TEST, "a real hook call asks before a write of new settings, and a client that cannot ask denies it");
const VANISHED_HOOK_CONTROL = killer(VANISHED_HOOK_TEST, "a sentinel that names a home with settings, and no sentinel at all, are not the vanished state");
const VANISHED_HOOK_STATE = killer(VANISHED_HOOK_TEST, "a sentinel that cannot be read counts as the vanished state, and a state that the caller gives is not replaced");
const STATE_IN_CONTEXT = "settingsState: settingsStateOf(context, account),";
const STATE_UNREADABLE = "return SETTINGS_STATE.vanished;";
const STATE_GIVEN = "if (context.settingsState !== undefined) return context.settingsState;";
const STATE_READ = "return loadSettingsState({ account }).state;";
const OPTIONS_FILE = `${AUTHORITY}/options.mjs`;
const AMBIGUOUS_DENIED = killer("tests/authority/decide-ambiguous-options.test.mjs", "an ambiguous abbreviation of a denied git option is denied for every authority and client");
const AMBIGUOUS_FOUND = killer("tests/authority/rows-kit.test.mjs", "an ambiguous prefix is found too");
const AMBIGUOUS_SKIP = killer("tests/authority/rows-deny-git.test.mjs", "skip-checks: each way to skip a hook is denied");
const AMBIGUOUS_RECORDED = killer("tests/authority/rows-deny-git.test.mjs", "denies the ones that git rejects as ambiguous");
const NAMED_FILTER = "filter((option) => option.names.some";
const NAMED_FILTER_SKIPS_AMBIGUOUS = "filter((option) => !option.ambiguous && option.names.some";
const COMMANDS = `${AUTHORITY}/commands.mjs`;
const SCRIPT_NAME_TEST = killer("tests/authority/decide-calmer-script-name.test.mjs", "only a script named calmer.mjs can be the Calmer CLI");
const SCRIPT_NAME_EXACT = 'script.value.split("/").pop() !== CALMER_SCRIPT';
const SCRIPT_NAME_PREFIX = '!script.value.split("/").pop().startsWith("calmer.")';
const GH_OPERATIONS = `${AUTHORITY}/gh-operations.mjs`;
const QUOTED_REVIEW_TEST = killer("tests/authority/decide-quoted-review-data.test.mjs", "a double-quoted variable on a review takes the decision of the review row");
const HOLDS_CERTAIN = "(!certain && gatedByOption(row) && mayHoldAnOption(command))";
const HOLDS_ANY_OPTION = "(gatedByOption(row) && mayHoldAnOption(command))";
const HOLDS_NAMED_ONLY = "(row.when ?? []).every((entry) => condition(command, entry)) || (!certain && gatedByOption(row) && mayHoldAnOption(command))";
const HOLDS_NEVER_UNCERTAIN = "(row.when ?? []).every((entry) => condition(command, entry))";

const WRAP_SPECS = `${AUTHORITY}/wrappers.mjs`;
const SHELL_LIST = `${AUTHORITY}/interpreters.mjs`;
const VIEW_FILE = `${AUTHORITY}/protected-view.mjs`;
const PREVIEW_STORE = "plugins/calmer/skills/calmer/scripts/core/preview.mjs";
const OTHER_PREVIEWS_KEPT = killer(APPLY_TEST, "only a round preview of the same pull request is replaced by a newer one: two cleanup previews and round previews of two pull requests all pass the gate");
const HEADS_TEST = "tests/authority/wrapper-heads.test.mjs";
const OTHER_SHELLS_DENIED = killer(HEADS_TEST, "AC-15: a command behind dash, ash, ksh, mksh, fish, csh, tcsh or a busybox shell is denied like the same command behind sh -c");
const PREFIX_WRAPPERS_DENIED = killer(HEADS_TEST, "AC-15: a command behind setsid, stdbuf, doas, flock, ionice, taskset, caffeinate or unbuffer is denied like the same command typed alone");
const FLOCK_TEXT_DENIED = killer(HEADS_TEST, "AC-15: a command that flock takes from -c or --command is denied, before or after the lock file, and the lock file is no part of it");
const WRAPPED_PATH_JUDGED_ALONE = killer(HEADS_TEST, "AC-15: a protected path behind one of these wrappers is judged as if the wrapper were not there");
const OTHER_SHELL_TEXT_READ = killer(HEADS_TEST, "AC-15: the text of a shell that is not sh, bash or zsh is read for protected paths");

const SEND_FORMS_MATCHER = `${AUTHORITY}/send-forms.mjs`;
const SPELLING_TEST = "tests/authority/send-publish-spellings.test.mjs";
const NPM_SPELLINGS = killer(SPELLING_TEST, "the spellings of npm publish that npm resolves, and gem push, are a publish");
const GLOBAL_OPTION_VALUE = killer(SPELLING_TEST, "a global option with a value before the verb does not hide a publish");
const CARGO_TOOLCHAIN = killer(SPELLING_TEST, "a cargo toolchain before the verb does not hide a publish");
const PNPM_YARN_PUBLISH = killer(SPELLING_TEST, "a pnpm or yarn publish is a publish");
const IMAGE_PUSH = killer(SPELLING_TEST, "docker image push, podman push and podman image push are a publish");

export const rows = [
  { id: "m750-the-hook-context-carries-no-settings-state", mutant: "M750", defect: "the context that the hook builds is given no settings state, so the vanished rows never see a vanished sentinel and a merge passes on a machine whose settings are gone", killedBy: [VANISHED_HOOK_CALLS, VANISHED_HOOK_RESTORE], edits: [swap(DEFAULTS, STATE_IN_CONTEXT, "")] },
  { id: "m750-an-unreadable-sentinel-is-not-vanished", mutant: "M750", defect: "a sentinel that cannot be read is read as no state at all, so the vanished rows stay silent when Calmer cannot tell whether its settings exist", killedBy: [VANISHED_HOOK_STATE], edits: [swap(DEFAULTS, STATE_UNREADABLE, "return undefined;")] },
  { id: "m750-a-state-that-the-caller-gives-is-replaced", mutant: "M750", defect: "the state that the caller names is thrown away for the state that the disk shows, so a caller that already knows the state cannot be trusted", killedBy: [VANISHED_HOOK_STATE], edits: [swap(DEFAULTS, STATE_GIVEN, "")] },
  { id: "m750-every-sentinel-reads-as-vanished", mutant: "M750", defect: "the state of the account is always vanished, so a machine that has settings, and a machine that was never set up, are denied every merge and asked for every locked call", killedBy: [VANISHED_HOOK_CONTROL], edits: [swap(DEFAULTS, STATE_READ, "return SETTINGS_STATE.vanished;")] },
  { id: "m751-an-ambiguous-git-abbreviation-is-not-a-named-option", mutant: "M751", defect: "an option that git would reject as ambiguous is left out when a row looks for its name, so an abbreviation of a denied option such as no-verify or an empty commit passes and the table depends on the git version of the user", killedBy: [AMBIGUOUS_DENIED, AMBIGUOUS_FOUND, AMBIGUOUS_SKIP, AMBIGUOUS_RECORDED], edits: [swap(OPTIONS_FILE, NAMED_FILTER, NAMED_FILTER_SKIPS_AMBIGUOUS)] },
  { id: "m752-a-file-that-starts-with-calmer-is-the-cli", mutant: "M752", defect: "any script whose name starts with calmer is read as the Calmer CLI, so a copy such as calmer.mjs.bak runs a read verb without its text ever being read", killedBy: [SCRIPT_NAME_TEST], edits: [swap(COMMANDS, SCRIPT_NAME_EXACT, SCRIPT_NAME_PREFIX)] },
  { id: "m753-a-quoted-variable-holds-an-always-deny-row", mutant: "M753", defect: "an option that a double-quoted variable may hold satisfies an always-deny row, so gh pr review 5 with a quoted variable is denied for good when the spec gives it the decision of the review lock, an ask that the owner could answer", killedBy: [QUOTED_REVIEW_TEST], edits: [swap(GH_OPERATIONS, HOLDS_CERTAIN, HOLDS_ANY_OPTION)] },
  { id: "m753-an-uncertain-option-never-holds-a-lock-row", mutant: "M753", defect: "a double-quoted variable that may hold the option of a lock row no longer holds it, so a review or a push with a quoted variable slips past the lock it may belong to", killedBy: [QUOTED_REVIEW_TEST], edits: [swap(GH_OPERATIONS, HOLDS_NAMED_ONLY, HOLDS_NEVER_UNCERTAIN)] },
  { id: "m270-matrix-deny-of-an-ask-is-not-marked", mutant: "M270", defect: "the deny that the matrix returns for an ask the client cannot show carries no mark, so no verdict can tell that the hook would have asked the owner", killedBy: [MATRIX_MARK, FINDING_MARK, VERDICT_MARK], edits: [swap(MATRIX, MATRIX_DENY, 'return { decision: "deny", reason: terminalReason(rule, label, outcome, command) };')] },
  { id: "m270-never-deny-is-marked-as-an-ask", mutant: "M270", defect: "the deny of a never lock carries the mark of an ask that the client cannot show, so a push that is locked for good looks like a push that only needs a yes", killedBy: [MATRIX_MARK, FINDING_MARK], edits: [swap(MATRIX, NEVER_DENY, 'if (authority === "never") return { decision: "deny", reason: neverReason(rule, meta), mapped: true };')] },
  { id: "m270-lock-finding-drops-the-ask-mark", mutant: "M270", defect: "a lock finding forgets that its deny came from an ask, so the verdict of a push on Codex never says that it was asked", killedBy: [FINDING_MARK, VERDICT_MARK], edits: [swap(JUDGE, LOCK_FINDING, "mapped: true, ...extra };")] },
  { id: "m270-stored-apply-drops-the-ask-mark", mutant: "M270", defect: "the finding of a stored apply forgets that its deny came from an ask, so the verdict of a cleanup, a send or a settings change on Codex never says that it was asked", killedBy: [APPLY_MARK], edits: [swap(GATE, FIXED_FINDING, "mapped: true, action: fixed.label")] },
  { id: "m270-engine-conversion-drops-the-ask-mark", mutant: "M270", defect: "the engine turns the ask of a row into a deny and forgets to say so, so the verdict of any row ask on a client that cannot ask looks like a real deny", killedBy: [ROW_ASK], edits: [swap(ENGINE, ENGINE_DENY, 'return { ...finding, decision: "deny", reason, mapped: true };')] },
  { id: "m270-deny-of-an-ask-ranks-as-a-real-deny", mutant: "M270", defect: "a deny that only came from an ask ranks as high as a real deny, so a lock row that holds both keeps the first one and loses a never lock behind it", killedBy: [REAL_DENY], edits: [swap(SEVERITY, ASK_RANK, "SEVERITY.deny")] },
  { id: "m270-every-deny-is-marked-as-asked", mutant: "M270", defect: "the verdict says it was asked for every deny, so a push that a never lock or an unreadable word refuses is sent to the secret check and then to the terminal", killedBy: [REAL_DENY, WORD_DENY], edits: [swap(ENGINE, VERDICT_MARKED, 'return top.decision === "deny" ? { ...verdict, asked: true } : verdict;')] },
  { id: "m270-verdict-never-says-it-was-asked", mutant: "M270", defect: "the verdict never says it was asked, so the hook skips the secret check of a push that Codex cannot show as a question", killedBy: [VERDICT_MARK, ROW_ASK], edits: [swap(ENGINE, VERDICT_MARKED, "return verdict;")] },
  { id: "m278-row-reader-keeps-the-url-whole", mutant: "M278", defect: "the reader that the deny and ask rows use takes the endpoint of a gh api call with its scheme and host, so a call by full URL matches no always-deny row and falls to the generic ask", killedBy: [ROUTE_IN_BOTH_READERS, GRAPHQL_IN_BOTH_READERS, APPROVAL_BY_URL, EDIT_BY_URL, UNREADABLE_BY_URL, RESOLVE_BY_URL], edits: [swap(API, ROW_READER_ENDPOINT, 'const endpoint = valueOf(command.operands[0] ?? "").replace(/^\\/+/, "").split("?")[0];')] },
  { id: "m278-operation-reader-keeps-the-url-whole", mutant: "M278", defect: "the reader that the lock classifier and the generic asks use takes the endpoint with its scheme and host, so a merge or a review by full URL is not classified", killedBy: [ROUTE_IN_BOTH_READERS, GRAPHQL_IN_BOTH_READERS, WRITE_BY_URL], edits: [swap(OPERATIONS, OPERATION_READER_ENDPOINT, "command.operands[0].value")] },
  { id: "m278-endpoint-keeps-the-scheme-and-host", mutant: "M278", defect: "a full URL is never recognised, so the scheme and the host stay in the endpoint", killedBy: [FULL_URL, ENTERPRISE_URL, ROUTE_IN_BOTH_READERS, APPROVAL_BY_URL], edits: [swap(ENDPOINT, PLAIN_RETURN, "return routeOf(text);")] },
  { id: "m278-endpoint-reads-a-lower-case-scheme-only", mutant: "M278", defect: "a scheme in capital letters is not recognised as a scheme, though gh sends the request all the same", killedBy: [FULL_URL, ROUTE_IN_BOTH_READERS, APPROVAL_BY_URL], edits: [swap(ENDPOINT, SERVER_PATTERN, "const SERVER = /^https?:\\/\\/[^/?#]*/;")] },
  { id: "m278-endpoint-host-runs-into-the-query", mutant: "M278", defect: "the host of a URL ends only at a slash, so a query or a fragment that holds a slash is read as the route", killedBy: [FULL_URL], edits: [swap(ENDPOINT, SERVER_PATTERN, "const SERVER = /^https?:\\/\\/[^/]*/i;")] },
  { id: "m278-endpoint-keeps-the-enterprise-mount", mutant: "M278", defect: "the mount path of a GitHub Enterprise Server stays in the endpoint, so no row matches a call to such a server", killedBy: [ENTERPRISE_URL, ROUTE_IN_BOTH_READERS, APPROVAL_BY_URL, EDIT_BY_URL], edits: [swap(ENDPOINT, MOUNT_CUT, 'route === ENTERPRISE_GRAPHQL ? "graphql" : route')] },
  { id: "m278-endpoint-keeps-the-enterprise-graphql-mount", mutant: "M278", defect: "the graphql mount of a GitHub Enterprise Server is not the graphql endpoint, so the mutation rows never read a query sent there", killedBy: [ENTERPRISE_URL, GRAPHQL_IN_BOTH_READERS, APPROVAL_BY_URL, RESOLVE_BY_URL], edits: [swap(ENDPOINT, MOUNT_CUT, 'route.replace(ENTERPRISE_REST, "")')] },
  { id: "m278-endpoint-cuts-a-mount-from-a-plain-route", mutant: "M278", defect: "the mount path is cut from a route that is no URL, so a call to a route that only starts with api/v3 is read as another route", killedBy: [MOUNT_OF_A_URL], edits: [swap(ENDPOINT, PLAIN_RETURN, 'if (!SERVER.test(text)) return routeOf(text).replace(ENTERPRISE_REST, "");')] },
  { id: "m278-endpoint-cuts-a-mount-that-is-a-word-prefix", mutant: "M278", defect: "the mount path is cut as a bare prefix, so a route that starts with api/v30 loses its first letters", killedBy: [MOUNT_OF_A_URL], edits: [swap(ENDPOINT, MOUNT_PATTERN, "const ENTERPRISE_REST = /^api\\/v3/;")] },
  { id: "m278-endpoint-keeps-the-fragment", mutant: "M278", defect: "a fragment stays in the endpoint, so a route followed by # matches no row though gh drops the fragment before it sends the request", killedBy: [PLAIN_ROUTE, ROUTE_IN_BOTH_READERS, APPROVAL_BY_URL, EDIT_BY_URL], edits: [swap(ENDPOINT, ROUTE_STOP, "text.search(/[?]/)")] },
  { id: "m278-endpoint-keeps-the-query", mutant: "M278", defect: "a query stays in the endpoint, so a route followed by ? matches no row", killedBy: [PLAIN_ROUTE, ROUTE_IN_BOTH_READERS, GRAPHQL_IN_BOTH_READERS], edits: [swap(ENDPOINT, ROUTE_STOP, "text.search(/[#]/)")] },
  { id: "m278-endpoint-keeps-the-empty-segments", mutant: "M278", defect: "the empty segments that a leading, a trailing or a repeated slash makes stay in the endpoint, so a route written with such a slash matches no row", killedBy: [PLAIN_ROUTE, CANONICAL_ROUTE, CANONICAL_DENY], edits: [swap(ENDPOINT, KEPT_SEGMENT, 'else if (segment !== ".") segments.push(segment);')] },
  { id: "m278-endpoint-keeps-the-dot-segment", mutant: "M278", defect: "a segment that is a single dot stays in the endpoint, so a route with a dot in it matches no row though a server reads the route without it", killedBy: [CANONICAL_ROUTE, CANONICAL_DENY], edits: [swap(ENDPOINT, KEPT_SEGMENT, 'else if (segment !== "") segments.push(segment);')] },
  { id: "m278-endpoint-ignores-the-parent-segment", mutant: "M278", defect: "a segment of two dots takes no segment back, so a route that steps up from another route matches no row though a server reads the route that it reaches", killedBy: [CANONICAL_ROUTE, CANONICAL_DENY], edits: [swap(ENDPOINT, PARENT_SEGMENT, 'if (segment === "..") continue;')] },
  { id: "m278-endpoint-keeps-escaped-letters", mutant: "M278", defect: "an escaped letter, digit or mark stays escaped, so a route that spells a word with an escape matches no row though a server reads the word", killedBy: [CANONICAL_ROUTE, CANONICAL_DENY, ROUTE_IN_BOTH_READERS], edits: [swap(ENDPOINT, ESCAPE_DECODED, "return escape;")] },
  { id: "m278-endpoint-reads-an-escape-in-lower-case-only", mutant: "M278", defect: "an escape whose hex digits are capital letters stays escaped, so a route that hides a dot segment or a letter behind such an escape matches no row", killedBy: [CANONICAL_ROUTE], edits: [swap(ENDPOINT, ESCAPE_PATTERN, "const ESCAPE = /%([0-9a-f]{2})/g;")] },
  { id: "m278-endpoint-decodes-an-escaped-slash", mutant: "M278", defect: "an escaped slash becomes a slash of the route, so a route that holds one name with an escaped slash in it is read as two names and matches a row that no server routes it to", killedBy: [KEPT_AS_WRITTEN, CANONICAL_MISS], edits: [swap(ENDPOINT, ESCAPE_DECODED, "return character;")] },
  { id: "m291-push-reads-the-at-sign-as-a-branch-name", mutant: "M291", defect: "the alias @ of HEAD is read as the name of a branch, so a push of @ from a repository that is on the default branch passes as the push of another branch", killedBy: [AT_SIGN_IS_HEAD], edits: [swap(FACTS, HEAD_ALIAS_USE, "")] },
  { id: "m292-push-reads-a-pattern-as-a-branch-name", mutant: "M292", defect: "a refspec with a pattern, which pushes every branch that it matches, is read as the name of one branch, so a push of a pattern passes as the push of a branch that is not the default branch", killedBy: [PATTERN_IS_UNRESOLVED], edits: [swap(FACTS, PATTERN_USE, "")] },
  { id: "m293-find-exec-is-not-unwrapped", mutant: "M293", defect: "find is not read as a wrapper, so a push that runs inside an exec clause of find is never judged", killedBy: [FIND_EXEC_UNWRAPPED, FIND_PUSH_JUDGED], edits: [swap(UNWRAP, FIND_BRANCH, "")] },
  { id: "m293-find-reads-only-exec", mutant: "M293", defect: "only -exec is an exec primary, so a push that runs in an -execdir, -ok or -okdir clause is never judged", killedBy: [FIND_EXEC_UNWRAPPED, FIND_PUSH_JUDGED], edits: [swap(UNWRAP, FIND_PRIMARIES, 'new Set(["-exec"])')] },
  { id: "m293-find-reads-the-first-clause-only", mutant: "M293", defect: "only the first exec clause of a find call is read, so a push behind a harmless clause is never judged", killedBy: [FIND_EXEC_UNWRAPPED, FIND_PUSH_JUDGED], edits: [swap(UNWRAP, FIND_FIRST_CLAUSE, "if (FIND_EXEC.has(word.value) && clauses.length === 0) clause = [];")] },
  { id: "m293-find-clause-ignores-the-plus-terminator", mutant: "M293", defect: "a plus does not end an exec clause, so the plus becomes a word of the pushed command", killedBy: [FIND_EXEC_UNWRAPPED], edits: [swap(UNWRAP, FIND_PLUS, "")] },
  { id: "m2820-a-wrapper-word-drops-the-assignments-that-precede-it", mutant: "M2820", defect: "the assignments in front of a wrapper word such as exec, command, nohup, timeout, env, eval or xargs are not carried to the unit of the wrapped call, so X=<token> exec curl -d x url is scanned without the token", killedBy: [killer("tests/authority/send-assign-carry.test.mjs", "an assignment in front of a wrapper word reaches the unit of the wrapped call")], edits: [swap(UNWRAP, "visitWrapper(state, scope, segment, name, stdin)", "visitWrapper(state, unit, segment, name, stdin)")] },
  { id: "m2821-a-shell-text-drops-the-assignments-that-precede-the-shell", mutant: "M2821", defect: "the assignments in front of sh -c are not carried to the units of its text, so A=<token> sh -c 'curl -d x url' is scanned without the token", killedBy: [killer("tests/authority/send-assign-carry.test.mjs", "an assignment in front of a wrapper word reaches the unit of the wrapped call"), killer("tests/authority/send-assign-carry.test.mjs", "every segment of a shell text takes the assignments that precede the shell")], edits: [swap(UNWRAP, "visitShell(state, scope, segment, name, stdin)", "visitShell(state, unit, segment, name, stdin)")] },
  { id: "m2822-nested-wrappers-keep-only-the-nearest-assignments", mutant: "M2822", defect: "a wrapper keeps only its own assignments and drops the ones that an outer wrapper or shell carried, so A=<token> sh -c 'B=1 exec curl -d x url' is scanned without the token", killedBy: [killer("tests/authority/send-assign-carry.test.mjs", "the assignments of nested wrappers add up and the assignments of env stay with its call")], edits: [swap(UNWRAP, "assigned: [...unit.assigned, ...segment.vars.map((variable) => variable.raw)]", "assigned: segment.vars.map((variable) => variable.raw)")] },
  { id: "m2823-a-child-unit-does-not-inherit-the-assignments-of-its-parent", mutant: "M2823", defect: "a child unit starts with no assignments, so nothing that a parent carried reaches the wrapped call or the shell text that it holds", killedBy: [killer("tests/authority/send-assign-carry.test.mjs", "an assignment in front of a wrapper word reaches the unit of the wrapped call"), killer("tests/authority/send-assign-carry.test.mjs", "the assignments of nested wrappers add up and the assignments of env stay with its call")], edits: [swap(UNWRAP, "assigned: unit.assigned, ...extra", "...extra")] },
  { id: "m2824-the-request-of-a-send-leaves-out-the-carried-assignments", mutant: "M2824", defect: "the text that the send scan is given holds the unit text only, so the assignments that a wrapper carried to the send are never scanned", killedBy: [killer("tests/authority/send-assign-request.test.mjs", "the request of a wrapped send holds the assignments that precede the wrapper, then the unit text")], edits: [swap(`${AUTHORITY}/send-class.mjs`, "text: requestText(unit, send)", "text: unit.call.text")] },
  { id: "m2825-a-unit-that-a-row-denied-is-left-out-of-the-send-scan", mutant: "M2825", defect: "the send scan skips every unit that a row or a lock already denied, so a token or a too-large body in a call that a lock refuses on Codex, on OMP without a screen, or on Claude in acceptEdits or bypass mode never gets its own send reason", killedBy: [killer("tests/authority/decide-send.test.mjs", "a unit that a row already denied is scanned too, and its decision stays the row that denied it"), killer("tests/authority/decide-send.test.mjs", "a lock that already denies a commit or a push on this client still runs the scan, and a lock that asks runs it too"), killer("tests/authority/rows-plain-push.test.mjs", "plain-push: the call is denied, and the outbound scan still reads it")], edits: [swap(`${AUTHORITY}/decide-engine.mjs`, "sendFindings(live, prepared)", "sendFindings(live.filter((unit) => !found.some((entry) => entry.unit === unit.id && entry.decision === \"deny\")), prepared)")] },
  { id: "m300-curl-config-file-is-not-a-send", mutant: "M300", defect: "-K and --config are no payload option of the curl send form, so a curl call that only reads a config file is no send segment and the token in the config file is never scanned", killedBy: [CURL_CONFIG_DENIED], edits: [swap(SEND_FORMS, CURL_CONFIG_OPTIONS, '            "json"\n          ]')] },
  { id: "m35-contribute-deny-is-keyed-on-the-clone-path", mutant: "M35", defect: "the contribute deny is keyed on the folder of the checkout and not on the git common dir, so a worktree of the managed clone that sits outside the clones folder is not denied", killedBy: [COMMON_DIR_ALONE_DENIES, FACTS_READ_THE_COMMON_DIR], edits: [swap(CONTRIBUTE_FACTS, MANAGED_CLONE_BY_COMMON_DIR, "managedClone: inClones(where),")] },
  { id: "m59-contribute-deny-is-keyed-on-the-common-dir-only", mutant: "M59", defect: "the contribute deny is keyed on the git common dir only, so a clone of the fork made anywhere else, and a push to the url of the fork from another repository, are not denied", killedBy: [SECOND_CLONE_DENIED, FORK_URL_DENIED], edits: [swap(CONTRIBUTE_PUSH, MANAGED_OR_FORK_PUSH, "return facts.managedClone;")] },
  { id: "m306-secrets-only-reads-no-send", mutant: "M306", defect: "the send-only decision finds no send, so a send that the scan would deny passes while the guard is paused", killedBy: [SENDS_DENIED, WRAPPED_SENDS], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_SEND_SCAN, "")] },
  { id: "m306-secrets-only-trusts-an-unreadable-command", mutant: "M306", defect: "a command that cannot be read is no finding, so a send that hides behind a variable, a script or a carrier passes while the guard is paused", killedBy: [UNREADABLE_DENIED], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_UNREADABLE_USE, "")] },
  { id: "m306-secrets-only-reads-a-variable-command-as-readable", mutant: "M306", defect: "a command that comes from a variable is read as a command that can be checked, so a push by variable passes while the guard is paused", killedBy: [UNREADABLE_DENIED], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_KINDS, 'new Set(["unresolved-carrier"])')] },
  { id: "m306-secrets-only-reads-a-script-as-readable", mutant: "M306", defect: "a script or a carrier that cannot be read is read as text that can be checked, so a script run passes while the guard is paused", killedBy: [UNREADABLE_DENIED], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_KINDS, 'new Set(["variable-command"])')] },
  { id: "m306-secrets-only-leaves-the-mcp-fields-unscanned", mutant: "M306", defect: "the fields of an MCP call are not scanned, so a secret that an MCP tool would send passes while the guard is paused", killedBy: [MCP_SCANNED], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_MCP, "mcp: async () => []")] },
  { id: "m306-secrets-only-judges-without-a-scan-function", mutant: "M306", defect: "a call whose command cannot be read is denied even when no scan function exists, so secrets switched off still block a call", killedBy: [NO_SCAN_FUNCTION], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_NO_SCAN_GATE, "")] },
  { id: "m306-secrets-only-allows-a-call-that-cannot-be-judged", mutant: "M306", defect: "a call that throws is allowed, so a call that Calmer could not judge passes while the guard is paused", killedBy: [BROKEN_CALL_DENIED], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_FAILURE, "finalize([], context)")] },
  { id: "m470-iterations-extend-has-no-question-builder", mutant: "M470", defect: "the iterations preview has no question builder, so its apply is refused as a preview that cannot be shown and the owner can never confirm an extension", killedBy: [ITERATIONS_ASKS], edits: [swap(QUESTION, ITERATIONS_BUILDER, '"config-move": moveQuestion };')] },
  { id: "m470-iterations-extend-names-the-settings-command", mutant: "M470", defect: "the terminal instruction of an iterations preview names the settings command, so Codex sends the owner to a command that does not extend the iterations", killedBy: [ITERATIONS_COMMAND], edits: [swap(QUESTION, ITERATIONS_COMMAND_USE, '"iterations-extend-off": (preview) => "calmer iterations extend --count "')] },
  { id: "m470-iterations-extend-apply-takes-the-settings-rule", mutant: "M470", defect: "the apply of an iterations preview is judged as a change of Calmer's settings, so its question and its verdict carry the wrong rule", killedBy: [ITERATIONS_RULE], edits: [swap(GATE, ITERATIONS_RULE_USE, 'rule: "apply-config-change"')] },
  { id: "m470-iterations-extend-command-drops-the-field", mutant: "M470", defect: "the terminal instruction of an iterations preview forgets a field that is not the default one, so the owner extends the default field instead of the one that was shown", killedBy: [ITERATIONS_FIELD], edits: [swap(QUESTION, ITERATIONS_FIELD_FLAG, '""')] },
  { id: "m470-iterations-question-accepts-any-project-text", mutant: "M470", defect: "a stored extension whose project is not a project address is shown, so a project text with a shell fragment reaches the terminal instruction", killedBy: [ITERATIONS_REFUSED], edits: [swap(QUESTION, ITERATIONS_PROJECT_CHECK, "isName(project)")] },
  { id: "m470-iterations-question-accepts-any-field-text", mutant: "M470", defect: "a stored extension whose field is not a plain field name is shown, so a field text with a quote reaches the terminal instruction", killedBy: [ITERATIONS_REFUSED], edits: [swap(QUESTION, ITERATIONS_FIELD_CHECK, "isName(field)")] },
  { id: "m470-iterations-question-accepts-a-count-that-does-not-match-the-list", mutant: "M470", defect: "a stored extension whose count differs from its list of added iterations is shown, so the question lists other iterations than the command adds", killedBy: [ITERATIONS_REFUSED], edits: [swap(QUESTION, ITERATIONS_COUNT_CHECK, "false")] },
  { id: "m430-admin-gh-ask-row-matches-no-command", mutant: "M430", defect: "the gh admin ask row finds no gh command, so a repository delete, a visibility change, an archive, a rename, a secret write or a deploy key write passes with no question under every authority", killedBy: [ADMIN_EVERY_ROW, ADMIN_NAMED, ADMIN_WRAPPED], edits: [swap(GENERIC_ASKS, 'command.tool === "gh" && matchGh(command, adminRowsOf(context)).length > 0', "false")] },
  { id: "m431-always-deny-data-row-matches-no-command", mutant: "M431", defect: "the always-deny row finds no command, so a write the guard data names always-deny but the hand-written deny rows do not know, such as a graphql mutation or a rest route added to the data, is asked or allowed instead of denied", killedBy: [ALWAYS_DENY_EVERY_ROW, ALWAYS_DENY_NAMED, ALWAYS_DENY_REST], edits: [swap(ALWAYS_DENY_ROWS_GH, "namedInTheData(unit, context) && !coveredBySpecificRow(unit, context) ? deny(\"always-deny\") : null", "null")] },
  { id: "m920-push-reads-a-short-ref-name-as-a-branch-name", mutant: "M920", defect: "a destination written as heads/<name> is read as the name of a branch that is not the default branch, so a scoped push of HEAD:heads/<default branch> passes though git completes the name to the default branch", killedBy: [SHORT_FORM_IS_UNRESOLVED], edits: [swap(FACTS, SHORT_FORM_USE, "")] },
  { id: "m921-pull-scope-takes-two-unknown-repositories-as-one", mutant: "M921", defect: "two repositories that are both unknown count as the same repository, so a scoped pull request step passes on a pull request whose head and base repository could not be read", killedBy: [OWN_PULL_SCOPED], edits: [swap(SCOPE, "sameName(pull.headRepo, pull.baseRepo)", "pull.headRepo === pull.baseRepo")] },
  { id: "m921-pull-scope-takes-two-unknown-logins-as-one", mutant: "M921", defect: "an author and a viewer that are both unknown count as the same login, so a scoped pull request step passes on a pull request whose author could not be read", killedBy: [OWN_PULL_SCOPED], edits: [swap(SCOPE, "sameName(pull.author, pull.viewer)", "pull.author === pull.viewer")] },
  { id: "m922-fetch-ignores-the-force-option", mutant: "M922", defect: "a fetch forces only a refspec that starts with a plus sign, so git fetch -f origin x:b overwrites a leased branch and passes", killedBy: [FORCE_OPTION_FORCES, FORCED_FETCH_DENIED], edits: [swap(REF_WRITES, "spec.forced || forcing", "spec.forced")] },
  { id: "m922-pull-has-no-ref-write-handler", mutant: "M922", defect: "git pull reads no refspec, so git pull origin +x:b overwrites a leased branch and passes", killedBy: [FORCE_OPTION_FORCES, FORCED_FETCH_DENIED], edits: [swap(REF_WRITES, ", pull: fetchWrites }", " }")] },
  { id: "m923-a-pattern-destination-overwrites-no-branch", mutant: "M923", defect: "a forced refspec whose destination is a pattern of branch names is read as a write of no branch, so git fetch origin +refs/heads/*:refs/heads/* overwrites a leased branch and passes", killedBy: [PATTERN_DESTINATION, FORCED_FETCH_DENIED], edits: [swap(REF_WRITES, "allBranches ||= reachesBranches(spec.destination)", "allBranches ||= false")] },
  { id: "m923-a-pattern-destination-outside-the-branches-overwrites-all", mutant: "M923", defect: "every pattern destination counts as one that reaches the branches, so a fetch into the remote-tracking namespace is denied like a write of every branch", killedBy: [PATTERN_DESTINATION], edits: [swap(REF_WRITES, "fixed.startsWith(BRANCH_PREFIX) || BRANCH_PREFIX.startsWith(fixed)", "true")] },
  { id: "m825-secrets-only-judges-no-plain-push", mutant: "M825", defect: "the send-only decision judges no plain push, so a push from a managed clone or to the fork passes while the guard is paused", killedBy: [PAUSED_CLONE_PUSH_DENIED, PAUSED_FORK_PUSH_DENIED, PAUSED_FACT_FAILURE_DENIED], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_PUSH_USE, "")] },
  { id: "m825-secrets-only-judges-no-plain-push-without-a-scan-function", mutant: "M825", defect: "the plain-push check is skipped when no scan function exists, so a push from a managed clone passes while the secrets switch is off", killedBy: [UNSCANNED_CLONE_PUSH_DENIED], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_UNSCANNED_PUSHES, "[]")] },
  { id: "m825-secrets-only-reads-no-home-from-the-protected-facts", mutant: "M825", defect: "the calmer home is read from the context only and not from the protected facts, so the hook never builds the clone facts and a push from a managed clone passes while the guard is paused", killedBy: [PAUSED_CLONE_PUSH_DENIED, UNSCANNED_CLONE_PUSH_DENIED], edits: [swap(SECRETS_ONLY, SECRETS_ONLY_HOME, "context.calmerHome")] },
  { id: "m823-fork-facts-compare-push-urls-by-readable-identity", mutant: "M823", defect: "a push url is compared by its readable identity whatever identify function is given, so a fork held as a hash is never matched and a second clone of the fork passes", killedBy: [IDENTIFY_URLS, IDENTIFY_OPERANDS], edits: [swap(CONTRIBUTE_FACTS, FACTS_IDENTIFY_USE, "[...pushUrls(), ...operands].map(identityOf)")] },
  { id: "m823-production-context-drops-the-identify-function", mutant: "M823", defect: "the production context does not hand its identify function to the clone facts, so the identity of a push url is never compared the way the fork was recorded", killedBy: [IDENTIFY_FORWARDED], edits: [swap(DECIDE_DEFAULTS, DEFAULTS_IDENTIFY_FORWARD, "identify: undefined")] },
  { id: "m1020-only-three-names-are-shells", mutant: "M1020", defect: "dash, ash, ksh, mksh, fish, csh and tcsh are not read as shells, so a force push, a skipped check or an approval inside their -c text passes", killedBy: [OTHER_SHELLS_DENIED, OTHER_SHELL_TEXT_READ], edits: [swap(SHELL_LIST, 'new Set(["sh", "bash", "zsh", "dash", "ash", "ksh", "mksh", "fish", "csh", "tcsh"])', 'new Set(["sh", "bash", "zsh"])')] },
  { id: "m1020-shell-text-of-another-shell-is-not-read-for-protected-paths", mutant: "M1020", defect: "the text of a shell other than sh, bash and zsh is not read for protected paths, so fish -c with a read of a protected file passes with no question", killedBy: [OTHER_SHELL_TEXT_READ], edits: [swap(SHELL_LIST, 'new RegExp(`^((${[...SHELL_NAMES].join("|")}|pwsh|powershell) -c|cmd /c|iex|Start-Process|script block)$`)', "/^(sh|bash|zsh) -c$/")] },
  { id: "m1021-flock-keeps-its-lock-file-in-the-command", mutant: "M1021", defect: "the lock file of flock is read as the first word of the command, so a command behind flock <file> passes", killedBy: [PREFIX_WRAPPERS_DENIED, FLOCK_TEXT_DENIED], edits: [swap(WRAP_SPECS, 'numeric: false, operands: 1, splitShort: "c"', 'numeric: false, splitShort: "c"')] },
  { id: "m1021-taskset-skips-a-word-after-a-cpu-list", mutant: "M1021", defect: "taskset -c <list> still drops its first command word as a mask, so a command behind a cpu list passes", killedBy: [PREFIX_WRAPPERS_DENIED], edits: [swap(WRAP_SPECS, "operandsUnless: /^(-[a-zA-Z]*c|--cpu-list)/", "operandsUnless: /^$/")] },
  { id: "m1022-flock-text-after-the-lock-file-is-not-read", mutant: "M1022", defect: "the text that follows the lock file of flock after -c or --command is not read, so a command in it passes", killedBy: [FLOCK_TEXT_DENIED], edits: [swap(WRAP_SPECS, 'textAfterOperand: ["-c", "--command"]', "textAfterOperand: []")] },
  { id: "m1022-flock-text-option-is-not-read", mutant: "M1022", defect: "the -c and --command options of flock are read as plain options, so a command that they carry passes", killedBy: [FLOCK_TEXT_DENIED], edits: [swap(WRAP_SPECS, 'splitShort: "c", splitLong: ["command"], ', "")] },
  { id: "m1023-busybox-is-no-wrapper", mutant: "M1023", defect: "busybox is not followed to the applet that it runs, so busybox sh -c with a locked command passes", killedBy: [OTHER_SHELLS_DENIED], edits: [swap(WRAP_SPECS, 'busybox: { values: "", longValues: [], longFlags: [], numeric: false },', "")] },
  { id: "m1024-protected-view-peels-only-the-old-wrappers", mutant: "M1024", defect: "the protected path check peels only the first ten wrappers, so a protected path behind setsid, stdbuf, flock or another later wrapper is judged as an unknown program", killedBy: [WRAPPED_PATH_JUDGED_ALONE], edits: [swap(VIEW_FILE, 'new Set([...WRAPPERS].filter((name) => name !== "eval"))', 'new Set(["env", "command", "builtin", "exec", "time", "timeout", "nohup", "nice", "sudo", "xargs", "launchctl"])')] },
  { id: "m1029-a-preview-of-every-kind-replaces-the-older-one", mutant: "M1029", defect: "a newer preview replaces an older preview of any kind of the same repository, so a second cleanup preview makes the first one denied", killedBy: [OTHER_PREVIEWS_KEPT], edits: [swap(PREVIEW_STORE, 'older.kind === "pr-round" && older.repo === fresh.repo && older.pull === fresh.pull &&', "older.repo === fresh.repo &&"), swap(PREVIEW_STORE, 'if (preview.kind === "pr-round") {', "if (true) {")] },
  { id: "m1029-a-round-preview-replaces-the-round-of-another-pull-request", mutant: "M1029", defect: "a newer round preview replaces the older round preview of another pull request, so the round of the first pull request is denied", killedBy: [OTHER_PREVIEWS_KEPT], edits: [swap(PREVIEW_STORE, "older.repo === fresh.repo && older.pull === fresh.pull &&", "older.repo === fresh.repo &&")] },
  { id: "m2362-the-npm-pu-alias-is-not-a-publish", mutant: "M2362", defect: "npm pu is not on the sequences of the publish row, so npm resolves it to publish and the lock layer reads a call that sends the package to the registry as a call that sends nothing", killedBy: [NPM_SPELLINGS], edits: [swap(SEND_FORMS, "[\"npm\",\"pu\"],", "")] },
  { id: "m2363-a-cargo-toolchain-hides-the-publish", mutant: "M2363", defect: "the +toolchain operand of cargo is not skipped, so cargo +nightly publish is read as a call to a verb that is not a publish and the call that sends the crate is not a send", killedBy: [CARGO_TOOLCHAIN], edits: [swap(SEND_FORMS_MATCHER, "toolchain ? parsed.operands.slice(1) : parsed.operands", "parsed.operands")] },
  { id: "m2364-the-workspace-option-hides-the-publish", mutant: "M2364", defect: "-w is not an option that takes a value on the publish row, so the workspace name is read as the verb and npm -w pkg publish is not a send", killedBy: [GLOBAL_OPTION_VALUE], edits: [swap(SEND_FORMS, "\"workspace\",\"w\",", "\"workspace\",")] },
  { id: "m2365-the-pnpm-and-yarn-publish-are-not-read", mutant: "M2365", defect: "yarn is not a program of the publish row, so the sequences that name it never take effect and yarn publish is not a send", killedBy: [PNPM_YARN_PUBLISH], edits: [swap(SEND_FORMS, "[\"npm\",\"yarn\",\"docker\",\"podman\",", "[\"npm\",\"docker\",\"podman\",")] },
  { id: "m2366-docker-image-push-is-not-a-publish", mutant: "M2366", defect: "docker image push is not on the sequences of the publish row, so the long spelling of docker push sends the image and is not a send", killedBy: [IMAGE_PUSH], edits: [swap(SEND_FORMS, "[\"docker\",\"image\",\"push\"],", "")] },
  { id: "m2367-podman-is-not-a-publish-program", mutant: "M2367", defect: "podman is not a program of the publish row, so podman push and podman image push are not a send", killedBy: [IMAGE_PUSH], edits: [swap(SEND_FORMS, "\"yarn\",\"docker\",\"podman\",\"twine\"", "\"yarn\",\"docker\",\"twine\"")] },
  { id: "m2880-a-locked-pair-is-matched-in-the-case-that-was-typed", mutant: "M2880", defect: "the pair rows of the raw-text search are case-sensitive, so GH pr merge 12 or GIT reset --hard in a text that cannot be read or is too deep is not held", killedBy: [killer(R6A_UNIT, "a locked pair row is matched in any letter case")], edits: [swap(`${AUTHORITY}/raw-tokens.mjs`, 'join(GAP) + TAIL, "i")', "join(GAP) + TAIL)")] },
  { id: "m2881-a-mutation-name-is-matched-in-the-case-that-was-typed", mutant: "M2881", defect: "the program regex of the raw-text search is case-sensitive on text that is lowered, so a GraphQL mutation name such as mergePullRequest in a call past the depth limit is not held", killedBy: [killer(R6A_UNIT, "a GraphQL mutation name is found in the raw text of a held call")], edits: [swap(`${AUTHORITY}/raw-tokens.mjs`, '${TAIL}`, "i") });', "${TAIL}`) });")] },
  { id: "m2882-a-backslash-and-a-newline-are-not-joined-before-a-program-is-searched", mutant: "M2882", defect: "the raw-text search keeps the newline of a backslash and a newline, so g, a backslash, a newline and h pr merge 12 is read as two words and a call past the depth limit with it is not held", killedBy: [killer(R6A_HOOK, "R6-AU-1: a call past the env limit is held when it holds a locked program spelled with a continuation, a capital or a path, on Claude, Codex and OMP"), killer(R6A_HOOK, "R6-AU-2: a call nested nine levels in command substitutions is held when it holds a locked program spelled with a continuation or a capital"), killer(R6A_UNIT, "a locked program name is found in every spelling that a shell runs as that program")], edits: [swap(`${AUTHORITY}/raw-tokens.mjs`, String.raw`.replace(/['"]|\\[\\\n]?/g, "")`, String.raw`.replace(/['"\\]/g, "")`)] },
  { id: "m2883-the-stripped-text-is-not-searched-for-a-program", mutant: "M2883", defect: "the raw-text search reads only the joined text, so a comment that ends in a backslash does not end at its newline and a locked program on the next line is not held", killedBy: [killer(R6A_UNIT, "a backslash and a newline after a hash are not a continuation, so the next line is still a command")], edits: [swap(`${AUTHORITY}/raw-tokens.mjs`, "program.test(stripped(text)) || program.test(joined(text))", "program.test(joined(text))")] },
  { id: "m2884-the-joined-text-is-not-searched-for-a-program", mutant: "M2884", defect: "the raw-text search reads only the text with its backslashes dropped, so a program name split by a backslash and a newline is not found in a call past the depth limit", killedBy: [killer(R6A_HOOK, "R6-AU-1: a call past the env limit is held when it holds a locked program spelled with a continuation, a capital or a path, on Claude, Codex and OMP"), killer(R6A_UNIT, "a locked program name is found in every spelling that a shell runs as that program")], edits: [swap(`${AUTHORITY}/raw-tokens.mjs`, "program.test(stripped(text)) || program.test(joined(text))", "program.test(stripped(text))")] },
  { id: "m2885-a-folded-letter-is-not-expanded", mutant: "M2885", defect: "the folding of a program name only lowers its letters, so a long s, a sharp s or a ligature in the name of a send or a locked program is matched by no form and no row, and a case-folding file system runs the call as the plain program", killedBy: [killer(R6A_UNIT, "every character that a case-folding file system runs as ASCII letters is folded to those letters"), killer(R6A_UNIT, "a locked program name is found when a letter of it is spelled with a character that a case-folding file system runs as that letter"), killer(R6A_HOOK, "a letter that a case-folding file system runs as ASCII letters is read as those letters in a program name")], edits: [swap(`${AUTHORITY}/words.mjs`, "text.toLowerCase().toUpperCase().toLowerCase()", "text.toLowerCase()")] },
  { id: "m2886-the-program-name-of-a-call-is-not-folded", mutant: "M2886", defect: "the name of a program in a call that is read is only lowered, so a call spelled with a long s is matched by no send form and no lock row, and a case-folding file system runs it as the plain program", killedBy: [killer(R6A_HOOK, "a letter that a case-folding file system runs as ASCII letters is read as those letters in a program name")], edits: [swap(`${AUTHORITY}/words.mjs`, 'const tail = foldName(command.slice(command.lastIndexOf("/") + 1));', 'const tail = command.slice(command.lastIndexOf("/") + 1).toLowerCase();')] },
  { id: "m2887-the-joined-text-is-not-searched-for-a-locked-token", mutant: "M2887", defect: "the token search reads only the text as typed, so a locked word spelled with a backslash and a newline, a capital or a long s in a text that cannot be parsed is not held", killedBy: [killer(R6A_UNIT, "a locked program name is found in every spelling that a shell runs as that program"), killer(R6A_UNIT, "a locked program name is found when a letter of it is spelled with a character that a case-folding file system runs as that letter")], edits: [swap(`${AUTHORITY}/raw-tokens.mjs`, "holdsSegment(text, test) || (plain !== text && holdsSegment(plain, test))", "holdsSegment(text, test)")] },
  { id: "m2888-a-capital-sharp-s-is-not-lowered-before-it-is-expanded", mutant: "M2888", defect: "the folding of a program name expands a letter in upper case before it lowers it, so a capital sharp s, which stays as it is when it is expanded, is not read as ss, and a case-folding file system runs the call as the plain program", killedBy: [killer(R6A_UNIT, "every character that a case-folding file system runs as ASCII letters is folded to those letters"), killer(R6A_HOOK, "a letter that a case-folding file system runs as ASCII letters is read as those letters in a program name")], edits: [swap(`${AUTHORITY}/words.mjs`, "text.toLowerCase().toUpperCase().toLowerCase()", "text.toUpperCase().toLowerCase()")] },
];
