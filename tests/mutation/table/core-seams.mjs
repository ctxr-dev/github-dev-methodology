const PUBLISH = ".github/workflows/publish.yml";
const EXEC = "plugins/calmer/skills/calmer/scripts/core/exec.mjs";
const SWITCH = "plugins/calmer/skills/calmer/scripts/core/switch.mjs";
const INTEGRITY = "tests/tools/release/integrity.mjs";
const FILES_LIB = "tests/repo-rules/lib/files.mjs";

const PUBLISH_TEST = "tests/seams/publish-workflow.test.mjs";
const EXEC_TEST = "tests/seams/exec.test.mjs";
const SWITCH_TEST = "tests/seams/switch.test.mjs";
const INTEGRITY_TEST = "tests/seams/integrity.test.mjs";
const EXEC_GAP = "tests/mutation/gaps/exec.test.mjs";
const SWITCH_GAP = "tests/mutation/gaps/switch.test.mjs";
const BOOTSTRAP = "plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
const COMPOSE_DRIFT_TEST = "tests/seams/compose-drift.test.mjs";
const SOURCE_SCAN_TEST = "tests/seams/source-scan.test.mjs";
const PREVIEW = "plugins/calmer/skills/calmer/scripts/core/preview.mjs";
const SESSION_TEST = "tests/seams/session-binding.test.mjs";
const FS_ATOMIC = "plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
const WORK_KEY = "plugins/calmer/skills/calmer/scripts/core/work-key.mjs";
const RELEASE = ".github/workflows/release.yml";
const FS_ATOMIC_TEST = "tests/seams/fs-atomic.test.mjs";
const FS_ATOMIC_GAP = "tests/mutation/gaps/fs-atomic.test.mjs";
const WORK_KEY_TEST = "tests/seams/work-key.test.mjs";
const RELEASE_TEST = "tests/seams/release-workflow.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const SYMLINK_WRITE = killer(FS_ATOMIC_TEST, "a symlink as the target is refused and nothing is written through it");
const SYMLINK_CREATE = killer(FS_ATOMIC_TEST, "createExclusive makes a 0600 file once and reports the loser of a race");
const SYMLINK_COPY = killer(FS_ATOMIC_TEST, "copyFileKind copies raw bytes once, keeps the mode and refuses symlinks");
const SYMLINK_EMPTY_DIR = killer(FS_ATOMIC_TEST, "removeEmptyDirKind removes only an empty folder and refuses symlinks and unmapped kinds");
const SYMLINK_REMOVE = killer(FS_ATOMIC_GAP, "removeKind removes a file and refuses a symlink, leaving both the link and what it points at");
const TYPED_REFUSED = killer(FS_ATOMIC_TEST, "a machine file refuses a token in a typed field, names the field and keeps the old file");
const TYPED_PROPERTY = killer(FS_ATOMIC_TEST, "property: a typed field is refused exactly when it holds the token, and accepted values round-trip");
const CANONICAL_KEY = killer(WORK_KEY_TEST, "the canonical form strips the hash, upper-cases letter keys and keeps numbers");
const KEY_FORMS = killer(WORK_KEY_TEST, "four key forms are accepted with the default pattern");
const RELEASE_CLEAN = killer(RELEASE_TEST, "the release.yml of this repository only verifies the tag and has no problem");
const RELEASE_RECORD = killer(RELEASE_TEST, "C133: the record step as written passes on the tree that the record covers");
const RELEASE_CHANGELOG = killer(RELEASE_TEST, "the changelog step fails on an empty section, a missing heading and a missing file, and passes on text");
const RELEASE_VERSION = killer(RELEASE_TEST, "a tag name with shell syntax in it fails the version and changelog steps and runs nothing");
const RELEASE_RECORD_FAILS = killer(RELEASE_TEST, "C133: the record step as written fails when the tag's commit is not the tree that the record covers, and writes nothing");
const LEASE_KEY = killer("tests/seams/lease-key.test.mjs", "every spelling of one key names one lease directory");
const REFUSING_TYPES = ["id", "digest", "enum", "number", "path"];
const refusing = (types) => `const REFUSING_TYPES = new Set([${types.map((type) => `"${type}"`).join(", ")}]);`;
const withoutType = (type) => refusing(REFUSING_TYPES.filter((name) => name !== type));
const BINDS_LOCK = killer(SESSION_TEST, "config set of a lock through the real command binds the preview to the session that the client gives");
const BINDS_INIT = killer(SESSION_TEST, "the lock preview of init through the real command is bound to the session too");
const REFUSES_OTHER = killer(SESSION_TEST, "a lock preview from one session is refused in another session and applies in its own");
const BINDS_NONE = killer(SESSION_TEST, "where no client gives a session the preview is bound to none and applies from any shell");
const COMPOSE_CONFIG_TEST = "tests/seams/compose-config.test.mjs";
const BOOTSTRAP_TEST = "tests/seams/bootstrap.test.mjs";
const CLIENT_CAPABILITY = killer(COMPOSE_CONFIG_TEST, "a key that requires a client id is active under that client, and inert under another client or none");
const MERGE_METHODS_CUT = killer(BOOTSTRAP_TEST, "a key that requires work-items or a client id resolves by capability, and a name that is neither is never met");
const FAKE_PROVIDER = "tests/helpers/fake-provider.mjs";
const FAKE_SHAPES_TEST = "tests/seams/fake-provider-shapes.test.mjs";
const FAKE_MERGE = killer(FAKE_SHAPES_TEST, "the fake provider answers merge with the keys the real GitHub host answers it with");
const FAKE_NAMES = killer(FAKE_SHAPES_TEST, "the fake provider answers requestReviews with the list of names it asked for, as the real host does");
const FAKE_REPLY = killer(FAKE_SHAPES_TEST, "the fake provider answers reply with the keys the real GitHub host answers it with");
const FAKE_RERUN = killer(FAKE_SHAPES_TEST, "the fake provider answers rerunChecks with the keys the real GitHub host answers it with");
const FAKE_QUEUE = killer(FAKE_SHAPES_TEST, "the fake provider answers queue with the keys the real GitHub host answers it with");
const DOCTOR_SEAMS = "plugins/calmer/skills/calmer/scripts/core/doctor-checks/core-seams.mjs";
const DOCTOR_BINDING_PRINTS = killer("tests/seams/doctor-binding.test.mjs", "a shell with no client session id gets the preview-binding line from the real doctor command");
const DRIFT_MEMBERS_GAP = killer("tests/mutation/gaps/drift-members.test.mjs", "the production GitHub host reads its contract folder when a row or a probe is asked for, once, and not when the provider is only created");

const NO_TOKEN = killer(PUBLISH_TEST, "C135: no workflow of the repository holds a token");
const TAG_FIRST = killer(PUBLISH_TEST, "C135: the tag input is checked by the first step");
const TAG_ONCE = killer(PUBLISH_TEST, "C135: the tag reaches the job through one environment variable");
const SCAN_ANCHORS = killer(SOURCE_SCAN_TEST, "the source scan reads one pinned file of every tree that the size and comment rules claim to cover");
const SCAN_FLOORS = killer(SOURCE_SCAN_TEST, "the source scan holds at least as many files in each tree as the floor that was measured");
const OMP_SINKS_LIB = "tests/repo-rules/lib/omp-sinks.mjs";
const SINKS_TEST = "tests/repo-rules/sinks.test.mjs";
const OMP_WORKER_NAMED = killer(SINKS_TEST, "an OMP extension file other than maskhost.js that starts a worker thread fails and is named");
const OMP_HOST_BY_PATH = killer(SINKS_TEST, "maskhost.js may start a worker thread only under its own name and folder");
const OMP_FOLDER_ONLY = killer(SINKS_TEST, "the OMP scan reads the OMP folder only, and no rule but the worker rule reaches it");
const OMP_SHIPPED = killer(SINKS_TEST, "the OMP extension files start no worker thread except the mask host");

const CHECKOUT = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1";
const SETUP_NODE = "actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1";
const TAG_STEP = [
  "      - name: Check the tag",
  "        run: |",
  '          [[ "$TAG" =~ ^v[0-9]+\\.[0-9]+\\.[0-9]+$ ]] || { echo "the tag input must be a plain version tag such as v2.0.0"; exit 1; }',
  "",
].join("\n");

const BINARY = "  const binary = (tool) => recordedBinary(home, tool, read);";
const PS_CATCH = ["        row = processRow(pid);", "      } catch {", "        return UNKNOWN_CLIENT;"].join("\n");
const psCatch = (pattern) => ["        row = processRow(pid);", "      } catch (error) {", `        return ${pattern}.test(error.message) ? null : UNKNOWN_CLIENT;`].join("\n");

const RULE_LINES = {
  pull_request: '  { type: "pull_request", wanted: true, say: "the main ruleset has no pull-request rule" },\n',
  non_fast_forward: '  { type: "non_fast_forward", wanted: true, say: "the main ruleset lets a force-push through: it has no non_fast_forward rule" },\n',
  deletion: '  { type: "deletion", wanted: true, say: "the main ruleset lets a deletion through: it has no deletion rule" },\n',
};
const STATUS_RULE = '{ type: "required_status_checks", wanted: false,';

const DURATION_GUARD = 'if (milliseconds <= 0 || milliseconds > MAX_AHEAD_MS) throw new SwitchRefused("a switch lasts at most 24 hours");';

const PATHS = "plugins/calmer/skills/calmer/scripts/core/paths.mjs";
const ROOT_TEST = "tests/seams/worktrees-root.test.mjs";
const ROOT_OVERLAPS = killer(ROOT_TEST, "D895: a folder that is the Calmer home, lies inside it or holds it overlaps the home");
const ROOT_APART = killer(ROOT_TEST, "D895: the worktrees folder of the home and folders beside the home do not overlap it");
const ROOT_TWO_DOTS = killer(ROOT_TEST, "D895: a folder whose name starts with two dots inside the home still overlaps it");
const ROOT_LINK = killer(ROOT_TEST, "D895: a folder that reaches the home through a link overlaps it");
const ROOT_TREE = killer(ROOT_TEST, "D852: the home tree lists its worktrees folder only while that folder is the root in use");
const ROOT_DEFAULT_VISIBLE = killer(ROOT_TEST, "D852: the default worktrees root is a visible folder of the account, not a dot folder");
const ROOT_RECORDED_MOVES = killer(ROOT_TEST, "D852: a root recorded in the home config moves every worktree folder and leaves the legacy folder alone");
const ROOT_LEGACY_ONLY = killer(ROOT_TEST, "D852: with no recorded root the only worktrees root is the legacy folder");
const ROOT_NOT_HONOURED = killer(ROOT_TEST, "D852: a recorded root that is relative, empty or not text is not honoured, and neither is a config that cannot be read");
const LIST_SOURCE = "plugins/calmer/skills/calmer/scripts/core/worktrees/list.mjs";
const FOREIGN_SOURCE = "plugins/calmer/skills/calmer/scripts/core/worktrees/foreign.mjs";
const SKILL_SOURCE = "plugins/calmer/skills/calmer/SKILL.md";
const LIST_CONTRACT_TEST = "tests/seams/worktrees-list-contract.test.mjs";
const LIST_REAL_OUTPUT = killer(LIST_CONTRACT_TEST, "the real worktrees list --json output validates and every section has the columns of the golden");
const LIST_HEADINGS = killer(LIST_CONTRACT_TEST, "the printed table keeps the four headings in order and the leased row in its fixed column order");
const LIST_SKILL_SENTENCE = killer(LIST_CONTRACT_TEST, "the skill sentence that says to print the list verbatim is in SKILL.md exactly once, as a line of its own list");

const CORE_SEAMS_CHECK = "plugins/calmer/skills/calmer/scripts/commands/validate-release/core-seams.mjs";
const SECRETS_EMISSIONS = "tests/seams/lib/real-output/secrets-emissions.mjs";
const INIT_MENU_SCHEMA = "tests/fixtures/contracts/schemas/init-menu.schema.json";
const INIT_QUESTIONS_SCHEMA = "tests/fixtures/contracts/schemas/init-questions.schema.json";
const REAL_OUTPUT_TEST = "tests/seams/real-output.test.mjs";
const REAL_OUTPUT_CLEAN = killer(REAL_OUTPUT_TEST, "the real output of every frozen emitter validates against its frozen schema");
const REAL_OUTPUT_MISSING = killer(REAL_OUTPUT_TEST, "a missing schema file and a missing manifest are reported and nothing throws");
const REAL_OUTPUT_INIT_MENU = killer(REAL_OUTPUT_TEST, "a schema that the real output of init --menu --json no longer meets is named with that output");
const REAL_OUTPUT_INIT_QUESTIONS = killer(REAL_OUTPUT_TEST, "a schema that the real output of init --categories pull-requests --questions --json no longer meets is named with that output");
const REAL_OUTPUT_BLOCK = killer(REAL_OUTPUT_TEST, "a schema that the real output of block record no longer meets is named with that output");
const REAL_OUTPUT_ALLOW = killer(REAL_OUTPUT_TEST, "a schema that the real output of secrets-allow no longer meets is named with that output");
const REAL_OUTPUT_PUSH = killer(REAL_OUTPUT_TEST, "a schema that the real output of push record no longer meets is named with that output");
const REAL_OUTPUT_MANIFEST = killer(REAL_OUTPUT_TEST, "a schema that the real output of pattern data manifest no longer meets is named with that output");

export const rows = [
  { id: "m25-token-in-the-job-environment", mutant: "M25", defect: "publish.yml sets NODE_AUTH_TOKEN from a secret in the job environment", killedBy: [NO_TOKEN], edits: [swap(PUBLISH, "      TAG: ${{ inputs.tag }}", "      TAG: ${{ inputs.tag }}\n      NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}")] },
  { id: "m25-secret-passed-to-setup-node", mutant: "M25", defect: "publish.yml passes a secret to setup-node as a token", killedBy: [NO_TOKEN], edits: [swap(PUBLISH, "          registry-url: https://registry.npmjs.org", "          registry-url: https://registry.npmjs.org\n          token: ${{ secrets.NPM_TOKEN }}")] },
  { id: "m25-checkout-pinned-to-a-tag", mutant: "M25", defect: "publish.yml uses actions/checkout at a movable tag, not a full SHA", killedBy: [NO_TOKEN], edits: [swap(PUBLISH, CHECKOUT, "actions/checkout@v4")] },
  { id: "m25-setup-node-pinned-to-a-short-sha", mutant: "M25", defect: "publish.yml uses actions/setup-node at a short SHA, not a full one", killedBy: [NO_TOKEN], edits: [swap(PUBLISH, SETUP_NODE, "actions/setup-node@949feb2")] },
  { id: "m25-setup-node-pinned-to-a-branch", mutant: "M25", defect: "publish.yml uses actions/setup-node at a branch", killedBy: [NO_TOKEN], edits: [swap(PUBLISH, SETUP_NODE, "actions/setup-node@main")] },
  { id: "m25-tag-check-removed", mutant: "M25", defect: "publish.yml no longer checks the tag input in its first step", killedBy: [TAG_FIRST], edits: [swap(PUBLISH, TAG_STEP, "")] },
  { id: "m25-tag-check-unanchored", mutant: "M25", defect: "the tag check of publish.yml has no end anchor, so a tag with a command after the version passes", killedBy: [TAG_FIRST], edits: [swap(PUBLISH, "^v[0-9]+\\.[0-9]+\\.[0-9]+$ ]]", "^v[0-9]+\\.[0-9]+\\.[0-9]+ ]]")] },
  { id: "m25-checkout-ref-is-the-raw-input", mutant: "M25", defect: "the checkout of publish.yml reads inputs.tag directly and not the checked variable", killedBy: [TAG_ONCE], edits: [swap(PUBLISH, "          ref: refs/tags/${{ env.TAG }}", "          ref: refs/tags/${{ inputs.tag }}")] },
  { id: "m25-tag-input-written-into-a-script", mutant: "M25", defect: "a script step of publish.yml has inputs.tag written into its text", killedBy: [TAG_ONCE], edits: [swap(PUBLISH, 'test "v${version}" = "${TAG}"', 'test "v${version}" = "${{ inputs.tag }}"')] },

  { id: "m11-exec-spawns-with-inherited-output", mutant: "M11", defect: "exec.mjs spawns its child with the output inherited instead of piped, so the caller reads nothing and the child writes to the terminal", killedBy: [killer(EXEC_TEST, "a child is always piped and a request to inherit is refused")], edits: [swap(EXEC, 'stdio: ["pipe", "pipe", "pipe"],', 'stdio: "inherit",')] },

  { id: "m29-git-found-through-path", mutant: "M29", defect: "exec.mjs runs the git that PATH finds and not the recorded one", killedBy: [killer(EXEC_TEST, "a git planted in a bin folder below the repo is never run, the recorded git is")], edits: [swap(EXEC, BINARY, '  const binary = (tool) => (tool === "git" ? "git" : recordedBinary(home, tool, read));')] },
  { id: "m29-gh-found-through-path", mutant: "M29", defect: "exec.mjs runs the gh that PATH finds and not the recorded one", killedBy: [killer(EXEC_TEST, "a missing, unreadable or non-executable record makes the seam refuse")], edits: [swap(EXEC, BINARY, '  const binary = (tool) => (tool === "gh" ? "gh" : recordedBinary(home, tool, read));')] },
  { id: "m29-missing-record-falls-back-to-path", mutant: "M29", defect: "exec.mjs falls back to the program name, and so to PATH, when no record can be read", killedBy: [killer(EXEC_TEST, "a missing, unreadable or non-executable record makes the seam refuse")], edits: [swap(EXEC, "    throw new ExecRefused(`there is no readable record of ${tool}: run calmer doctor`);", "    return tool;")] },
  { id: "m29-relative-record-accepted", mutant: "M29", defect: "exec.mjs accepts a relative path in the record, which a spawn then looks up through PATH", killedBy: [killer(EXEC_TEST, "M29: a relative record is refused")], edits: [swap(EXEC, 'if (typeof path !== "string" || !isAbsolute(path)) throw new ExecRefused(`there is no recorded', 'if (typeof path !== "string") throw new ExecRefused(`there is no recorded')] },
  { id: "m29-directory-accepted-as-a-program", mutant: "M29", defect: "exec.mjs no longer checks that the recorded program is a file", killedBy: [killer(EXEC_TEST, "M29: a directory recorded for a program is refused")], edits: [swap(EXEC, '    if (!statSync(path).isFile()) throw new Error("not a file");\n', "")] },
  { id: "m29-cleanpath-keeps-relative-entries", mutant: "M29", defect: "cleanPath keeps the relative entries of PATH", killedBy: [killer(EXEC_TEST, "cleanPath drops relative entries")], edits: [swap(EXEC, ".filter((entry) => isAbsolute(entry) && !barred.some(", ".filter((entry) => !barred.some(")] },

  { id: "m79-asks-for-a-required-status-check", mutant: "M79", defect: "the release step asks the main ruleset for a required status check", killedBy: [killer(INTEGRITY_TEST, "M79: the main ruleset is refused when it asks for a required status check")], edits: [swap(INTEGRITY, STATUS_RULE, '{ type: "required_status_checks", wanted: true,')] },
  { id: "m79-accepts-no-pull-request-rule", mutant: "M79", defect: "the release step accepts a main ruleset with no pull-request rule", killedBy: [killer(INTEGRITY_TEST, "M79: the main ruleset is refused with no pull-request rule")], edits: [swap(INTEGRITY, RULE_LINES.pull_request, "")] },
  { id: "m79-accepts-a-force-push", mutant: "M79", defect: "the release step accepts a main ruleset that lets a force-push through", killedBy: [killer(INTEGRITY_TEST, "M79: the main ruleset is refused with no pull-request rule")], edits: [swap(INTEGRITY, RULE_LINES.non_fast_forward, "")] },
  { id: "m79-accepts-a-deletion", mutant: "M79", defect: "the release step accepts a main ruleset that lets a deletion through", killedBy: [killer(INTEGRITY_TEST, "M79: the main ruleset is refused with no pull-request rule")], edits: [swap(INTEGRITY, RULE_LINES.deletion, "")] },

  { id: "m149-ps-found-through-path", mutant: "M149", defect: "clientAncestor runs the ps that PATH finds and not the recorded one", killedBy: [killer(EXEC_TEST, "clientAncestor walks the ancestors with the recorded ps")], edits: [swap(EXEC, BINARY, '  const binary = (tool) => (tool === "ps" ? "ps" : recordedBinary(home, tool, read));')] },
  { id: "m149-no-ps-entry-counts-as-no-client", mutant: "M149", defect: "a record with no ps entry counts as no client above", killedBy: [killer(EXEC_TEST, "a failed ps is the safe side"), killer(EXEC_GAP, "a record that lists git and gh and has no ps entry")], edits: [swap(EXEC, PS_CATCH, psCatch("/there is no recorded/"))] },
  { id: "m149-unreadable-record-counts-as-no-client", mutant: "M149", defect: "an unreadable record counts as no client above", killedBy: [killer(EXEC_TEST, "a failed ps is the safe side")], edits: [swap(EXEC, PS_CATCH, psCatch("/no readable record/"))] },
  { id: "m149-non-executable-ps-counts-as-no-client", mutant: "M149", defect: "a ps entry that is not executable counts as no client above", killedBy: [killer(EXEC_TEST, "a failed ps is the safe side")], edits: [swap(EXEC, PS_CATCH, psCatch("/missing or not executable/"))] },

  { id: "m157-off-runs-under-a-client", mutant: "M157", defect: "the switch writer runs under a client ancestor", killedBy: [killer(SWITCH_TEST, "the writer refuses under a client")], edits: [swap(SWITCH, '  if (ancestor !== null) throw new SwitchRefused("this command refuses to run under a client: run it in your own terminal");\n', "")] },
  { id: "m157-unknown-ancestor-counts-as-no-client", mutant: "M157", defect: "the switch writer treats an unknown ancestor as no client", killedBy: [killer(SWITCH_TEST, "the writer refuses under a client")], edits: [swap(SWITCH, "  if (ancestor !== null) throw", '  if (ancestor !== null && ancestor !== "unknown") throw')] },
  { id: "m157-off-writes-no-end-time", mutant: "M157", defect: "the switch writer writes a switch with no end time", killedBy: [killer(SWITCH_TEST, "the writer turns a switch off until an end time")], edits: [swap(SWITCH, '  if (action === "off") next[kind] = { until: new Date(now + parseDuration(duration)).toISOString() };', '  if (action === "off") next[kind] = {};')] },
  { id: "m157-for-above-24-hours-accepted", mutant: "M157", defect: "the duration parser accepts a duration above 24 hours", killedBy: [killer(SWITCH_TEST, "durations are minutes or hours, at most 24 hours")], edits: [swap(SWITCH, DURATION_GUARD, 'if (milliseconds <= 0) throw new SwitchRefused("a switch lasts at most 24 hours");')] },
  { id: "m157-for-zero-accepted", mutant: "M157", defect: "the duration parser accepts a duration of zero", killedBy: [killer(SWITCH_TEST, "durations are minutes or hours, at most 24 hours")], edits: [swap(SWITCH, DURATION_GUARD, 'if (milliseconds > MAX_AHEAD_MS) throw new SwitchRefused("a switch lasts at most 24 hours");')] },
  { id: "m157-for-24-hours-refused", mutant: "M157", defect: "the duration parser refuses exactly 24 hours", killedBy: [killer(SWITCH_TEST, "durations are minutes or hours, at most 24 hours"), killer(SWITCH_GAP, "a duration of exactly 24 hours is accepted")], edits: [swap(SWITCH, DURATION_GUARD, 'if (milliseconds <= 0 || milliseconds >= MAX_AHEAD_MS) throw new SwitchRefused("a switch lasts at most 24 hours");')] },
  { id: "m157-off-replaces-the-other-switch", mutant: "M157", defect: "turning one switch off drops the other switch", killedBy: [killer(SWITCH_TEST, "the writer turns a switch off until an end time")], edits: [swap(SWITCH, '  const next = { v: ON_DISK_VERSION, ...(current.status === "ok" ? current.value : {}) };', "  const next = { v: ON_DISK_VERSION };")] },
  { id: "m260-host-gets-no-drift-members", mutant: "M260", defect: "the production GitHub host is created without the drift members, so its provider has no lock rows and no probes", killedBy: [killer(COMPOSE_DRIFT_TEST, "the production GitHub host gives its provider the drift rows and probes")], edits: [swap(BOOTSTRAP, "members: lazyDriftMembers(githubDriftMembers, options.transport) })", "})")] },
  { id: "m260-context-returns-no-probes", mutant: "M260", defect: "the composed context returns no probe for a project on GitHub", killedBy: [killer(COMPOSE_DRIFT_TEST, "a project on GitHub composes the GitHub drift probes and makes no gh call")], edits: [swap(BOOTSTRAP, "probes: () => (hostProvider === null ? [] : hostProvider.probes()),", "probes: () => [],")] },
  { id: "m260-contracts-are-empty", mutant: "M260", defect: "the production host's provider returns no lock rows although its members have them", killedBy: [killer(COMPOSE_DRIFT_TEST, "the production GitHub host gives its provider the drift rows and probes")], edits: [swap(BOOTSTRAP, "contracts: () => members().contracts(), probes: () => members().probes()", "contracts: () => [], probes: () => members().probes()")] },
  { id: "m277-drift-members-are-built-when-the-host-is-created", mutant: "M277", defect: "the production GitHub host builds its drift members as soon as a provider is created, so the hook path that only reads scope facts reads the contract files", killedBy: [DRIFT_MEMBERS_GAP], edits: [swap(BOOTSTRAP, "  let built = null;\n  const members = () => (built ??= githubDriftMembers({ transport }));", "  const built = githubDriftMembers({ transport });\n  const members = () => built;")] },
  { id: "m277-drift-members-are-built-on-every-call", mutant: "M277", defect: "the production GitHub host builds its drift members again on every call and keeps none", killedBy: [DRIFT_MEMBERS_GAP], edits: [swap(BOOTSTRAP, "(built ??= githubDriftMembers({ transport }))", "githubDriftMembers({ transport })")] },
  { id: "bootstrap-gains-an-export-that-no-script-uses", mutant: "M1015", defect: "the composition root exports a function that no script imports and that the root does not call, the way hookContext stayed after its caller left, so a dead entry point sits in the module that every composition path reads", killedBy: [killer("tests/seams/bootstrap-exports.test.mjs", "every export of the composition root has a user in another script or inside the root")], edits: [swap(BOOTSTRAP, 'export const lazyTransport = (build) => Object.freeze(lazyPort(build, ["graphql", "rest"]));', 'export const lazyTransport = (build) => Object.freeze(lazyPort(build, ["graphql", "rest"]));\n\nexport const unusedEntryPoint = () => null;')] },
  { id: "files-scan-matches-no-source", mutant: "M400", defect: "the code pattern of the source scan loses the mjs extension, so the size and comment rules read no module of the repository", killedBy: [SCAN_ANCHORS, SCAN_FLOORS], edits: [swap(FILES_LIB, String.raw`\.(?:mjs|cjs|js)$`, String.raw`\.(?:cjs|js)$`)] },
  { id: "files-skip-list-hides-the-tests", mutant: "M401", defect: "the skip list of the source scan also skips tests and e2e, so the size and comment rules read none of their files", killedBy: [SCAN_ANCHORS, SCAN_FLOORS], edits: [swap(FILES_LIB, String.raw`^(?:tests\/fixtures\/|`, String.raw`^(?:tests\/|e2e\/|`)] },
  { id: "fs-write-accepts-a-symlink-target", mutant: "M910", defect: "writeKind no longer refuses a symlink as the target of a write, so a link that someone planted at a state path is replaced and not reported", killedBy: [SYMLINK_WRITE], edits: [swap(FS_ATOMIC, "    refuseSymlink(path);\n    const text = sink.mode", "    const text = sink.mode")] },
  { id: "fs-create-exclusive-accepts-a-symlink-target", mutant: "M910", defect: "createExclusive no longer refuses a symlink target, so a planted link counts as the winner of the race and the caller reads the file that it points at", killedBy: [SYMLINK_CREATE], edits: [swap(FS_ATOMIC, "    refuseSymlink(path);\n    return exclusiveCreate(path, bytes);", "    return exclusiveCreate(path, bytes);")] },
  { id: "fs-copy-accepts-a-symlink-destination", mutant: "M910", defect: "copyFileKind no longer refuses a symlink as the destination, so a planted link reads as a copy that already exists and is left in place", killedBy: [SYMLINK_COPY], edits: [swap(FS_ATOMIC, "    refuseSymlink(destPath);\n", "")] },
  { id: "fs-copy-reads-through-a-symlink-source", mutant: "M910", defect: "copyFileKind opens its source without O_NOFOLLOW, so a symlink as the source is followed and the bytes of the file that it points at are copied", killedBy: [SYMLINK_COPY], edits: [swap(FS_ATOMIC, "constants.O_RDONLY | constants.O_NOFOLLOW", "constants.O_RDONLY")] },
  { id: "fs-remove-empty-dir-accepts-a-symlink", mutant: "M910", defect: "removeEmptyDirKind no longer refuses a symlink, so a link in the place of a folder reaches rmdir and fails with a bare ENOTDIR and not the refusal", killedBy: [SYMLINK_EMPTY_DIR], edits: [swap(FS_ATOMIC, "    refuseSymlink(path);\n    try {\n      rmdirSync(path);", "    try {\n      rmdirSync(path);")] },
  { id: "fs-remove-accepts-a-symlink", mutant: "M910", defect: "removeKind no longer refuses a symlink, so it deletes a link that sits where a state file is expected, where every other method of the seam refuses it", killedBy: [SYMLINK_REMOVE], edits: [swap(FS_ATOMIC, "    refuseSymlink(path);\n    removeQuietly(path);", "    removeQuietly(path);")] },
  { id: "typed-id-field-takes-a-token", mutant: "M911", defect: "a field typed id no longer refuses a token-shaped value, so the write is masked and stored and not refused", killedBy: [TYPED_REFUSED, TYPED_PROPERTY], edits: [swap(FS_ATOMIC, refusing(REFUSING_TYPES), withoutType("id"))] },
  { id: "typed-digest-field-takes-a-token", mutant: "M911", defect: "a field typed digest no longer refuses a token-shaped value, so the write is masked and stored and not refused", killedBy: [TYPED_REFUSED, TYPED_PROPERTY], edits: [swap(FS_ATOMIC, refusing(REFUSING_TYPES), withoutType("digest"))] },
  { id: "typed-enum-field-takes-a-token", mutant: "M911", defect: "a field typed enum no longer refuses a token-shaped value, so the write is masked and stored and not refused", killedBy: [TYPED_REFUSED, TYPED_PROPERTY], edits: [swap(FS_ATOMIC, refusing(REFUSING_TYPES), withoutType("enum"))] },
  { id: "typed-number-field-takes-a-token", mutant: "M911", defect: "a field typed number no longer refuses a token-shaped value, so the write is masked and stored and not refused", killedBy: [TYPED_REFUSED, TYPED_PROPERTY], edits: [swap(FS_ATOMIC, refusing(REFUSING_TYPES), withoutType("number"))] },
  { id: "typed-path-field-takes-a-token", mutant: "M911", defect: "a field typed path no longer refuses a token-shaped value, so the write is masked and stored and not refused", killedBy: [TYPED_REFUSED, TYPED_PROPERTY], edits: [swap(FS_ATOMIC, refusing(REFUSING_TYPES), withoutType("path"))] },
  { id: "work-key-keeps-the-hash", mutant: "M912", defect: "canonicalKey keeps the hash of #42, so one issue has two keys and two lease folders", killedBy: [CANONICAL_KEY], edits: [swap(WORK_KEY, 'String(raw).trim().replace(/^#/, "")', "String(raw).trim()")] },
  { id: "work-key-keeps-the-case", mutant: "M912", defect: "canonicalKey keeps the case of a letter key, so proj2-9 and PROJ2-9 are two keys", killedBy: [CANONICAL_KEY], edits: [swap(WORK_KEY, "? text : text.toUpperCase();", "? text : text;")] },
  { id: "work-key-keeps-the-blanks", mutant: "M912", defect: "canonicalKey keeps the blanks around a key, so a key pasted with a space gives a lease folder that is no safe name", killedBy: [LEASE_KEY], edits: [swap(WORK_KEY, "String(raw).trim().replace(", "String(raw).replace(")] },
  { id: "work-key-pattern-is-not-anchored", mutant: "M912", defect: "the key pattern is not anchored, so any text that holds a key is a key", killedBy: [KEY_FORMS], edits: [swap(WORK_KEY, '`^(?:${pattern})$`, "i")', '`(?:${pattern})`, "i")')] },
  { id: "work-key-pattern-is-case-sensitive", mutant: "M912", defect: "the key pattern is case sensitive, so a key typed in lower case is refused and never reaches the canonical form", killedBy: [CANONICAL_KEY], edits: [swap(WORK_KEY, '})$`, "i");', '})$`, "");')] },
  { id: "release-tag-is-not-compared-with-the-version", mutant: "M913", defect: "release.yml compares the package version with itself and not with the tag, so a tag that is not the package version is released", killedBy: [RELEASE_VERSION], edits: [swap(RELEASE, 'test "v${version}" = "${GITHUB_REF_NAME}" ||', 'test "v${version}" = "v${version}" ||')] },
  { id: "release-asks-to-write-contents", mutant: "M913", defect: "release.yml asks for write access to the contents of the repository", killedBy: [RELEASE_CLEAN], edits: [swap(RELEASE, "  contents: read", "  contents: write")] },
  { id: "release-starts-on-a-branch-push", mutant: "M913", defect: "release.yml starts on the push of a branch as well as on the push of a v tag", killedBy: [RELEASE_CLEAN], edits: [swap(RELEASE, "    tags: ['v*']", "    tags: ['v*']\n    branches: ['**']")] },
  { id: "release-checkout-pinned-to-a-tag", mutant: "M913", defect: "release.yml uses actions/checkout at a movable tag, not a full SHA", killedBy: [RELEASE_CLEAN], edits: [swap(RELEASE, CHECKOUT, "actions/checkout@v4")] },
  { id: "release-changelog-reads-past-its-section", mutant: "M914", defect: "the changelog step reads past the section of the tag, so an empty section passes when an older section has text", killedBy: [RELEASE_CHANGELOG], edits: [swap(RELEASE, String.raw`found && /^## \[/ { exit } found`, "found")] },
  { id: "release-changelog-accepts-blank-lines", mutant: "M914", defect: "the changelog step counts a blank line as text, so a section of blank lines passes", killedBy: [RELEASE_CHANGELOG], edits: [swap(RELEASE, "grep -q '[^[:space:]]'", "grep -q ''")] },
  { id: "release-record-failure-is-swallowed", mutant: "M915", defect: "the record step cannot fail, so a tag whose tree is not the tree of the record is released", killedBy: [RELEASE_RECORD_FAILS], edits: [swap(RELEASE, "integrity.mjs --record", "integrity.mjs --record || true")] },
  { id: "release-record-step-checks-another-thing", mutant: "M915", defect: "the record step runs the integrity list check where it must verify the release record, so the record is never read", killedBy: [RELEASE_CLEAN, RELEASE_RECORD], edits: [swap(RELEASE, "integrity.mjs --record", "integrity.mjs --integrity")] },
  { id: "omp-seam-exempts-every-extension-file", mutant: "M986", defect: "the seam of the OMP scan matches every extension file, so any OMP file may start a worker thread and not only the mask host", killedBy: [OMP_WORKER_NAMED, OMP_HOST_BY_PATH], edits: [swap(OMP_SINKS_LIB, '{ match: (path) => path === "maskhost.js", exempt: ["worker"] },', '{ match: () => true, exempt: ["worker"] },')] },
  { id: "omp-scan-reads-every-folder", mutant: "M987", defect: "the OMP scan reads a file outside the OMP folder too, so a file of the scripts is judged by the OMP seam", killedBy: [OMP_FOLDER_ONLY], edits: [swap(OMP_SINKS_LIB, "if (!fullPath.startsWith(`${OMP}/`)) continue;", "if (false) continue;")] },
  { id: "omp-scan-reads-no-extension-file", mutant: "M988", defect: "the list of OMP files for the sink test names a folder that holds no file, so the shipped mask host is never read", killedBy: [OMP_SHIPPED], edits: [swap(FILES_LIB, "export const ompFiles = (root) => sourceFiles(root).filter((path) => path.startsWith(`${OMP}/`));", "export const ompFiles = (root) => sourceFiles(root).filter((path) => path.startsWith(`${OMP}/none/`));")] },
  { id: "omp-scan-reads-the-wrong-rule", mutant: "M989", defect: "the OMP scan applies the child-process rule where it must apply the worker rule, so a worker thread in an extension file goes unseen", killedBy: [OMP_WORKER_NAMED], edits: [swap(OMP_SINKS_LIB, 'rule.id === "worker"', 'rule.id === "child"')] },
  { id: "context-supplies-no-session", mutant: "M780", defect: "the composed context supplies no client session, so a config preview binds to none and any session may apply it", killedBy: [BINDS_LOCK, REFUSES_OTHER], edits: [swap(BOOTSTRAP, "{ session: { get: clientSession, enumerable: true } }", "{}")] },
  { id: "context-session-is-hidden-from-a-spread", mutant: "M781", defect: "the session of the composed context is not enumerable, so a command that spreads the context loses it and init binds its preview to none", killedBy: [BINDS_INIT], edits: [swap(BOOTSTRAP, "{ get: clientSession, enumerable: true }", "{ get: clientSession, enumerable: false }")] },
  { id: "shell-without-a-client-gets-an-invented-session", mutant: "M782", defect: "a shell with no client session id is given the invented terminal session, so its preview binds to the parent process of the shell", killedBy: [BINDS_NONE], edits: [swap(BOOTSTRAP, 'return found.client === "unknown" ? null : found;', "return found;")] },
  { id: "capabilities-drop-the-client-id", mutant: "M900", defect: "the key reader gives the registry the capabilities of the profile only, so a key that requires a client id is inert under every client", killedBy: [CLIENT_CAPABILITY], edits: [swap(BOOTSTRAP, "return ctx.client === null ? supplied : [...supplied, ctx.client.id];", "return supplied;")] },
  { id: "capabilities-name-every-client", mutant: "M901", defect: "the key reader names the codex client whichever client is detected, so a key that requires codex is active under Claude", killedBy: [CLIENT_CAPABILITY], edits: [swap(BOOTSTRAP, "[...supplied, ctx.client.id]", '[...supplied, "codex"]')] },
  { id: "requirement-meets-merge-methods", mutant: "M902", defect: "the requirement check meets the name merge-methods>1 again, so a key that requires it is active on a count that the context never reads", killedBy: [MERGE_METHODS_CUT], edits: [swap(BOOTSTRAP, "  return ctx.client?.id === name;", '  if (name === "merge-methods>1") return true;\n  return ctx.client?.id === name;')] },
  { id: "preview-binds-the-session-record", mutant: "M783", defect: "a preview stores the whole session record where the binding takes the id, so the stored binding is no string", killedBy: [BINDS_LOCK, BINDS_INIT], edits: [swap(PREVIEW, "bound: { repo, session: sessionIdOf(session), home: resolveHome(home) }", "bound: { repo, session, home: resolveHome(home) }")] },
  { id: "apply-compares-the-session-record", mutant: "M784", defect: "the apply check compares the whole session record with the stored id, so the session that made a preview is refused", killedBy: [REFUSES_OTHER], edits: [swap(PREVIEW, "const sessionId = sessionIdOf(session);", "const sessionId = session;")] },
  { id: "fake-merge-answers-the-old-flag", mutant: "M785", defect: "the fake provider answers a merge with a merged flag where the real host answers accepted and status", killedBy: [FAKE_MERGE], edits: [swap(FAKE_PROVIDER, "merge: () => ({ accepted: true, status: 200 }),", "merge: () => ({ merged: true }),")] },
  { id: "fake-request-reviews-answers-the-asked-object", mutant: "M786", defect: "the fake provider answers a review request with the object it was asked for where the real host answers the list of names", killedBy: [FAKE_NAMES], edits: [swap(FAKE_PROVIDER, "{ requested: BUCKETS.flatMap((group) => wanted[group] ?? []), unavailable: false }", "{ requested: wanted, unavailable: false }")] },
  { id: "fake-reply-answers-no-comment", mutant: "M787", defect: "the fake provider answers a reply with no comment id and no url, where the real host answers both", killedBy: [FAKE_REPLY], edits: [swap(FAKE_PROVIDER, "reply: (ref, thread) => ({ posted: true, id: `${id}-comment-on-${thread}`, url: `https://fake.example/${id}/comment/${thread}` }),", "reply: () => ({ posted: true }),")] },
  { id: "fake-rerun-answers-no-runs", mutant: "M788", defect: "the fake provider answers a rerun with no list of runs, where the real host answers the runs it started", killedBy: [FAKE_RERUN], edits: [swap(FAKE_PROVIDER, "rerunChecks: (ref, runIds) => ({ rerun: true, runs: [...runIds] }),", "rerunChecks: () => ({ rerun: true }),")] },
  { id: "fake-queue-answers-nothing", mutant: "M789", defect: "the fake provider answers a queue read with null, where the real host always answers a state, an enabled flag and an entry", killedBy: [FAKE_QUEUE], edits: [swap(FAKE_PROVIDER, 'queue: () => ({ state: "open", enabled: false, entry: null }),', "queue: () => null,")] },
  { id: "root-overlap-lets-the-home-itself-pass", mutant: "M800", defect: "the overlap verdict answers null for the Calmer home itself, so a worktrees root that is the home is accepted", killedBy: [ROOT_OVERLAPS], edits: [swap(PATHS, 'if (folder === base) return "is-home";', "if (folder === base) return null;")] },
  { id: "root-overlap-lets-a-folder-inside-the-home-pass", mutant: "M801", defect: "the overlap verdict answers null for a folder inside the Calmer home, so working copies can be put under the protected tree", killedBy: [ROOT_OVERLAPS], edits: [swap(PATHS, 'if (reaches(base, folder)) return "inside-home";', "if (reaches(base, folder)) return null;")] },
  { id: "root-overlap-lets-a-folder-that-holds-the-home-pass", mutant: "M802", defect: "the overlap verdict answers null for a folder that holds the Calmer home, so the home can be put under the working copies", killedBy: [ROOT_OVERLAPS], edits: [swap(PATHS, 'return reaches(folder, base) ? "holds-home" : null;', "return null;")] },
  { id: "root-overlap-counts-the-legacy-folder", mutant: "M803", defect: "the overlap verdict does not except the worktrees folder of the home, so the legacy root of a home that already holds working copies counts as an overlap", killedBy: [ROOT_APART], edits: [swap(PATHS, "if (folder === legacyWorktreesRoot(base)) return null;", "")] },
  { id: "root-overlap-compares-the-folder-by-name", mutant: "M804", defect: "the overlap verdict resolves the folder by its name only, so a link that leads into the home hides the overlap", killedBy: [ROOT_LINK], edits: [swap(PATHS, "const folder = realpathOf(root);", "const folder = resolve(root);")] },
  { id: "root-overlap-reads-two-dots-as-outside", mutant: "M805", defect: "a relative way that starts with two dots counts as leaving the folder, so a folder whose name starts with two dots inside the home passes", killedBy: [ROOT_TWO_DOTS], edits: [swap(PATHS, 'return way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way);', 'return !way.startsWith("..") && !isAbsolute(way);')] },
  { id: "home-tree-lists-the-legacy-folder-whatever-the-root", mutant: "M806", defect: "the home tree lists the worktrees folder of the home as worktrees even when another root is recorded, so a reader takes the legacy folder for the root in use", killedBy: [ROOT_TREE], edits: [swap(PATHS, "...(worktreesInHome ? { worktrees: legacyWorktreesRoot(home) } : {}),", "worktrees: legacyWorktreesRoot(home),")] },
  { id: "default-worktrees-root-is-a-dot-folder", mutant: "M813", defect: "the default worktrees root of a new init is a dot folder of the account, so a file manager hides the working copies again", killedBy: [ROOT_DEFAULT_VISIBLE], edits: [swap(PATHS, 'join(account, "Calmer", "worktrees")', 'join(account, ".calmer", "worktrees")')] },
  { id: "worktrees-root-ignores-the-recorded-root", mutant: "M814", defect: "the worktrees root in use is always the legacy folder of the home, so a root that the user chose is recorded and never used", killedBy: [ROOT_RECORDED_MOVES], edits: [swap(PATHS, "export const worktreesRoot = (home) => recordedWorktreesRoot(home) ?? legacyWorktreesRoot(home);", "export const worktreesRoot = (home) => legacyWorktreesRoot(home);")] },
  { id: "worktree-roots-drop-the-legacy-folder", mutant: "M815", defect: "the list of worktrees roots holds only the recorded root, so worktrees that still live in the legacy folder are not found by list, adopt and cleanup", killedBy: [ROOT_RECORDED_MOVES], edits: [swap(PATHS, "[...new Set([worktreesRoot(home), legacyWorktreesRoot(home)])]", "[worktreesRoot(home)]")] },
  { id: "worktree-roots-repeat-the-legacy-folder", mutant: "M816", defect: "the list of worktrees roots names the legacy folder twice when no root is recorded, so every worktree there is listed twice", killedBy: [ROOT_LEGACY_ONLY], edits: [swap(PATHS, "[...new Set([worktreesRoot(home), legacyWorktreesRoot(home)])]", "[worktreesRoot(home), legacyWorktreesRoot(home)]")] },
  { id: "recorded-worktrees-root-may-be-relative", mutant: "M817", defect: "a recorded worktrees root that is not an absolute path is honoured, so a relative folder moves the working copies to wherever the command happens to run", killedBy: [ROOT_NOT_HONOURED], edits: [swap(PATHS, 'return typeof value === "string" && isAbsolute(value) ? value : null;', 'return typeof value === "string" ? value : null;')] },
  { id: "worktrees-list-row-drops-the-epoch-column", mutant: "M1106", defect: "a leased row of worktrees list has no epoch column, so a reader of the table loses the lease epoch and the frozen columns are not the printed ones", killedBy: [LIST_REAL_OUTPUT], edits: [swap(LIST_SOURCE, "session: head.session_id, epoch: head.epoch, branchChanged: changed };", "session: head.session_id, branchChanged: changed };")] },
  { id: "worktrees-list-foreign-row-gains-a-column", mutant: "M1107", defect: "an unregistered foreign row of worktrees list carries a column that the frozen table does not name, so the columns are not fixed", killedBy: [LIST_REAL_OUTPUT], edits: [swap(FOREIGN_SOURCE, "registered: false, size: sizeOf(path) }", "registered: false, size: sizeOf(path), mtime: 0 }")] },
  { id: "worktrees-list-renames-a-heading", mutant: "M1108", defect: "the printed table of worktrees list names the untracked section with another heading, so the text that the skill prints verbatim differs from the fixed table", killedBy: [LIST_HEADINGS], edits: [swap(LIST_SOURCE, '"untracked worktrees:"', '"untracked:"')] },
  { id: "skill-drops-the-verbatim-sentence-for-the-list", mutant: "M1109", defect: "the skill no longer says that a reply must not sum up or reword the printed list, so the verbatim rule of the output requirement is gone from the text the model reads", killedBy: [LIST_SKILL_SENTENCE], edits: [swap(SKILL_SOURCE, "Never sum it up or reword it. ", "")] },
  { id: "real-output-skips-the-init-commands", mutant: "M1102", defect: "the real output check never runs the init commands, so a menu or a question list that breaks its frozen schema goes unseen", killedBy: [REAL_OUTPUT_INIT_MENU, REAL_OUTPUT_INIT_QUESTIONS], edits: [swap(CORE_SEAMS_CHECK, "[...(await init.initEmissions(printed)), ", "[")] },
  { id: "init-menu-schema-forbids-the-default-place", mutant: "M1102", defect: "the menu schema allows no mark that names Calmer's defaults, so the real menu of a home with no setting fails its own frozen schema", killedBy: [REAL_OUTPUT_CLEAN], edits: [swap(INIT_MENU_SCHEMA, "(Calmer's defaults|your defaults|", "(your defaults|")] },
  { id: "init-questions-schema-demands-options-of-a-typed-question", mutant: "M1103", defect: "the questions schema demands two options of a typed question as well, so the real free-text question, which has none, fails its own frozen schema", killedBy: [REAL_OUTPUT_CLEAN], edits: [swap(INIT_QUESTIONS_SCHEMA, '"maxItems": 0', '"minItems": 2')] },
  { id: "real-output-ignores-an-emission-that-cannot-be-read", mutant: "M1103", defect: "an emission that carries its own problem is judged by its schema anyway, so a missing manifest is reported as a failure of the schema on nothing and not as a missing file", killedBy: [REAL_OUTPUT_MISSING], edits: [swap(CORE_SEAMS_CHECK, "if (problems.length > 0) return", "if (problems.length < 0) return")] },
  { id: "real-output-checks-a-push-record-by-the-block-schema", mutant: "M1104", defect: "the push record written by the real writer is checked by the block record schema, so the push record schema is tied to no real output", killedBy: [REAL_OUTPUT_CLEAN, REAL_OUTPUT_PUSH], edits: [swap(SECRETS_EMISSIONS, 'schema: "push-record.schema.json", value: open }', 'schema: "block-record.schema.json", value: open }')] },
  { id: "real-output-drops-the-secrets-allow-file", mutant: "M1104", defect: "the allow file written by the real writer is left out of the check, so a secrets-allow schema that the writer no longer meets goes unseen", killedBy: [REAL_OUTPUT_ALLOW], edits: [swap(SECRETS_EMISSIONS, '    { label: "secrets-allow", schema: "secrets-allow.schema.json", value: atomic.readKind(ALLOW_KIND, allowPath(home)).value },\n', "")] },
  { id: "real-output-never-reads-the-manifest", mutant: "M1105", defect: "the pattern data manifest is left out of the check, so a manifest that the refresh tool writes against its frozen schema goes unseen", killedBy: [REAL_OUTPUT_MANIFEST], edits: [swap(CORE_SEAMS_CHECK, "(await secrets.writerEmissions()), secrets.manifestEmission(root)]", "(await secrets.writerEmissions())]")] },
  { id: "real-output-skips-the-block-record-writer", mutant: "M1105", defect: "the block record that the real writer stores is not read back, so a block record schema that the writer no longer meets goes unseen", killedBy: [REAL_OUTPUT_BLOCK], edits: [swap(SECRETS_EMISSIONS, '    { label: "block record", schema: "block-record.schema.json", value: block },\n', "")] },
  { id: "doctor-drops-the-preview-binding-line", mutant: "M1100", defect: "the core-seams doctor check never calls the binding check, so a shell with no client session id gets no line that says the preview binding is off", killedBy: [DOCTOR_BINDING_PRINTS], edits: [swap(DOCTOR_SEAMS, "return [...filesystem, ...bindingCheck(ports.session)];", "return filesystem;")] },
  { id: "doctor-preview-binding-line-is-green", mutant: "M1101", defect: "the preview binding line is reported as ok where it must warn, so a doctor run with the binding off looks healthy", killedBy: [DOCTOR_BINDING_PRINTS], edits: [swap(DOCTOR_SEAMS, 'id: "preview-binding", level: "warn"', 'id: "preview-binding", level: "ok"')] },
];
