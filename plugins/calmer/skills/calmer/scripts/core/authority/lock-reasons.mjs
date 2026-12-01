export { REASON_MAX } from "../launcher-contract.mjs";
export const TERMINAL_LINE = "If you really want it, run the same command yourself in a terminal";

const action = (key, label, effect) => Object.freeze({ key, label, effect });

export const ACTIONS = Object.freeze({
  commit: action("commit", "commit", "This saves a change as a new commit"),
  push: action("push", "push", "This sends commits from your computer to GitHub"),
  "update-branch": action("push", "update the branch of a pull request", "This changes the branch of a pull request on GitHub"),
  merge: action("merge", "merge", "This merges a pull request on GitHub"),
  "auto-merge": action("auto_merge", "turn on auto-merge", "This lets GitHub merge a pull request by itself later"),
  "pr-create": action("pr", "open a pull request", "This opens a pull request on GitHub under your name"),
  "pr-ready": action("pr", "mark a pull request ready or back to draft", "This changes whether reviewers are asked to look at a pull request"),
  "pr-comment": action("pr", "comment on a pull request", "This posts text on a pull request under your name"),
  "pr-review": action("pr", "review a pull request", "This posts a review on a pull request under your name"),
  "pr-edit": action("pr", "edit a pull request", "This changes the details of a pull request"),
  "pr-close": action("pr", "close a pull request", "This closes a pull request"),
  "pr-reopen": action("pr", "reopen a pull request", "This reopens a pull request"),
  "pr-lock": action("pr", "lock or unlock a pull request", "This locks or unlocks the conversation of a pull request"),
  "pr-rerun": action("pr", "run checks again", "This runs failed checks again and uses shared test time"),
  "pr-reviewers": action("pr", "ask reviewers", "This asks reviewers to look at a pull request and sends them a notice"),
  "pr-round": action("pr", "send a review round", "This posts the replies of a review round and closes its threads"),
});

export const PR_STEPS = Object.freeze(Object.keys(ACTIONS).filter((name) => ACTIONS[name].key === "pr" || name === "update-branch"));

export const ruleOf = (name) => `lock-${name}`;

const capital = (text) => text[0].toUpperCase() + text.slice(1);

const WHY = Object.freeze({
  codex: "Codex cannot show a question here",
  mode: "Claude is set to run without questions, so Calmer cannot ask",
  "no-ui": "This OMP session has no screen to show a question",
});

export const askReason = (rule, meta) => `${rule}: ${capital(meta.label)}? ${meta.effect}. Continue?`;

export const neverReason = (rule, meta) => `${rule}: ${capital(meta.label)} is blocked: your setting for it is Never. ${TERMINAL_LINE}.`;

export const allowReason = (rule, meta, evidence) => `${rule}: ${capital(meta.label)} is allowed by your Narrow cases setting${evidence === "" ? "" : `: ${evidence}`}.`;

export function terminalReason(rule, label, outcome, command = null) {
  const run = command === null ? "Run the same command yourself in a terminal" : `Run \`${command}\` yourself in a terminal`;
  return `${rule}: Calmer: ${label} needs your yes. ${WHY[outcome]}. ${run}.`;
}
