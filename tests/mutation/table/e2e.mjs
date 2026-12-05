const RUN = "e2e/run.mjs";
const RUN_TEST = "tests/e2e/run.test.mjs";
const CLIENTS_RUN = "e2e/clients/run.mjs";
const CLIENTS_TEST = "tests/e2e/clients-run.test.mjs";
const LIVE_RUN = "e2e/live/run.mjs";
const LIVE_TEST = "tests/e2e/live-run.test.mjs";
const TOKEN_STOP_TEST = "a token read that fails stops the run with exit 3 before any call to the sandbox, and says why";
const DEFAULT_LOGIN_TEST = "a default settings folder that holds an admin login is one warning that states the limit, and the run goes on";
const CLASSIC_AGENT_TEST = "a classic token in the agent's settings folder stops the run with exit 3 before any call, and the default login warning shows after it";
const BOOTSTRAP_TOKEN_TEST = "tests/dev/bootstrap-token.test.mjs";
const BOOTSTRAP = "tests/tools/dev/bootstrap.mjs";
const TOKEN_CALL = "(deps.tokenProblems ?? tokenProblems)({ cwd: deps.cwd ?? ROOT, env, gh: deps.tokenGh })";
const PROVE = "e2e/clients/prove.mjs";
const COPY_TEST = "tests/e2e/clients-sandbox-copy.test.mjs";
const SANDBOX_WIRING = "plugin: world.product.plugin, shimDir";
const REPOSITORY_WIRING = 'plugin: new URL("../../plugins/calmer", import.meta.url).pathname, shimDir';

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const REVIEWERS_RUN = "plugins/calmer/skills/calmer/scripts/core/reviewers/run.mjs";
const SCHEME_A = "e2e/scenarios/12-reviewer-scheme-a.scenario.mjs";
const NO_NATIVE_SOURCE = killer(SCHEME_A, "with no native source there is no wait, and the fallback reviewer is asked when nobody else is present");
const NO_NATIVE_SOURCE_GUARD = "  if (!nativeSourceOn(snapshot)) return 0;\n";

const BOOTSTRAP_SCRIPT = "plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
const BRANCHES_ONLY_SCENARIO = "e2e/scenarios/02-branches-only.scenario.mjs";
const NO_PULL_READ = killer(BRANCHES_ONLY_SCENARIO, "pr watch and pr request-reviews on branches-only read no pull request, make 0 GitHub calls and say that the profile has no reviews");
const BRANCHES_ONLY_GUARD = "  if (resolution.profile === BRANCHES_ONLY) return { host: null, store: null };\n";

const NUMBERS = killer(RUN_TEST, "a missing, repeated or out-of-range scenario number is a problem");
const FAILING = killer(RUN_TEST, "a failing scenario fails the runner and the passing one beside it does not hide it");
const EMPTY_FOLDER = killer(RUN_TEST, "a folder with no scenario fails, because a pass that checked nothing is no pass");
const ONLY_MISSING = killer(RUN_TEST, "--only names a scenario that has no file");
const JUNIT = killer(RUN_TEST, "under the gate the junit report counts each scenario test, and a failure shows in it");

const NO_FILE = "    if (own.length === 0) problems.push(`scenario ${number} has no file`);\n";
const TWO_FILES = "    if (own.length > 1) problems.push(`scenario ${number} has ${own.length} files: ${own.map((scenario) => scenario.name).join(\", \")}`);\n";
const OUT_OF_RANGE = "  for (const scenario of found.filter(({ number }) => number < 1 || number > expected)) problems.push(`${scenario.name} is not numbered 1 to ${expected}`);\n";
const NO_SCENARIO = "found.length === 0 ? [`${dir} holds no scenario`] : []";
const CONTRIBUTE_RUN = "  return { chosen: [...chosen, ...contribute], problems };";
const CONTRIBUTE_EMPTY = ", ...holdsNone(folders.contribute, contribute)]";
const CONTRIBUTE_RAN = killer(RUN_TEST, "with no argument the runner runs the 15 scenarios and the contribute scenarios in one run");
const CONTRIBUTE_REFUSED = killer(RUN_TEST, "with no argument a missing or empty contribute folder fails the runner before any test starts");
const ONLY_CHECK = "  if (parsed.only !== null && chosen.length !== parsed.only.length) problems.push(`--only names a scenario that has no file: ${parsed.only.join(\", \")}`);\n";
const EXIT_MAP = "  return result.status === 0 ? EXIT.ok : EXIT.failed;";
const CONTEXT_FILTER = "  return Object.fromEntries(Object.entries(env).filter(([key]) => key !== \"NODE_TEST_CONTEXT\"));";
const ARGUMENT = '    else if (argv[index] === "--only" && value !== undefined) parsed.only = value.split(",").map(Number);';

export const rows = [
  { id: "m230-a-missing-scenario-is-no-problem", mutant: "M230", defect: "the completeness check lets a scenario number with no file pass", killedBy: [NUMBERS], edits: [swap(RUN, NO_FILE, "")] },
  { id: "m230-a-repeated-scenario-is-no-problem", mutant: "M230", defect: "the completeness check lets a scenario number with two files pass", killedBy: [NUMBERS], edits: [swap(RUN, TWO_FILES, "")] },
  { id: "m230-an-out-of-range-scenario-is-no-problem", mutant: "M230", defect: "the completeness check lets a scenario file outside 1 to 15 pass", killedBy: [NUMBERS], edits: [swap(RUN, OUT_OF_RANGE, "")] },
  { id: "m230-an-empty-folder-passes", mutant: "M230", defect: "the runner passes a folder that holds no scenario, so a pass that checked nothing counts", killedBy: [EMPTY_FOLDER], edits: [swap(RUN, NO_SCENARIO, "[]")] },
  { id: "m231-a-failing-scenario-exits-zero", mutant: "M231", defect: "the runner exits 0 when a scenario failed", killedBy: [FAILING, JUNIT], edits: [swap(RUN, EXIT_MAP, "  return EXIT.ok;")] },
  { id: "m231-the-test-context-reaches-the-scenarios", mutant: "M231", defect: "the runner leaves NODE_TEST_CONTEXT in the environment of the scenario run, so a nested run reports to its parent and not to the gate", killedBy: [FAILING, JUNIT], edits: [swap(RUN, CONTEXT_FILTER, "  return env;")] },
  { id: "m232-an-unknown-only-number-is-accepted", mutant: "M232", defect: "--only accepts a scenario number that has no file", killedBy: [ONLY_MISSING], edits: [swap(RUN, ONLY_CHECK, "")] },
  { id: "m232-only-is-ignored", mutant: "M232", defect: "--only no longer parses its list of numbers", killedBy: [ONLY_MISSING], edits: [swap(RUN, ARGUMENT, '    else if (argv[index] === "--only" && value !== undefined) parsed.only = [];')] },
  { id: "m233-the-contribute-folder-is-not-run", mutant: "M233", defect: "npm run e2e leaves the scenarios of e2e/contribute out of the run", killedBy: [CONTRIBUTE_RAN], edits: [swap(RUN, CONTRIBUTE_RUN, "  return { chosen, problems };")] },
  { id: "m233-an-empty-contribute-folder-passes", mutant: "M233", defect: "npm run e2e passes when e2e/contribute is missing or holds no scenario", killedBy: [CONTRIBUTE_REFUSED], edits: [swap(RUN, CONTRIBUTE_EMPTY, "]")] },

  { id: "m148-clients-run-under-a-client", mutant: "M148", defect: "npm run e2e:clients starts clients when a client is a process ancestor", killedBy: [killer(CLIENTS_TEST, "a client among the ancestors is refused with the line of copy item 71 and the typed command, and nothing starts or is written")], edits: [swap(CLIENTS_RUN, "  if (found !== null) {", "  if (false) {")] },
  { id: "m148-clients-refuses-in-a-plain-terminal", mutant: "M148", defect: "npm run e2e:clients refuses in a plain terminal and runs under a client", killedBy: [killer(CLIENTS_TEST, "a client among the ancestors is refused with the line of copy item 71 and the typed command, and nothing starts or is written"), killer(CLIENTS_TEST, "with no client above it the run goes on, proves each client once in order and writes one section")], edits: [swap(CLIENTS_RUN, "  if (found !== null) {", "  if (found === null) {")] },
  { id: "m148-clients-refusal-prints-no-command", mutant: "M148", defect: "the refusal of npm run e2e:clients prints no command for the owner's terminal", killedBy: [killer(CLIENTS_TEST, "a client among the ancestors is refused with the line of copy item 71 and the typed command, and nothing starts or is written")], edits: [swap(CLIENTS_RUN, "err(`${refusalLine(typedCommand(argv, env))}\\n`);", 'err("refused\\n");')] },
  { id: "m148-clients-refusal-exits-1", mutant: "M148", defect: "the refusal of npm run e2e:clients exits with a code other than 3", killedBy: [killer(CLIENTS_TEST, "a client among the ancestors is refused with the line of copy item 71 and the typed command, and nothing starts or is written")], edits: [swap(CLIENTS_RUN, "    return EXIT.notRun;\n  }\n  const record = deps.record", "    return EXIT.failed;\n  }\n  const record = deps.record")] },
  { id: "m148-clients-refusal-goes-on", mutant: "M148", defect: "the refusal of npm run e2e:clients prints its line and then starts the clients and writes a section", killedBy: [killer(CLIENTS_TEST, "a client among the ancestors is refused with the line of copy item 71 and the typed command, and nothing starts or is written")], edits: [swap(CLIENTS_RUN, "    return EXIT.notRun;\n  }\n  const record = deps.record", "  }\n  const record = deps.record")] },
  { id: "m148-clients-unreadable-ancestry-is-no-client", mutant: "M148", defect: "npm run e2e:clients treats an unreadable process ancestry as no client", killedBy: [killer(CLIENTS_TEST, "an ancestry that cannot be read is refused the same way and says so")], edits: [swap(CLIENTS_RUN, "ps === null ? UNKNOWN_CLIENT : (deps.ancestor ?? clientAncestor)({ ps })", "ps === null ? null : (deps.ancestor ?? clientAncestor)({ ps })")] },

  { id: "m80-live-skips-the-token-reads", mutant: "M80", defect: "npm run e2e:live makes its first call without the token read of the agent's gh", killedBy: [killer(LIVE_TEST, TOKEN_STOP_TEST), killer(LIVE_TEST, CLASSIC_AGENT_TEST)], edits: [swap(LIVE_RUN, `const problems = ${TOKEN_CALL};`, "const problems = [];")] },
  { id: "m80-live-goes-on-after-one-token-problem", mutant: "M80", defect: "npm run e2e:live goes on when exactly one token problem of the agent's gh is found", killedBy: [killer(LIVE_TEST, CLASSIC_AGENT_TEST), killer(LIVE_TEST, TOKEN_STOP_TEST)], edits: [swap(LIVE_RUN, "if (problems.length === 0) return { record };", "if (problems.length < 2) return { record };")] },
  { id: "m80-live-token-stop-exits-1", mutant: "M80", defect: "npm run e2e:live stops on a failed token read with a code other than 3", killedBy: [killer(LIVE_TEST, TOKEN_STOP_TEST), killer(LIVE_TEST, CLASSIC_AGENT_TEST)], edits: [swap(LIVE_RUN, "  return { exit: EXIT.notRun };\n}\n\nfunction prepare", "  return { exit: EXIT.failed };\n}\n\nfunction prepare")] },
  { id: "m80-live-token-stop-goes-on", mutant: "M80", defect: "npm run e2e:live prints the failed token reads and then goes on to the first call", killedBy: [killer(LIVE_TEST, TOKEN_STOP_TEST), killer(LIVE_TEST, CLASSIC_AGENT_TEST)], edits: [swap(LIVE_RUN, "  return { exit: EXIT.notRun };\n}\n\nfunction prepare", "  return { record };\n}\n\nfunction prepare")] },
  { id: "m80-live-reads-the-tokens-without-the-agent-environment", mutant: "M80", defect: "the first token read of npm run e2e:live runs without the agent's settings folder", killedBy: [killer(LIVE_TEST, DEFAULT_LOGIN_TEST), killer(LIVE_TEST, CLASSIC_AGENT_TEST)], edits: [swap(LIVE_RUN, TOKEN_CALL, "(deps.tokenProblems ?? tokenProblems)({ cwd: deps.cwd ?? ROOT, env: {}, gh: deps.tokenGh })")] },

  { id: "m316-live-stops-on-the-default-login-warning", mutant: "M316", defect: "npm run e2e:live treats the warning about the default gh login as a refusal and stops before its first call", killedBy: [killer(LIVE_TEST, DEFAULT_LOGIN_TEST)], edits: [swap(LIVE_RUN, "if (problems.length === 0) return { record };", "if (problems.length === 0 && warning === null) return { record };")] },
  { id: "m316-live-hides-the-default-login-warning", mutant: "M316", defect: "npm run e2e:live does not print the warning about the default gh login", killedBy: [killer(LIVE_TEST, DEFAULT_LOGIN_TEST), killer(LIVE_TEST, CLASSIC_AGENT_TEST)], edits: [swap(LIVE_RUN, "if (warning !== null) err(`${warning}\\n`);", "")] },
  { id: "m316-bootstrap-check-fails-on-the-default-login-warning", mutant: "M316", defect: "npm run bootstrap:check exits 1 when the default gh login holds a classic or admin token", killedBy: [killer(BOOTSTRAP_TOKEN_TEST, "--check exits 0 with one warning line when only the default login is classic or an admin login")], edits: [swap(BOOTSTRAP, "return problems.length === 0 ? EXIT.ok : EXIT.failed;", "return problems.length === 0 && bootstrapNotices({ cwd: io.cwd, env: io.env, gh: deps.gh }).length === 0 ? EXIT.ok : EXIT.failed;")] },
  { id: "m316-bootstrap-warning-drops-the-limit", mutant: "M316", defect: "the warning about the default gh login does not state the limit", killedBy: [killer(BOOTSTRAP_TOKEN_TEST, "--check exits 0 with one warning line when only the default login is classic or an admin login")], edits: [swap(BOOTSTRAP, "return `warning: ${finding.text}. ${DEFAULT_LOGIN_LIMIT}`;", "return `warning: ${finding.text}.`;")] },
  { id: "m316-bootstrap-token-problems-read-the-default-login", mutant: "M316", defect: "tokenProblems returns the problem of the default gh login again, so it is a refusal", killedBy: [killer(BOOTSTRAP_TOKEN_TEST, "tokenProblems makes the agent's read alone and none of the default read, without the hook, Node and tool checks")], edits: [swap(BOOTSTRAP, "  return [problemOf(finding)];\n}\n\nexport function defaultLoginNotice", "  return [problemOf(finding), ...[defaultLoginNotice({ cwd, env, gh })].filter((line) => line !== null)];\n}\n\nexport function defaultLoginNotice")] },

  { id: "m520-clients-run-the-plugin-of-the-repository", mutant: "M520", defect: "npm run e2e:clients starts Claude, OMP and Codex with the plugin of the repository and not with the sandbox copy", killedBy: [killer(COPY_TEST, "Claude is started with the sandbox copy of the product and not with the plugin of the repository"), killer(COPY_TEST, "OMP is started with the extension of the sandbox copy and not with the one of the repository"), killer(COPY_TEST, "the Codex hooks run the launcher of the sandbox copy and never the one of the repository")], edits: [swap(PROVE, SANDBOX_WIRING, REPOSITORY_WIRING)] },
  { id: "m500-no-native-source-still-waits", mutant: "M500", defect: "the settle wait is applied when no native review source is on, so the fallback reviewer is asked one full settle wait late", killedBy: [NO_NATIVE_SOURCE], edits: [swap(REVIEWERS_RUN, NO_NATIVE_SOURCE_GUARD, "")] },
  { id: "m620-branches-only-gets-a-change-host", mutant: "M620", defect: "a project on branches-only gets the change host of its repository, so pr watch and pr request-reviews read the pull request", killedBy: [NO_PULL_READ], edits: [swap(BOOTSTRAP_SCRIPT, BRANCHES_ONLY_GUARD, "")] },
];
