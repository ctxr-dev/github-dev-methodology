import { envOptionsInFront, everyGitReading, segmentsOf } from "./rows-kit.mjs";

const GIT_SETTING = /^(?:GIT_CONFIG_(?:PARAMETERS|COUNT|KEY_\d+|VALUE_\d+|GLOBAL|SYSTEM|NOSYSTEM)|GIT_DIR|GIT_COMMON_DIR|GIT_WORK_TREE|HOME|XDG_CONFIG_HOME)$/;
const REMOTE_VERBS = new Set(["remote", "config"]);

const setsGitSetting = (variable) => GIT_SETTING.test(variable.name);
const splitsText = (option) => option === "-S" || option.startsWith("--split-string");
const givesSetting = ({ command }) => command.global.other.length > 0;
const changesRemotes = ({ command }) => REMOTE_VERBS.has(command.verb);
const carriesGitSetting = (unit) => segmentsOf(unit).some((segment) => segment.vars.some(setsGitSetting));

function unitRewritesRemote(unit, context) {
  if (carriesGitSetting(unit)) return true;
  const readings = everyGitReading(unit);
  if (readings.some(givesSetting) || readings.some(changesRemotes)) return true;
  return readings.length > 0 && envOptionsInFront(unit, context).some((option) => !splitsText(option));
}

const callVerdicts = new WeakMap();

export function callRewritesRemote(unit, context) {
  if (context.units === undefined) return unitRewritesRemote(unit, context);
  if (!callVerdicts.has(context)) callVerdicts.set(context, context.units.some((each) => unitRewritesRemote(each, context)));
  return callVerdicts.get(context);
}
