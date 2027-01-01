import { shippedGuardData } from "./guard-shipped.mjs";
import { nestedClientOf, nestedEnvHits, nestedFlagHits } from "./hook-data.mjs";
import { ask } from "./reasons.mjs";
import { ghReadings, launchFronts, positionals, programSegments, segmentsOf, shellVarsInFront, varsInFront, wordsOf } from "./rows-kit.mjs";

const PLUGIN_VERBS = Object.freeze({
  claude: { direct: ["disable", "uninstall", "install", "add", "update"], marketplace: ["remove", "add", "update"] },
  omp: { direct: ["uninstall", "disable", "install", "upgrade"], marketplace: ["add", "update"] },
  codex: { direct: ["remove", "add"], marketplace: ["add", "upgrade"] },
});
const EXTENSION_PATHS = ["extension install", "extension upgrade"];
const DEV_SCRIPT = "dev:omp";
const LAUNCH_VERBS = ["setenv", "unsetenv", "config"];

function isPluginLifecycle(client, words) {
  const verbs = PLUGIN_VERBS[client];
  return words.some((word, index) => {
    if (word !== "plugin") return false;
    const next = words[index + 1];
    return next === "marketplace" ? verbs.marketplace.includes(words[index + 2]) : verbs.direct.includes(next);
  });
}

const pluginLifecycle = (unit) =>
  Object.keys(PLUGIN_VERBS).some((client) => programSegments(unit, client).some((segment) => isPluginLifecycle(client, positionals(segment))));

const extensionLifecycle = (unit) => ghReadings(unit).some(({ command }) => EXTENSION_PATHS.includes(command.canonical));

function runsDevScript(words) {
  const at = words.findIndex((word) => word === "run" || word === "run-script");
  return at >= 0 && words[at + 1] === DEV_SCRIPT;
}

const devScript = (unit, context) => context.calmerRepo === true && programSegments(unit, "npm").some((segment) => runsDevScript(positionals(segment)));

const CLEARS_ENVIRONMENT = /^(?:-|--ignore-environment|-(?!-)[^uCSPa]*i.*)$/;

const EXEC_CLEARS_ENVIRONMENT = /^-(?!-)[^a]*c/;
const CLEARERS = new Map([["env", CLEARS_ENVIRONMENT], ["exec", EXEC_CLEARS_ENVIRONMENT]]);
const USER_SWITCHERS = new Set(["sudo", "doas", "su", "runuser", "pkexec"]);

const clearsEnvironment = (unit, context) => [...launchFronts(unit, context)].some(({ name, options }) => options.some((option) => CLEARERS.get(name)?.test(option) === true));

const switchesUser = (unit, context) => [...launchFronts(unit, context)].some(({ name }) => USER_SWITCHERS.has(name));

const namesBehindShells = (unit, context) => shellVarsInFront(unit, context).map((variable) => variable.name);

function startsClientWithSwitch(unit, context) {
  const { hookSwitches } = shippedGuardData();
  return segmentsOf(unit).some((segment) => {
    const words = wordsOf(segment);
    const client = nestedClientOf(words[0] ?? "", hookSwitches);
    if (client === null) return false;
    if (nestedFlagHits(words, hookSwitches).hits.length > 0) return true;
    if (clearsEnvironment(unit, context)) return true;
    if (switchesUser(unit, context)) return true;
    const names = varsInFront(unit, segment, context).map((variable) => variable.name);
    return nestedEnvHits([...names, ...namesBehindShells(unit, context)], client, hookSwitches).length > 0;
  });
}

const changesLaunchEnvironment = (unit) => programSegments(unit, "launchctl").some((segment) => LAUNCH_VERBS.includes(positionals(segment)[0]));

export const rows = [
  {
    id: "client-lifecycle",
    match: (unit, context) => (pluginLifecycle(unit) || extensionLifecycle(unit) || devScript(unit, context) ? ask("client-lifecycle") : null),
  },
  {
    id: "nested-client",
    match: (unit, context) => (startsClientWithSwitch(unit, context) ? ask("nested-client") : null),
  },
  {
    id: "launch-environment",
    match: (unit) => (changesLaunchEnvironment(unit) ? ask("launch-environment") : null),
  },
];
