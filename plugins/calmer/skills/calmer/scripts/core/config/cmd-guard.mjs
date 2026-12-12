import { EXIT } from "../output.mjs";
import { parseDuration, writeSwitch } from "../switch.mjs";
import { usageResult } from "./failure.mjs";

export const NEEDS_YOU = "This command needs you. Run it in your own terminal, outside Claude, Codex and OMP. Nothing was changed.";
export const BAD_LENGTH = "Calmer switches checks off for 24 hours at most. Give a length from 1m to 24h, for example --for 2h. Nothing was changed.";
const SWITCHED_ON = "Calmer's locks and secret checks are on.";
const switchedOff = (until) => `Calmer's locks are switched off until ${until}. Type calmer config guard on in your terminal to switch them on again.`;
const two = (number) => String(number).padStart(2, "0");

function localTime(iso) {
  const date = new Date(iso);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

export async function runGuard(args, env) {
  const [action] = args;
  if (action !== "on" && action !== "off") return usageResult("usage: calmer config guard off [--for <length>]  |  calmer config guard on");
  const base = { home: env.home, kind: "guard", now: env.now, atomic: env.atomic, ancestor: null, isTerminal: true };
  if (action === "on") {
    await writeSwitch({ ...base, kind: "secrets", action: "on" });
    await writeSwitch({ ...base, action: "on" });
    return { exit: EXIT.ok, lines: [SWITCHED_ON], data: { guard: { active: true }, secrets: { active: true } } };
  }
  if (env.exec.clientAncestor() !== null || env.isTerminal !== true) return { exit: EXIT.error, lines: [NEEDS_YOU] };
  const index = args.indexOf("--for");
  const duration = index >= 0 ? (args[index + 1] ?? "") : undefined;
  try {
    parseDuration(duration);
  } catch {
    return usageResult(BAD_LENGTH);
  }
  const written = await writeSwitch({ ...base, action: "off", duration });
  return { exit: EXIT.ok, lines: [switchedOff(localTime(written.guard.until))], data: { guard: { until: written.guard.until } } };
}
