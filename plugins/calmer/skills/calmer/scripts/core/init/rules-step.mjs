import { readLayer } from "../config/layers.mjs";
import { codexRulesInputs, globalEntries } from "./codex-inputs.mjs";
import { planCodexRules, writeCodexRules } from "./codex-rules.mjs";

export const RULES_CHANGED = "calmer: the Codex rules file would now hold other rules than the preview showed, so nothing was written. Run calmer init again.";

const RESULT_LINES = Object.freeze({
  created: (path) => `Wrote the Codex rules file ${path}.`,
  updated: (path) => `Updated the Codex rules file ${path}.`,
  unchanged: (path) => `The Codex rules file ${path} is already up to date.`,
  "no-codex-folder": () => "Calmer found no Codex folder, so it wrote no rules file.",
});

function globalAfter(env, scope, writes) {
  const set = { ...(readLayer({ ...env, scope: "global" })?.set ?? {}) };
  if (scope !== "global") return set;
  for (const write of writes) {
    if (write.op === "unset") delete set[write.key];
    else set[write.key] = write.value;
  }
  return set;
}

export const planRules = (env, scope, writes) => planCodexRules({ ...codexRulesInputs(env), global: globalEntries(globalAfter(env, scope, writes)) });

export const rulesPending = (plan) => plan !== null && plan.folderExists && plan.action !== "unchanged";

export const rulesTouch = (plan) => ({ type: "path", ref: plan.path });

export const rulesPreview = ({ path, action, rules }) => ({ path, action, rules });

export const sameRules = (plan, shown) => JSON.stringify(plan.rules) === JSON.stringify(shown.rules);

export function rulesNote(plan) {
  const blocked = plan.rules.filter((rule) => rule.decision === "forbidden").length;
  const asked = plan.rules.length - blocked;
  const verb = plan.action === "create" ? "write" : "update";
  const ask = asked === 0 ? "" : ` and asks before ${asked}`;
  return [`Calmer will ${verb} the Codex rules file ${plan.path}. It blocks ${blocked} command form${blocked === 1 ? "" : "s"}${ask}.`];
}

export const writeRules = (env, plan) => writeCodexRules({ plan, atomic: env.atomic, confirmed: true });

export const rulesLine = ({ status, path }) => (RESULT_LINES[status] ?? (() => "Calmer wrote no rules file."))(path);
