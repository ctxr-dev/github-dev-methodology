const DOCTOR = "plugins/calmer/skills/calmer/scripts/core/doctor";
const INTEGRITY = `${DOCTOR}/integrity.mjs`;
const PORTS = `${DOCTOR}/ports.mjs`;
const LIMITS = `${DOCTOR}/limits.mjs`;
const BARRIER = `${DOCTOR}/no-barrier.mjs`;
const PROVIDER = `${DOCTOR}/provider.mjs`;

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const BYTES_RED = killer("tests/doctor/hardening.test.mjs", "one changed file is red whatever the catalog pins, and the line says it cannot tell who changed it (C185, M54)");
const BYTES_TEST = killer("tests/doctor/plugin-deny.test.mjs", "a changed file is red and names its path");
const OWN_FOLDER = killer("tests/doctor/hardening.test.mjs", "the Plugin files line reads the folder of the running calmer.mjs and not the default Claude plugin folder (C185, M137)");
const FOLDER_CLAUSE = killer("tests/doctor/hardening.test.mjs", "the folder clause names only a client whose shell keeps its folder while its hook is not told (C236, M132)");
const RECORDED = killer("tests/doctor/no-barrier.test.mjs", "C221: a recorded ruleset delete, and a recorded deployment approval, each show the line of copy item 63 (M74)");
const LOGIN = killer("tests/doctor/no-barrier.test.mjs", "C221: a login found by the second read is yellow, states the limit and shows the line whatever the record says (M74, M570)");
const LIVE_READ = killer("tests/doctor/no-barrier.test.mjs", "C221: doctor makes the second read itself, in the default folder, and a stale record cannot hide a new login (M89)");
const CONFIG = "plugins/calmer/skills/calmer/scripts/core/doctor/config-lines.mjs";
const DOCTOR_CHECKS = "plugins/calmer/skills/calmer/scripts/core/doctor-checks/doctor.mjs";
const CONFIG_RED = killer("tests/doctor/config-lines.test.mjs", "a settings file that breaks its schema shows one red config line that names the file and the key");
const CONFIG_TEXT = killer("tests/doctor/config-lines.test.mjs", "the config line says that commands stop, drops the calmer prefix and the closing full stop of the error, and tells the next step");

const OFF_PLAIN = killer("tests/doctor/end-to-end.test.mjs", "a project on a host without GitHub prints the off-here sentence as a plain line and adds no table row");
const OFF_JSON = killer("tests/doctor/end-to-end.test.mjs", "doctor --json lists the provider check when GitHub features are off");
const OFF_QUIET = killer("tests/doctor/end-to-end.test.mjs", "a project with GitHub features on prints no off-here sentence and lists no provider check");

const FOLDER_FILTER = "adapter.shellKeepsCwd === true && adapter.payloadCwdFollows !== true";

export const rows = [
  { id: "m54-the-pin-is-proved-from-the-catalog-not-the-files", mutant: "M54", defect: "the Plugin files line no longer compares the hash of each installed file with integrity.json, so a pin that the catalog names stands for the files", killedBy: [BYTES_RED, BYTES_TEST], edits: [swap(INTEGRITY, "const wrong = differences(hashFiles(root, read), listed);", "const wrong = [];")] },
  { id: "m54-only-the-number-of-files-is-compared", mutant: "M54", defect: "the Plugin files line compares only how many files the plugin folder holds with the list", killedBy: [BYTES_RED, BYTES_TEST], edits: [swap(INTEGRITY, "const wrong = differences(hashFiles(root, read), listed);", "const wrong = Object.keys(hashFiles(root, read)).length === Object.keys(listed).length ? [] : [LIST_NAME];")] },
  { id: "m74-a-recorded-ruleset-delete-shows-no-line", mutant: "M74", defect: "the no-barrier line is not shown when the recorded result says that the agent's token can delete a ruleset", killedBy: [RECORDED], edits: [swap(BARRIER, 'if (wave0?.rulesetDelete === "allowed") return NO_BARRIER_REASONS.ruleset;', "")] },
  { id: "m74-a-recorded-deployment-approval-shows-no-line", mutant: "M74", defect: "the no-barrier line is not shown when the recorded result says that the agent's token can approve a deployment", killedBy: [RECORDED], edits: [swap(BARRIER, 'if (wave0?.deploymentApproval === "allowed") return NO_BARRIER_REASONS.deployment;', "")] },
  { id: "m74-a-login-shows-no-line", mutant: "M74", defect: "the no-barrier line is not shown when the second token read finds a login", killedBy: [LOGIN], edits: [swap(BARRIER, 'if (login === "found") return NO_BARRIER_REASONS.login;', "")] },
  { id: "m570-a-login-makes-the-line-red", mutant: "M570", defect: "a login that the second token read finds makes the no-barrier line red, so doctor refuses where D746 says it only warns", killedBy: [LOGIN, LIVE_READ], edits: [swap(BARRIER, 'import { warn } from "./lines.mjs";', 'import { fail, warn } from "./lines.mjs";'), swap(BARRIER, 'lines.push(warn("no-barrier", messageOf(reason)));', 'lines.push((login === "found" ? fail : warn)("no-barrier", messageOf(reason)));')] },
  { id: "m570-the-login-line-drops-the-stated-limit", mutant: "M570", defect: "the no-barrier line for a login does not state that an agent which unsets GH_CONFIG_DIR or reads the keychain reaches that login, so doctor hides the limit that D746 says it states", killedBy: [LOGIN], edits: [swap(BARRIER, 'lines.push(warn("no-barrier", messageOf(reason)));', 'lines.push(warn("no-barrier", noBarrierText(reason)));')] },
  { id: "m89-doctor-reads-the-record-and-makes-no-second-read", mutant: "M89", defect: "doctor in the Calmer repository takes the login from the recorded result and does not make the second token read", killedBy: [LIVE_READ, LOGIN], edits: [swap(BARRIER, "  const login = readLogin(ports);", '  const login = recorded.record?.login === true ? "found" : "none";')] },
  { id: "m132-the-folder-clause-for-every-client", mutant: "M132", defect: "doctor prints the folder clause of the stated limits for every client", killedBy: [FOLDER_CLAUSE], edits: [swap(LIMITS, FOLDER_FILTER, "true")] },
  { id: "m132-the-folder-clause-for-no-client", mutant: "M132", defect: "doctor prints the folder clause of the stated limits for no client", killedBy: [FOLDER_CLAUSE], edits: [swap(LIMITS, FOLDER_FILTER, "false")] },
  { id: "m132-the-clause-for-a-client-whose-payload-follows", mutant: "M132", defect: "doctor prints the folder clause for a client whose record says that the payload's cwd follows its shell", killedBy: [FOLDER_CLAUSE], edits: [swap(LIMITS, FOLDER_FILTER, "adapter.shellKeepsCwd === true")] },
  { id: "m137-the-default-claude-plugin-folder-is-read", mutant: "M137", defect: "the Plugin files line reads the default plugin folder of Claude and not the plugin folder that the running calmer.mjs is in", killedBy: [OWN_FOLDER], edits: [swap(PORTS, "pluginRoot: ctx.pluginRoot ?? pluginRootOf(scriptPath),", 'pluginRoot: ctx.pluginRoot ?? join(env.CLAUDE_CONFIG_DIR ?? join(account ?? "", ".claude"), "plugins", "calmer"),')] },
  { id: "m571-broken-settings-show-no-config-line", mutant: "M571", defect: "doctor shows no config line when a settings file breaks its schema, so a broken file is silent in the one place that checks the machine", killedBy: [CONFIG_RED, CONFIG_TEXT], edits: [swap(CONFIG, "if (error === null || error === undefined) return [];", "return [];")] },
  { id: "m571-the-config-line-is-yellow", mutant: "M571", defect: "the config line for a settings file that breaks its schema is yellow, so doctor exits 0 on a machine where every command that needs the settings stops", killedBy: [CONFIG_RED, CONFIG_TEXT], edits: [swap(CONFIG, 'import { fail } from "./lines.mjs";', 'import { warn as fail } from "./lines.mjs";')] },
  { id: "m571-the-config-line-hides-the-file-and-the-key", mutant: "M571", defect: "the config line does not name the file and the key that break the schema, so the reader cannot tell what to fix", killedBy: [CONFIG_RED, CONFIG_TEXT], edits: [swap(CONFIG, ": ${detailOf(error)}.", ".")] },
  { id: "m571-doctor-does-not-run-the-config-line", mutant: "M571", defect: "the doctor checks do not include the config line, so the line exists but never shows", killedBy: [CONFIG_RED], edits: [swap(DOCTOR_CHECKS, "...configLines(ports), ", "")] },
  { id: "m850-doctor-does-not-print-the-off-here-sentence", mutant: "M850", defect: "the provider line returns nothing, so doctor stays silent on a project whose host has no GitHub features", killedBy: [OFF_PLAIN, OFF_JSON], edits: [swap(PROVIDER, 'return typeof off === "string" && off !== "" ? [ok("provider", off)] : [];', "return [];")] },
  { id: "m850-the-off-here-line-is-yellow", mutant: "M850", defect: "the provider line is yellow, so every project on a host without GitHub gets a Needs attention row that nothing can fix", killedBy: [OFF_PLAIN, OFF_JSON], edits: [swap(PROVIDER, 'import { ok } from "./lines.mjs";', 'import { warn as ok } from "./lines.mjs";')] },
  { id: "m850-the-provider-line-prints-for-every-project", mutant: "M850", defect: "the provider line prints even when the project has no off-here sentence", killedBy: [OFF_QUIET], edits: [swap(PROVIDER, 'return typeof off === "string" && off !== "" ? [ok("provider", off)] : [];', 'return [ok("provider", off ?? "GitHub features are off here")];')] },
  { id: "m850-doctor-does-not-run-the-provider-line", mutant: "M850", defect: "the doctor checks do not include the provider line, so the line exists but never shows", killedBy: [OFF_PLAIN, OFF_JSON], edits: [swap(DOCTOR_CHECKS, ", ...providerLines(ports),", ",")] },
];
