import { contributeFacts } from "./contribute-facts.mjs";
import { loadProtectedFacts, protectedVerdict } from "./protected.mjs";
import { SETTINGS_STATE, loadSettingsState } from "./sentinel-state.mjs";

const gitOf = (exec) => (args, cwd) => exec.run("git", args, { cwd });

function readSettingsState(account) {
  try {
    return loadSettingsState({ account }).state;
  } catch {
    return SETTINGS_STATE.vanished;
  }
}

function settingsStateOf(context, account) {
  if (context.settingsState !== undefined) return context.settingsState;
  return typeof account === "string" ? readSettingsState(account) : undefined;
}

function builtFacts(context, calmerHome) {
  if (context.exec === undefined || typeof calmerHome !== "string") return undefined;
  return contributeFacts({ git: gitOf(context.exec), cwd: context.cwd, calmerHome, forkIdentities: context.forkIdentities, identify: context.identifyRemote });
}

export const contributeFactsOf = (context, calmerHome) => context.contributeFacts ?? builtFacts(context, calmerHome);

export function productionContext(context) {
  const facts = context.protectedFacts ?? loadProtectedFacts({ account: context.account, env: context.env, cwd: context.cwd, realpath: context.realpath, guardData: context.guardData });
  const calmerHome = context.calmerHome ?? facts.calmerHome;
  const account = context.account ?? facts.account;
  return {
    ...context,
    settingsState: settingsStateOf(context, account),
    protectedFacts: facts,
    account,
    calmerHome,
    realpath: context.realpath ?? facts.realpath,
    protectedVerdict: context.protectedVerdict ?? protectedVerdict,
    contributeFacts: contributeFactsOf(context, calmerHome),
  };
}
