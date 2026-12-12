import { SETTINGS_STATE, homeHoldsSettings, loadSettingsState } from "../authority/sentinel-state.mjs";
import { switchLine } from "../context/session.mjs";
import { NOT_FROM_CLIENT } from "../init/home.mjs";
import { defaultHome, readSentinel } from "../paths.mjs";
import { SWITCH_FILE_STATE, readSwitchFile, readSwitches } from "../switch.mjs";
import { fail, ok, warn } from "./lines.mjs";
import { clock } from "./text.mjs";

const SWITCH_COPY = Object.freeze({ guard: "locks", secrets: "secrets" });
const MISSING = "Calmer's settings are missing, so the locks and answers you had are lost.";
const RESTORE = "Run calmer init in your own terminal to write new settings; they start from Calmer's defaults. Merge and pull request actions stay blocked until init has written new settings.";

export const notUnderstoodSwitchText = "Calmer does not understand its switch file, so no switch is on and the locks and secret checks stay on. Type calmer config guard on in your terminal to write the file again; if Calmer says that the file is from a newer release, update Calmer.";

export const vanishedText = (isTerminal) => `${MISSING} This report changed nothing. ${isTerminal === true ? "It ran in a terminal, which is information only, because a program can fake one." : "It did not run in a terminal, which is information only, because a program can fake one."} ${RESTORE}`;
export const legacySentinelText = "Calmer's home file is from an earlier release. Run calmer init in your own terminal to update it; init keeps the settings in ~/.calmer. Merge and pull request actions stay blocked until init has updated it. This report changed nothing.";

export function sentinelLines(ports) {
  if (ports.account === null) return [];
  const found = readSentinel(ports.account);
  if (found.state === "missing") return [(homeHoldsSettings(defaultHome(ports.account)) ? fail : warn)("sentinel", NOT_FROM_CLIENT)];
  if (found.state === "legacy") return [warn("sentinel.legacy", legacySentinelText)];
  const settings = loadSettingsState({ account: ports.account });
  if (settings.state === SETTINGS_STATE.vanished) return [fail("settings.vanished", vanishedText(ports.isTerminal))];
  const inDefault = found.home === defaultHome(ports.account);
  return [ok("sentinel", `Calmer keeps its settings in ${found.home}${inDefault ? "" : " instead of ~/.calmer"}.`)];
}

export function switchLines(ports) {
  if (ports.home === null) return [];
  if (readSwitchFile({ home: ports.home, read: ports.read }).state === SWITCH_FILE_STATE.notUnderstood) return [warn("switch.file", notUnderstoodSwitchText)];
  const found = readSwitches({ home: ports.home, now: ports.now, read: ports.read });
  return Object.entries(found).filter(([, entry]) => entry.active).map(([kind, entry]) => warn(`switch.${kind}`, switchLine(SWITCH_COPY[kind], clock(Date.parse(entry.until)))));
}
