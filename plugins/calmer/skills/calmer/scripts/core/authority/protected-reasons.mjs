import { TERMINAL_LINE, capReason, denyReason } from "./reason-text.mjs";

const HOME_AS_A_WHOLE =
  "Calmer does not let an agent run a command on Calmer's home folder or its sentinel file as a whole, or write the sentinel file with any tool. Calmer would stop working or read its settings from another folder. To look inside, send ls -R or grep -r as its own call.";

const ASKS = Object.freeze({
  "policy-files": {
    action: "change a file that Calmer protects",
    text: "Change a file that Calmer protects? These files hold Calmer's settings, the hooks and plugins of your client, your shell start-up files and git's configuration, and a change there can switch Calmer's checks off. Continue?",
  },
  "protected-any-verb": {
    action: "run a command on a file that Calmer protects",
    text: "Run this command on a file that Calmer protects? Only a plain reader such as cat, ls or grep may name such a path, because any other command could change it. Continue?",
  },
  "protected-grouped": {
    action: "run commands together that touch a protected file",
    text: "Run these commands together? One step writes while another changes the folder, builds a path or names a file that Calmer protects, and Calmer cannot follow what one step passes to the next. Send them as separate calls. Continue?",
  },
  "protected-interpreter": {
    action: "run a program that names a protected file",
    text: "Run a program that names a file that Calmer protects? Its text or its script names such a path, and Calmer cannot read what the program does with it. Continue?",
  },
  "directory-change": {
    action: "work in another folder",
    text: "Calmer: this command works in a folder outside the session folder, or in one that Calmer cannot work out, so it could miss a file that it protects. Use full paths or git -C <folder> instead, or answer yes only if you mean to work there.",
  },
  "write-argument-unresolved": {
    action: "change a path that Calmer cannot work out",
    text: "Change a path that Calmer cannot work out? The command writes to a name that holds a variable, a glob or a command, and Calmer cannot tell whether it reaches a file that it protects. Use a full path, or answer yes only if you mean it. Continue?",
  },
});

const WORKTREES_ROOT_REMOVAL =
  "Calmer does not let an agent remove or move the folder that holds your working copies, because every checkout in it and every change that is not pushed would be lost. Work inside the folder is not blocked.";

const DENY_BODIES = Object.freeze({ "sentinel-home-write": HOME_AS_A_WHOLE, "worktrees-root-removal": WORKTREES_ROOT_REMOVAL });

export const DENY_RULES = Object.freeze(["sentinel-home-write", "sentinel-file-tool", "worktrees-root-removal"]);
export const RULE_ORDER = Object.freeze([...DENY_RULES, "policy-files", "protected-any-verb", "write-argument-unresolved", "protected-interpreter", "protected-grouped", "directory-change"]);

export function askHit(rule, unit, ids = []) {
  const { action, text } = ASKS[rule];
  return { rule, decision: "ask", reason: `${rule}: ${text}`, action, unit, ids: [...new Set(ids)].sort() };
}

const FILE_TOOL_DENY = denyReason("sentinel-file-tool", "This edit", "it would change the file that tells Calmer where its settings are, or the switch that turns the guard off");

const denyText = (rule) => (rule === "sentinel-file-tool" ? FILE_TOOL_DENY : capReason(`${rule}: ${DENY_BODIES[rule]} ${TERMINAL_LINE}.`));

export function denyHit(rule, unit, ids = []) {
  return { rule, decision: "deny", reason: denyText(rule), mapped: true, unit, ids: [...new Set(ids)].sort() };
}

export function mergeHits(hits) {
  const merged = new Map();
  for (const hit of hits) {
    const key = `${hit.rule}|${hit.decision}|${hit.unit}`;
    const kept = merged.get(key);
    if (kept === undefined) merged.set(key, hit);
    else kept.ids = [...new Set([...kept.ids, ...hit.ids])].sort();
  }
  const order = (hit) => RULE_ORDER.indexOf(hit.rule);
  return [...merged.values()].sort((a, b) => order(a) - order(b) || a.unit - b.unit);
}
