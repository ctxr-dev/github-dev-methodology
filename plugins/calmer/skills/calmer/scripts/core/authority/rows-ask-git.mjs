import { shippedGuardData } from "./guard-shipped.mjs";
import { exportVerdict, hookEnvVerdict } from "./hook-data.mjs";
import { ask } from "./reasons.mjs";
import { matchRemoteRefForm } from "./remote-refs.mjs";
import { exportedVars, gitReadings, valueOf, varsInFront } from "./rows-kit.mjs";

const opensEditor = (unit) => gitReadings(unit).some(({ command }) => command.verb === "config" && command.config?.action === "edit");

function carriesUnknownHookVariable(unit, context) {
  const { hookEnvAllow, hookSwitches } = shippedGuardData();
  const asks = (variable) => hookEnvVerdict(variable.name, hookEnvAllow, hookSwitches) === "ask";
  const front = gitReadings(unit).some(({ segment, command }) => hookEnvAllow.verbs.includes(command.verb) && varsInFront(unit, segment, context).some(asks));
  return front || exportedVars(unit).some((variable) => exportVerdict(variable.name, hookSwitches) === "ask");
}

function changesRemoteRefs(unit) {
  const { remoteRefs } = shippedGuardData();
  return gitReadings(unit).some(({ command }) => matchRemoteRefForm(["git", command.verb, ...command.args.map(valueOf)], remoteRefs) !== null);
}

export const rows = [
  {
    id: "policy-files",
    match: (unit) => (opensEditor(unit) ? ask("policy-files") : null),
  },
  {
    id: "hook-variable",
    match: (unit, context) => (carriesUnknownHookVariable(unit, context) ? ask("hook-variable") : null),
  },
  {
    id: "remote-refs",
    match: (unit) => (changesRemoteRefs(unit) ? ask("remote-refs") : null),
  },
];
