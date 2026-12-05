const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const LAUNCHER = `${SCRIPTS}/clients/launcher.sh`;
const HOOK = `${SCRIPTS}/clients/hook.mjs`;
const PROBE = `${SCRIPTS}/clients/probe.mjs`;
const RESULT = `${SCRIPTS}/clients/result.mjs`;
const SWITCHES = `${SCRIPTS}/clients/switches.mjs`;
const PATHS = `${SCRIPTS}/core/paths.mjs`;
const FALLBACK = "plugins/calmer/skills/calmer/assets/guard/fallback.json";
const GENERATOR = "tests/tools/gen/hook-wiring.mjs";
const PUSH_SCAN = `${SCRIPTS}/clients/secrets/push.mjs`;

const LAUNCHER_TEST = "tests/launcher/launcher.test.mjs";
const HOOK_TEST = "tests/launcher/hook.test.mjs";
const SEAMS_TEST = "tests/launcher/hook-seams.test.mjs";
const ACCOUNT_TEST = "tests/launcher/hook-account.test.mjs";
const WIRING_TEST = "tests/launcher/wiring.test.mjs";
const WRAPPED_TEST = "tests/launcher/secret-push-wrapped.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const STUB_NODE = killer(LAUNCHER_TEST, "the recorded node runs and a stub node first on PATH does not (M20)");
const MISSING_RECORD = killer(LAUNCHER_TEST, "a missing or non-executable node record is a node-stage failure");
const SENTINEL_HOME = killer(LAUNCHER_TEST, "the launcher stamps into the home that the sentinel names and takes nothing from HOME or CALMER_HOME (M156)");
const PROOF = killer(HOOK_TEST, "the bare calmer probe is denied and records the proof; a decoy is not (C195, M31, M49)");
const IGNORED = killer(HOOK_TEST, "a result for the denied probe writes deny-ignored and removes the proof (C137, C195, M49)");
const OBEYED = killer(HOOK_TEST, "an obeyed probe leaves its proof and a result for another call changes nothing (C161)");
const SWITCH_FILE = killer(HOOK_TEST, "the switch file is honoured only inside its end time, at most 24 hours ahead (C241)");
const ACCOUNT_FOLDER = killer(HOOK_TEST, "the account folder comes from the account database and not from HOME (C94)");
const FALLBACK_LIST = killer(WIRING_TEST, "the fallback list holds every pair of the pattern rows and the words of the administration data (C201, M55)");
const NO_NODE_RECORD = killer(SEAMS_TEST, "the hook writes no node record on any event, client or missing record (C192, M46)");
const HOSTILE_ENV = killer(SEAMS_TEST, "a hook honours no CALMER_GUARD, CALMER_SECRETS or CALMER_HOME of its environment and takes its home from the sentinel (M141, M156)");
const SWITCH_ON_DISK = killer(SEAMS_TEST, "a switch file on disk pauses the fence through runHook, and an expired one does not (C241, M141)");
const SECRETS_ENV = killer(SEAMS_TEST, "a result is masked although the environment says CALMER_SECRETS=off or CALMER_GUARD=off (C238, M141)");
const THROWING_LOOKUP = killer(ACCOUNT_TEST, "a hook process whose account lookup throws exits with an error, prints no answer and never reads HOME (C86, M156)");
const DRIFT_CAP_TEST = "tests/launcher/drift-cap.test.mjs";
const DRIFT_SESSION_TEST = "tests/launcher/drift-session.test.mjs";
const PAYLOAD_TEST = "tests/launcher/hook-payload.test.mjs";
const CLIENTS_DIR = `${SCRIPTS}/clients`;
const DRIFT_CAP = `${CLIENTS_DIR}/drift-cap.mjs`;
const DRIFT_SESSION = `${CLIENTS_DIR}/drift-session.mjs`;
const HOOK_PAYLOAD = `${CLIENTS_DIR}/hook-payload.mjs`;

const CAPS_A_BROKEN_LOCK = killer(DRIFT_CAP_TEST, "a broken lock row of the client caps a scoped merge to ask, and a dismissed or reported group still caps");
const ASKS_UNTIL_FIRST_CHECK = killer(DRIFT_SESSION_TEST, "a scoped merge asks until the first session check has passed and is allowed after it");
const ONE_CHECK_A_DAY = killer(DRIFT_SESSION_TEST, "a second session within a day runs no check, and one a day later runs it again");
const NOTICE_ONCE = killer(DRIFT_SESSION_TEST, "a changed tool gets one short notice with the three choices and the two commands, then none");
const CHECK_THAT_BREAKS = killer(DRIFT_SESSION_TEST, "a check that breaks still returns the session context with one plain line");
const CANARY_NO_CWD = killer(PAYLOAD_TEST, "payload without cwd is denied with the canary reason and breaks the hook-payload row");
const CANARY_NO_COMMAND = killer(PAYLOAD_TEST, "shell payload without tool_input.command is denied with the canary reason and breaks the row");
const CANARY_NO_SESSION = killer(PAYLOAD_TEST, "payload without session_id is not denied by the canary");
const CANARY_GUARD_OFF = killer(PAYLOAD_TEST, "with the guard switch on");

const NODE_RUN = '  "$node" "$here/hook-process.mjs" --client "$client" --event "$event" <&3 2>/dev/null &';
const NODE_RECORD_CHECKS = 'case $node in /*) ;; *) broken ;; esac\n[ -f "$node" ] && [ -x "$node" ] || broken';
const NODE_RECORD_CASE = "case $node in /*) ;; *) broken ;; esac";
const SENTINEL_READ = 'IFS= read -r home <"$sentinel" 2>/dev/null';
const SENTINEL_PATH = 'sentinel="$account/.calmer.configured"';

const SWITCH_DEFAULT = "    switches: ports.switches ?? hookSwitches({ home, now: now() }),";
const HOME_LOOKUP = "  const home = ports.home !== undefined ? ports.home : calmerHome(account);";
const RECORD_PROOF_CALL = "  await recordProof({ home: ports.home, client, version: adapter.version(env, ports), call: payload.tool_use_id });\n";
const WRITE_PROOF = '  await atomic.writeKind(PROOF_KIND, fileOf(home, PROOF_KIND, client), { v: ON_DISK_VERSION, version: version ?? "unknown", call: String(call ?? "") });\n';
const BARE_TEST = "trimmed === `calmer ${word}` ||";
const NOTE_IGNORED_GUARD = '  if (proof === null || callId === undefined || callId === null || proof.call !== String(callId)) return false;';
const NOTE_IGNORED_CALL = "  if (ports.home !== null) await noteIgnoredProbe({ home: ports.home, client, callId: payload.tool_use_id });\n";
const PARSE_CATCH = "    parsed = JSON.parse(text);\n  } catch {\n    return OFF;";
const READ_SWITCHES = "  return readSwitches({ home, now, read: () => text });";
const RESOLVED_PORTS = "  const resolved = withPorts(ports, env, payload);";
const ACCOUNT_LOOKUP = "  return userInfo().homedir;";
const ADMIN_WORD = '    "abortRepositoryMigration",\n';
const ALWAYS_DENY_ROWS = '    if (row.class !== "admin" && row.class !== "always-deny") continue;';
const GIT_PAIRS = "[...pairsIn(git), ";
const ORDER_TEST = "tests/launcher/secret-order.test.mjs";
const TERMINAL_SECRET = killer(ORDER_TEST, "a push whose diff holds a token is denied for the secret, not sent to the terminal");
const TERMINAL_RECORD = killer(ORDER_TEST, "the denied secret leaves its block record before the answer");
const PLAIN_ANSWER = killer(ORDER_TEST, "a clean push still gets the terminal instruction of the lock, in the plain answer");
const NEVER_KEEPS_REASON = killer(ORDER_TEST, "a lock that never allows the push keeps its own reason, whatever the diff holds");
const ASKED_QUESTION = killer(ORDER_TEST, "a clean push still gets the question of the lock");
const WAS_ASKED = 'const wasAsked = (verdict) => verdict.decision === "ask" || verdict.asked === true;';
const ANSWER_OF = "const answerOf = (verdict) => ({ d: verdict.decision, r: verdict.reason });";
const SECRET_OR_LOCK = 'return found?.d === "deny" ? found : locked.answer;';

const switchObject = (guard, secrets) => `{ guard: { active: ${guard}, until: null }, secrets: { active: ${secrets}, until: null } }`;
const frozenSwitches = (guard, secrets) => `Object.freeze({ guard: Object.freeze({ active: ${guard}, until: null }), secrets: Object.freeze({ active: ${secrets}, until: null }) })`;
const envSwitch = (name, guard, secrets) => `    switches: ports.switches ?? (env.${name} === "off" ? ${switchObject(guard, secrets)} : hookSwitches({ home, now: now() })),`;

const GUARD_OFF_TEST = "tests/launcher/guard-off-secrets.test.mjs";
const SENDS_DENIED = killer(GUARD_OFF_TEST, "with the guard paused and secrets on, a send of a seeded secret is denied on every client");
const UNREADABLE_DENIED = killer(GUARD_OFF_TEST, "with the guard paused and secrets on, a command that cannot be read is denied as a send that cannot be checked");
const SCRIPT_SCANNED = killer(GUARD_OFF_TEST, "with the guard paused and secrets on, a script that can be read is scanned and a clean one runs");
const LOCKS_STAY_OFF = killer(GUARD_OFF_TEST, "with the guard paused, a call that a lock holds and a clean call are allowed and no lock asks");
const SECRETS_OFF_ALLOWS = killer(GUARD_OFF_TEST, "with the guard paused and secrets off, every call is allowed as before");
const SENDS_SCAN_CALL = "  const sent = paused ? await judgeSends({ client, call, ports, env }) : null;\n";
const SENT_ANSWER = "  if (sent !== null) return sent.answer;\n";
const SENDS_SWITCH_GUARD = "async function judgeSends({ client, call, ports, env }) {\n  if (ports.switches.secrets.active === true) return null;\n";
const SENDS_DECIDER = "judgeCalls(decideSecretsOnly,";
const SENDS_PATTERNS = "ports: { ...ports, patterns }, env, state: PAUSED_STATE";
const PAUSED_STATE_READ = "  const read = paused ? null : resolveState({ home: ports.home, cwd: call.cwd, ports });\n";

const FOLDER_TEST = "tests/launcher/secret-push-folder.test.mjs";
const PUSH_FOLDERS = `${CLIENTS_DIR}/secrets/push-folders.mjs`;
const KEEPS_FOLDER_RULES = killer(FOLDER_TEST, "a push after a cd that may fail is scanned in the folder it started in");
const MIXED_LIST = killer(FOLDER_TEST, "a cd in a pipeline or a background job does not move the shell");
const UNKNOWN_FOLDER = killer(FOLDER_TEST, "a push after a command that may change the folder is denied closed");
const UNREADABLE_FOLDER = killer(FOLDER_TEST, "a push whose folder cannot be read is denied closed");
const SCANS_IN_CD_FOLDER = killer(FOLDER_TEST, "a push after cd into another repository is scanned in that repository");
const NOT_BUILT_IN_VERB = killer(FOLDER_TEST, "a push through a git verb that is not a built-in command is denied closed");

export const rows = [
  { id: "m20-launcher-runs-node-from-path", mutant: "M20", defect: "the launcher starts the hook with the node that PATH finds and not the node of the record", killedBy: [STUB_NODE], edits: [swap(LAUNCHER, NODE_RUN, NODE_RUN.replace('"$node"', "node"))] },
  { id: "m20-launcher-falls-back-to-path-node", mutant: "M20", defect: "the launcher falls back to the node that PATH finds when the record is missing or does not name an executable file", killedBy: [MISSING_RECORD], edits: [swap(LAUNCHER, NODE_RECORD_CHECKS, 'case $node in /*) ;; *) node=node ;; esac\n[ -f "$node" ] && [ -x "$node" ] || node=node')] },
  { id: "m31-record-proof-writes-nothing", mutant: "M31", defect: "recordProof writes no deny proof file, so a denied probe leaves no proof", killedBy: [PROOF, OBEYED], edits: [swap(PROBE, WRITE_PROOF, "")] },
  { id: "m31-the-hook-does-not-record-the-proof", mutant: "M31", defect: "the hook denies the bare probe and never calls recordProof", killedBy: [PROOF, OBEYED], edits: [swap(HOOK, RECORD_PROOF_CALL, "")] },
  { id: "m46-launcher-writes-a-missing-record", mutant: "M46", defect: "the launcher writes the node record itself when it is missing, so an agent that removes it gets the node that PATH finds recorded", killedBy: [MISSING_RECORD], edits: [swap(LAUNCHER, NODE_RECORD_CASE, "case $node in /*) ;; *) node=$(command -v node) || broken; printf '%s\\n' \"$node\" >\"$home/state/node-path\" ;; esac")] },
  { id: "m46-hook-writes-a-missing-record", mutant: "M46", defect: "the hook writes the node record on each event", killedBy: [NO_NODE_RECORD], edits: [swap(HOOK, RESOLVED_PORTS, `${RESOLVED_PORTS}\n  if (typeof resolved.home === "string") (await import("node:fs")).writeFileSync(\`\${resolved.home}/state/node-path\`, \`\${process.execPath}\\n\`);`)] },
  { id: "m49-bare-call-accepts-a-prefix", mutant: "M49", defect: "a probe with a variable, a wrapper or any other word before it counts as the bare probe, so its proof is written", killedBy: [PROOF], edits: [swap(PROBE, BARE_TEST, "trimmed.endsWith(`calmer ${word}`) ||")] },
  { id: "m49-bare-call-accepts-a-redirect-or-a-chain", mutant: "M49", defect: "a probe with a redirect or a chained command after it counts as the bare probe, so its proof is written", killedBy: [PROOF], edits: [swap(PROBE, BARE_TEST, "trimmed.startsWith(`calmer ${word}`) ||")] },
  { id: "m49-result-hook-skips-the-ignored-stamp", mutant: "M49", defect: "the result hook never notes that the denied probe ran, so deny-ignored is not written", killedBy: [IGNORED], edits: [swap(RESULT, NOTE_IGNORED_CALL, "")] },
  { id: "m49-result-of-another-call-stamps-ignored", mutant: "M49", defect: "a result for any other call is taken as the denied probe having run, so deny-ignored is written and the proof removed", killedBy: [OBEYED], edits: [swap(PROBE, NOTE_IGNORED_GUARD, "  if (proof === null) return false;")] },
  { id: "m55-fallback-drops-an-administration-word", mutant: "M55", defect: "the committed fallback list lacks a word of the administration data", killedBy: [FALLBACK_LIST], edits: [swap(FALLBACK, ADMIN_WORD, "")] },
  { id: "m55-collector-skips-the-always-deny-rows", mutant: "M55", defect: "the collector of the fallback words takes the administration rows and leaves out the always-deny rows", killedBy: [FALLBACK_LIST], edits: [swap(GENERATOR, ALWAYS_DENY_ROWS, '    if (row.class !== "admin") continue;')] },
  { id: "m55-collector-skips-the-outside-code-pairs", mutant: "M55", defect: "the collector of the fallback pairs leaves out the pairs of the git pattern data", killedBy: [FALLBACK_LIST], edits: [swap(GENERATOR, GIT_PAIRS, "[")] },
  { id: "m141-hook-honours-calmer-guard-off", mutant: "M141", defect: "a hook switches the locks off when CALMER_GUARD=off is in its environment", killedBy: [HOSTILE_ENV], edits: [swap(HOOK, SWITCH_DEFAULT, envSwitch("CALMER_GUARD", true, false))] },
  { id: "m141-hook-honours-calmer-secrets-off", mutant: "M141", defect: "a hook switches the secret hooks off when CALMER_SECRETS=off is in its environment", killedBy: [SECRETS_ENV], edits: [swap(HOOK, SWITCH_DEFAULT, envSwitch("CALMER_SECRETS", false, true))] },
  { id: "m141-hook-takes-its-home-from-calmer-home", mutant: "M141", defect: "a hook takes its home from CALMER_HOME in its environment and not from the sentinel", killedBy: [HOSTILE_ENV], edits: [swap(HOOK, HOME_LOOKUP, "  const home = ports.home !== undefined ? ports.home : (env.CALMER_HOME ?? calmerHome(account));")] },
  { id: "m141-hook-ignores-the-switch-file", mutant: "M141", defect: "a hook never reads state/switch.json, so an active switch changes nothing", killedBy: [SWITCH_ON_DISK], edits: [swap(HOOK, SWITCH_DEFAULT, `    switches: ports.switches ?? ${switchObject(false, false)},`)] },
  { id: "m141-switch-reader-honours-a-file-that-does-not-parse", mutant: "M141", defect: "a switch file that does not parse switches both the locks and the secret hooks off", killedBy: [SWITCH_FILE], edits: [swap(SWITCHES, PARSE_CATCH, `    parsed = JSON.parse(text);\n  } catch {\n    return ${frozenSwitches(true, true)};`)] },
  { id: "m141-switch-reader-honours-an-expired-or-far-switch", mutant: "M141", defect: "the switch reader honours every switch key of the file whatever its end time", killedBy: [SWITCH_FILE], edits: [swap(SWITCHES, READ_SWITCHES, `  return ${frozenSwitches("parsed.guard !== undefined", "parsed.secrets !== undefined")};`)] },
  { id: "m141-switch-reader-ignores-an-active-switch", mutant: "M141", defect: "the switch reader reports every switch as off, so an active switch changes nothing", killedBy: [SWITCH_FILE], edits: [swap(SWITCHES, READ_SWITCHES, "  return OFF;")] },
  { id: "m156-launcher-takes-the-home-from-calmer-home", mutant: "M156", defect: "the launcher takes the home from CALMER_HOME when it is set and not from the sentinel", killedBy: [SENTINEL_HOME], edits: [swap(LAUNCHER, SENTINEL_READ, `${SENTINEL_READ}; [ -n "$CALMER_HOME" ] && home=$CALMER_HOME`)] },
  { id: "m156-launcher-finds-the-sentinel-through-home", mutant: "M156", defect: "the launcher looks for the sentinel in the folder that HOME names and not in the account folder", killedBy: [SENTINEL_HOME], edits: [swap(LAUNCHER, SENTINEL_PATH, 'sentinel="${HOME:-$account}/.calmer.configured"')] },
  { id: "m156-account-folder-comes-from-home", mutant: "M156", defect: "the account folder of a hook comes from HOME and not from the account database", killedBy: [ACCOUNT_FOLDER, THROWING_LOOKUP], edits: [swap(PATHS, ACCOUNT_LOOKUP, "  return process.env.HOME ?? userInfo().homedir;")] },
  { id: "m156-account-folder-falls-back-to-home-when-the-lookup-throws", mutant: "M156", defect: "the account folder falls back to HOME when the account database lookup throws", killedBy: [THROWING_LOOKUP], edits: [swap(PATHS, ACCOUNT_LOOKUP, "  try {\n    return userInfo().homedir;\n  } catch {\n    return process.env.HOME;\n  }")] },
  { id: "m261-hook-applies-no-cap", mutant: "M261", defect: "the PreToolUse hook judges the locks with the state as the settings read it and never caps a scoped lock by the saved drift results", killedBy: [CAPS_A_BROKEN_LOCK, ASKS_UNTIL_FIRST_CHECK], edits: [swap(HOOK, "await cappedState({ state: read, client, ports, env })", "read")] },
  { id: "m261-cap-takes-no-lock-row", mutant: "M261", defect: "the cap lowers nothing: a scoped lock stays scoped whatever the saved results say", killedBy: [CAPS_A_BROKEN_LOCK, ASKS_UNTIL_FIRST_CHECK], edits: [swap(DRIFT_CAP, "capAuthority({ authority, loaded, rows, client })", "authority")] },
  { id: "m261-cap-does-not-name-the-client", mutant: "M261", defect: "the cap does not pass the client of the call to capAuthority, so no broken lock row matches the client and nothing is capped", killedBy: [CAPS_A_BROKEN_LOCK], edits: [swap(DRIFT_CAP, "capAuthority({ authority, loaded, rows, client })", "capAuthority({ authority, loaded, rows })")] },
  { id: "m262-session-check-runs-every-session", mutant: "M262", defect: "the session check runs on every session start and not once in 24 hours", killedBy: [ONE_CHECK_A_DAY], edits: [swap(DRIFT_SESSION, "if (!sessionCheckDue(loaded, now))", "if (false)")] },
  { id: "m262-notice-is-never-marked", mutant: "M262", defect: "a notice that was shown is not marked as shown, so it comes back in every session", killedBy: [NOTICE_ONCE], edits: [swap(DRIFT_SESSION, "if (pending !== null) markNoticed(current, pending.group.id, now);", "")] },
  { id: "m262-failed-check-says-nothing", mutant: "M262", defect: "a session check that throws adds no line, so the user is never told to run calmer doctor", killedBy: [CHECK_THAT_BREAKS], edits: [swap(DRIFT_SESSION, "return [CHECK_FAILED];", "return [];")] },
  { id: "m263-hook-skips-the-canary", mutant: "M263", defect: "the PreToolUse hook never calls the hook-payload canary, so a payload without cwd or command is judged as if it were whole", killedBy: [CANARY_NO_CWD, CANARY_NO_COMMAND], edits: [swap(HOOK, "  const malformed = await payloadVerdict({ client, call, payload, ports });\n  if (malformed !== null) return malformed;\n", "")] },
  { id: "m263-canary-lets-a-missing-cwd-pass", mutant: "M263", defect: "the canary does not check cwd, so a payload without the folder of the call is judged by the locks", killedBy: [CANARY_NO_CWD], edits: [swap(HOOK_PAYLOAD, '["cwd", "tool_input.command"]', '["tool_input.command"]')] },
  { id: "m263-canary-lets-a-missing-command-pass", mutant: "M263", defect: "the canary does not check tool_input.command, so a shell payload without its command is judged by the locks", killedBy: [CANARY_NO_COMMAND], edits: [swap(HOOK_PAYLOAD, '["cwd", "tool_input.command"]', '["cwd"]')] },
  { id: "m263-canary-denies-a-whole-payload", mutant: "M263", defect: "the canary reads every key of the contract row, so a payload without a session id, which the lease check answers, is denied by the canary", killedBy: [CANARY_NO_SESSION], edits: [swap(HOOK_PAYLOAD, "narrowed(rows, client)", "rows")] },
  { id: "m263-canary-writes-no-broken-row", mutant: "M263", defect: "the canary denies but leaves no broken hook-payload row, so the scoped locks of the client are not capped", killedBy: [CANARY_NO_CWD, CANARY_NO_COMMAND], edits: [swap(HOOK_PAYLOAD, "await recordBroken({ finding, ports }).catch(() => undefined);", "")] },
  { id: "m263-canary-ignores-the-guard-switch", mutant: "M263", defect: "the canary denies and records while the guard switch is on", killedBy: [CANARY_GUARD_OFF], edits: [swap(HOOK_PAYLOAD, "if (ports.switches.guard.active === true) return null;", "")] },
  { id: "m272-cap-ignores-the-provider-lock-rows", mutant: "M272", defect: "the cap reads only the lock rows of the plugin, so a broken lock row that the GitHub provider contributes lowers nothing", killedBy: [killer(DRIFT_CAP_TEST, "a broken row of a GitHub lock row, which comes from the provider, caps every client")], edits: [swap(DRIFT_CAP, "return [...own, ...contracts];", "return own;")] },
  { id: "m273-session-spawns-after-the-budget-is-spent", mutant: "M273", defect: "the bounded exec still spawns a tool when no time is left", killedBy: [killer(DRIFT_SESSION_TEST, "a session with no time left runs nothing, saves nothing and still returns the session context"), killer(DRIFT_SESSION_TEST, "the bounded exec hands every spawn the time that is left and refuses once it is spent")], edits: [swap(DRIFT_SESSION, "if (left <= 0) {", "if (false) {")] },
  { id: "m273-session-saves-a-check-that-was-cut", mutant: "M273", defect: "a session check that ran out of time still saves the partial results", killedBy: [killer(DRIFT_SESSION_TEST, "a session with no time left runs nothing, saves nothing and still returns the session context")], edits: [swap(DRIFT_SESSION, "if (done === CUT || bounded.wasCut())", "if (done === CUT)")] },
  { id: "m273-session-budget-is-the-fixed-fallback", mutant: "M273", defect: "the session check always takes the fixed fallback budget and not the time that is left of the hook deadline", killedBy: [killer(DRIFT_SESSION_TEST, "inside a hook the drift probes get the time that is left before the hook deadline minus a margin, not the fixed fallback")], edits: [swap(DRIFT_SESSION, "scopeBudgetMs(ports) ?? FALLBACK_BUDGET_MS", "FALLBACK_BUDGET_MS")] },
  { id: "m273-bounded-exec-ignores-the-time-left", mutant: "M273", defect: "the bounded exec hands a spawn its own timeout and not the time that is left", killedBy: [killer(DRIFT_SESSION_TEST, "the bounded exec hands every spawn the time that is left and refuses once it is spent")], edits: [swap(DRIFT_SESSION, "timeout: Math.min(options.timeout ?? left, left)", "timeout: options.timeout ?? left")] },
  { id: "m274-session-check-works-on-a-damaged-file", mutant: "M274", defect: "the session check goes on with a corrupt or newer state file and saves over it", killedBy: [killer(DRIFT_SESSION_TEST, "a corrupt or a newer state file is left alone and no check runs")], edits: [swap(DRIFT_SESSION, 'const usable = (loaded) => loaded.status === "ok" || loaded.status === "missing";', "const usable = () => true;")] },
  { id: "m275-update-notice-offers-a-report", mutant: "M275", defect: "a notice that only asks for an update offers to write a report", killedBy: [killer(DRIFT_SESSION_TEST, "a client below its floor gets the update sentence once, with no offer to write a report")], edits: [swap(DRIFT_SESSION, "...(pending.offersReport ? [answerLine(pending.group.id)] : [])", "answerLine(pending.group.id)")] },
  { id: "m276-branches-only-gets-drift-probes", mutant: "M276", defect: "a project on branches-only gets the provider probes of the session check", killedBy: [killer("tests/launcher/hook-providers.test.mjs", "a project on branches-only gets the lock rows of its provider and none of its probes, and one on GitHub gets both")], edits: [swap(`${CLIENTS_DIR}/hook-providers.mjs`, "probes: state.profile === BRANCHES_ONLY ? [] : provider.probes()", "probes: provider.probes()")] },
  { id: "m271-hook-checks-secrets-only-when-the-lock-asks", mutant: "M271", defect: "the hook runs the secret check only when the lock asks, so a push that the client cannot ask about goes to the terminal of the owner with a secret in it and no secret reason", killedBy: [TERMINAL_SECRET, TERMINAL_RECORD], edits: [swap(HOOK, WAS_ASKED, 'const wasAsked = (verdict) => verdict.decision === "ask";')] },
  { id: "m271-hook-checks-secrets-after-every-lock-answer", mutant: "M271", defect: "the hook runs the secret check after every answer of a lock, so a lock that is set to Never loses its own reason to the secret reason", killedBy: [NEVER_KEEPS_REASON], edits: [swap(HOOK, WAS_ASKED, 'const wasAsked = (verdict) => verdict.decision !== "allow";')] },
  { id: "m271-hook-answers-the-lock-after-a-secret-is-found", mutant: "M271", defect: "the hook runs the secret check of a push that the client cannot ask about, finds the secret and still answers with the lock", killedBy: [TERMINAL_SECRET, TERMINAL_RECORD], edits: [swap(HOOK, SECRET_OR_LOCK, "return locked.answer;")] },
  { id: "m271-hook-prints-the-asked-marker", mutant: "M271", defect: "the answer of the hook carries the asked marker of the verdict, so the printed answer of a lock gains a key", killedBy: [PLAIN_ANSWER, ASKED_QUESTION], edits: [swap(HOOK, ANSWER_OF, "const answerOf = (verdict) => ({ d: verdict.decision, r: verdict.reason, asked: verdict.asked });")] },
  { id: "m279-push-scan-reads-only-the-first-unit", mutant: "M279", defect: "the push scan reads only the first unit of the call, so a push behind a wrapper such as env or timeout is not scanned for secrets", killedBy: [killer(WRAPPED_TEST, "a seeded commit is denied for env git push origin HEAD when the lock asks")], edits: [swap(PUSH_SCAN, "  for (const unit of units) {", "  for (const unit of units.slice(0, 1)) {")] },
  { id: "m280-unreadable-wrapper-is-allowed", mutant: "M280", defect: "a call that names a push behind more wrappers than can be read is let through, so a hidden push is not scanned for secrets", killedBy: [killer(WRAPPED_TEST, "a push hidden under more wrappers than can be read is denied closed")], edits: [swap(PUSH_SCAN, "  return hidden ? { d: \"deny\", r: kit.texts.hiddenPush } : null;", "  return null;")] },
  { id: "m307-paused-hook-skips-the-send-scan", mutant: "M307", defect: "the PreToolUse hook never runs the send-only decision while the guard is paused, so a send of a secret, a command that hides behind a variable and a script run all pass", killedBy: [SENDS_DENIED, UNREADABLE_DENIED, SCRIPT_SCANNED], edits: [swap(HOOK, SENDS_SCAN_CALL, "  const sent = null;\n")] },
  { id: "m307-paused-hook-drops-the-send-answer", mutant: "M307", defect: "the hook runs the send-only decision while the guard is paused and then answers as if it had found nothing", killedBy: [SENDS_DENIED, UNREADABLE_DENIED, SCRIPT_SCANNED], edits: [swap(HOOK, SENT_ANSWER, "")] },
  { id: "m307-paused-send-scan-ignores-the-secrets-switch", mutant: "M307", defect: "the send-only decision runs while the secrets switch is off too, so pausing the secret hooks does not pause the send scan", killedBy: [SECRETS_OFF_ALLOWS], edits: [swap(HOOK, SENDS_SWITCH_GUARD, "async function judgeSends({ client, call, ports, env }) {\n")] },
  { id: "m307-paused-hook-judges-the-locks", mutant: "M307", defect: "the hook reads the state and judges the locks while the guard is paused, so a call that a lock holds asks again", killedBy: [LOCKS_STAY_OFF], edits: [swap(HOOK, PAUSED_STATE_READ, "  const read = resolveState({ home: ports.home, cwd: call.cwd, ports });\n")] },
  { id: "m307-paused-send-scan-runs-the-full-decision", mutant: "M307", defect: "the paused branch judges the call with the full decision and not the send-only one, so a command that cannot be read is asked about and not denied", killedBy: [UNREADABLE_DENIED], edits: [swap(HOOK, SENDS_DECIDER, "judgeCalls(decide,")] },
  { id: "m307-paused-send-scan-gets-no-patterns", mutant: "M307", defect: "the send-only decision gets no secret patterns from the providers, so no send of a token is found", killedBy: [SENDS_DENIED, SCRIPT_SCANNED], edits: [swap(HOOK, SENDS_PATTERNS, "ports, env, state: PAUSED_STATE")] },
  { id: "m680-push-scan-ignores-a-folder-change", mutant: "M680", defect: "the push scan reads every push in the folder the call started in, so a push after cd, pushd or builtin cd goes to the wrong repository and a push into a seeded repository is not scanned", killedBy: [SCANS_IN_CD_FOLDER, killer(FOLDER_TEST, "a push after pushd is scanned in that repository")], edits: [swap(PUSH_SCAN, "plan.get(segment) ?? null", "new Set([where.cwd])")] },
  { id: "m680-push-scan-lets-an-unreadable-folder-pass", mutant: "M680", defect: "a push whose folder cannot be worked out, such as a variable, a command substitution or a cd with no word, is neither scanned nor denied", killedBy: [UNREADABLE_FOLDER], edits: [swap(PUSH_SCAN, "  return speculative ? [] : [{ ...push, own: true }];", "  return [];")] },
  { id: "m680-push-scan-reads-a-speculative-git-as-a-push", mutant: "M680", defect: "a word that only looks like a git verb, such as the folder of a cd, is read as a git verb that is not a built-in, so a cd into a clean repository is denied", killedBy: [killer(FOLDER_TEST, "a push after cd into a clean repository finds nothing")], edits: [swap(PUSH_SCAN, "const speculative = command.speculative === true;", "const speculative = false;")] },
  { id: "m680-push-scan-drops-the-git-dash-c-folders", mutant: "M680", defect: "the push scan drops the -C folders of git, so a push into another repository with git -C is scanned in the folder of the call", killedBy: [killer(FOLDER_TEST, "git -C and cd together name the repository of the push"), killer(FOLDER_TEST, "git -C with a home folder path is scanned in that repository")], edits: [swap(PUSH_SCAN, '    if (text === "-C" && value !== undefined) found.dirs.push(value);\n', "")] },
  { id: "m681-push-scan-follows-env-chdir-and-sudo-dir", mutant: "M681", defect: "the push scan takes the folder of the call for a push that env -C, env --chdir or sudo -D runs in another folder", killedBy: [killer(FOLDER_TEST, "a push under env -C, env --chdir or sudo -D is denied closed")], edits: [swap(PUSH_FOLDERS, "const folders = eff.dirs.length > 0 ? null : input;", "const folders = input;")] },
  { id: "m681-push-scan-starts-a-child-in-the-call-folder", mutant: "M681", defect: "a push in a shell, a substitution or a script that the call starts is scanned in the folder the call started in and not in the folders the call visited", killedBy: [killer(FOLDER_TEST, "a push in a shell started after cd is scanned in the folder of that cd"), killer(FOLDER_TEST, "a push in a child shell is scanned in every folder the call visited"), killer(FOLDER_TEST, "a push in a child shell after a folder change that cannot be read is denied closed")], edits: [swap(PUSH_FOLDERS, "const entry = unit.parent === null ? new Set([where.cwd]) : reaches.get(unit.parent) ?? null;", "const entry = new Set([where.cwd]);")] },
  { id: "m681-push-scan-follows-find-execdir", mutant: "M681", defect: "a push that find -execdir or -okdir runs in the folder of each match is scanned in the folder of the call", killedBy: [killer(FOLDER_TEST, "a push that find runs in the folder of each match is denied closed")], edits: [swap(PUSH_FOLDERS, "startsInMatchFolders(eff) ? null : folders", "folders")] },
  { id: "m682-push-scan-keeps-a-subshell-folder", mutant: "M682", defect: "a cd inside a subshell moves the folder of the commands after the subshell", killedBy: [killer(FOLDER_TEST, "a push after a subshell that changed folder is scanned in the folder the call started in")], edits: [swap(PUSH_FOLDERS, '  if (after === ")" && stack.length > 0) {', "  if (false) {")] },
  { id: "m682-push-scan-runs-an-and-list-after-a-failed-cd", mutant: "M682", defect: "a push after cd and && is also scanned in the folder the call started in, so a clean push from a seeded folder is denied", killedBy: [killer(FOLDER_TEST, "a push that only runs when the cd worked is not scanned in the folder it started in")], edits: [swap(PUSH_FOLDERS, '  if (before === "&&") return list.ok;', '  if (before === "&&") return merge(list.ok, list.fail);')] },
  { id: "m682-push-scan-runs-an-or-list-after-a-good-cd", mutant: "M682", defect: "a push after cd and || is read in the folder the cd made, so a push that runs when the cd failed is not scanned in the folder the call started in", killedBy: [KEEPS_FOLDER_RULES], edits: [swap(PUSH_FOLDERS, '  if (before === "||") return list.fail;', '  if (before === "||") return list.ok;')] },
  { id: "m682-push-scan-moves-the-shell-in-a-pipeline", mutant: "M682", defect: "a cd in a pipeline moves the folder of the commands after it", killedBy: [MIXED_LIST], edits: [swap(PUSH_FOLDERS, "  const flat = PIPES.has(before) || PIPES.has(after) ? { ok: input, fail: input } : effect;", "  const flat = effect;")] },
  { id: "m682-push-scan-moves-the-shell-in-the-background", mutant: "M682", defect: "a cd in a background job moves the folder of the commands after it", killedBy: [MIXED_LIST], edits: [swap(PUSH_FOLDERS, '    if (segment.after === "&") list = chain;\n', "")] },
  { id: "m682-push-scan-ignores-a-negation", mutant: "M682", defect: "a negated cd is read as if the branch after || ran in the folder the call started in", killedBy: [killer(FOLDER_TEST, "a negated cd runs the branch that follows in the folder it made")], edits: [swap(PUSH_FOLDERS, '  return segment.prefix.includes("!") ? { ok: entry, fail: moved } : { ok: moved, fail: entry };', "  return { ok: moved, fail: entry };")] },
  { id: "m682-push-scan-trusts-the-folder-after-eval", mutant: "M682", defect: "a push after eval, source or a dot command is scanned in the folder the call started in although the command may have changed it", killedBy: [UNKNOWN_FOLDER], edits: [swap(PUSH_FOLDERS, "  return eff.programs.some((word) => RUNS_IN_SHELL.has(word.value));", "  return false;")] },
  { id: "m682-push-scan-trusts-the-folder-after-a-variable-command", mutant: "M682", defect: "a push after a command whose name is a variable is scanned in the folder the call started in although the command may be a cd", killedBy: [UNKNOWN_FOLDER], edits: [swap(PUSH_FOLDERS, "  if (eff.name === null) return !LITERAL_COMMANDS.has(eff.program.value);", "  if (eff.name === null) return false;")] },
  { id: "m682-push-scan-reads-a-quoted-variable-as-a-folder", mutant: "M682", defect: "a cd to a quoted variable is read as a folder named like the variable", killedBy: [UNREADABLE_FOLDER], edits: [swap(PUSH_FOLDERS, "  if (word.unreadable || word.quotedVariable) return null;", "  if (false) return null;")] },
  { id: "m682-push-scan-reads-cd-dash-as-a-folder", mutant: "M682", defect: "cd - is read as a folder named - and not as the previous folder that the scan cannot know", killedBy: [UNREADABLE_FOLDER], edits: [swap(PUSH_FOLDERS, '  if (text === "" || text === "-") return null;', '  if (text === "") return null;')] },
  { id: "m682-push-scan-reads-another-users-home-as-ours", mutant: "M682", defect: "cd ~name is read as a folder below the home folder of the account", killedBy: [UNREADABLE_FOLDER], edits: [swap(PUSH_FOLDERS, '  if (text !== "~" && !text.startsWith("~/")) return null;', "  if (false) return null;")] },
  { id: "m682-push-scan-ignores-cdpath", mutant: "M682", defect: "a relative cd is read as a folder below the current one although CDPATH may send it elsewhere", killedBy: [killer(FOLDER_TEST, "a relative cd is denied closed when CDPATH may change where it goes, and a cd from here is not")], edits: [swap(PUSH_FOLDERS, "searchesPath && where.cdpath && !FROM_HERE.test(text) ? null : resolve(folder, text)", "resolve(folder, text)")] },
  { id: "m682-push-scan-ignores-the-home-of-the-call", mutant: "M682", defect: "the home folder of a cd is always the account folder and never the HOME of the call", killedBy: [killer(FOLDER_TEST, "a home folder comes from HOME of the call, then from the account, and a quoted tilde is a plain name")], edits: [swap(PUSH_FOLDERS, 'const home = typeof env?.HOME === "string" && isAbsolute(env.HOME) ? env.HOME : account;', "const home = account;")] },
  { id: "m682-push-scan-follows-an-unbounded-folder-set", mutant: "M682", defect: "the scan follows as many folders as a call can reach and not at most sixteen, so a call that doubles the set with every cd is scanned without limit", killedBy: [killer(FOLDER_TEST, "a push after more folder changes than can be followed is denied closed")], edits: [swap(PUSH_FOLDERS, "const MAX_FOLDERS = 16;", "const MAX_FOLDERS = 100000;")] },
  { id: "m683-push-scan-lets-a-git-verb-that-is-not-built-in-pass", mutant: "M683", defect: "a git verb that is not a built-in command, such as an alias that the command line defines for push, is not scanned and not denied", killedBy: [NOT_BUILT_IN_VERB], edits: [swap(PUSH_SCAN, '  return known || !strict || !NAMES_A_PUSH.test(text) ? null : { words: ["git", "push"], dirs: [], own: true };', "  return null;")] },
  { id: "m683-push-scan-denies-every-git-verb-that-is-not-built-in", mutant: "M683", defect: "every git verb that is not a built-in command is denied, although the call names no push", killedBy: [killer(FOLDER_TEST, "a git verb that is not a built-in command is not denied when no push is named")], edits: [swap(PUSH_SCAN, "return known || !strict || !NAMES_A_PUSH.test(text) ? null :", "return known || !strict ? null :")] },
  { id: "m684-push-scan-ignores-the-repository-variables", mutant: "M684", defect: "a push under GIT_DIR or GIT_WORK_TREE is scanned in the folder of the call and not in the repository that the variable names", killedBy: [killer(FOLDER_TEST, "a push in a repository chosen by the environment is denied closed")], edits: [swap(PUSH_SCAN, "const ownsRepository = segment.vars.some((variable) => OWN_REPOSITORY_VARIABLES.has(variable.name));", "const ownsRepository = false;")] },
];
