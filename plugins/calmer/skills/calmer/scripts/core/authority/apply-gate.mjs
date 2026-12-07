import { SEND_KIND } from "../contribute/record.mjs";
import { GATE_REASON } from "./preview-gate.mjs";
import { judgeHit } from "./lock-judge.mjs";
import { askMark, mapAsk } from "./lock-matrix.mjs";
import { strictest } from "./severity.mjs";

const FIXED = Object.freeze({
  cleanup: { rule: "apply-cleanup", label: "remove work copies and branches" },
  [SEND_KIND]: { rule: "apply-contribute-send", label: "send a contribution" },
  "config-change": { rule: "apply-config-change", label: "change Calmer's settings" },
  "iterations-extend": { rule: "apply-iterations-extend", label: "add iterations to a project" },
});

const refuse = (reason, rule = "preview-gate") => ({ decision: "deny", rule, reason, mapped: true });

function applyHits(unit) {
  if (unit.call === null) return [];
  return unit.call.segments.flatMap((segment) => segment.commands.filter((command) => command.tool === "calmer" && command.apply !== null).map((command) => ({ segment, command })));
}

const idOf = (command) => {
  const word = command.apply.valueWord ?? command.apply.word;
  const readable = !word.unreadable && !word.quotedVariable;
  return typeof command.apply.value === "string" && command.apply.value !== "" && readable ? command.apply.value : null;
};

function askFixed(gate, context) {
  const fixed = FIXED[gate.kind] ?? FIXED["config-change"];
  const result = mapAsk({ rule: fixed.rule, label: fixed.label, reason: gate.reason, client: context.client, cap: context.cap, command: gate.command });
  return { decision: result.decision, rule: fixed.rule, reason: result.reason, mapped: true, ...askMark(result), action: fixed.label, authorityChange: gate.authorityChange };
}

async function askRound(hit, gate, context) {
  const rounds = await judgeHit({ action: "pr-round", id: "calmer-pr-round-apply", segment: hit.segment, command: hit.command, api: null, form: "other", step: null }, context, { question: gate.reason, command: gate.command });
  return rounds[0] ?? { decision: "allow", rule: "apply-gate", reason: "apply-gate: the stored preview matches this apply.", mapped: true };
}

async function judgeApply(hit, context) {
  const id = idOf(hit.command);
  if (id === null) return refuse(GATE_REASON);
  const gate = await context.previewGate(id);
  if (gate.decision === "deny") return refuse(gate.reason, gate.rule);
  return gate.kind === "pr-round" ? askRound(hit, gate, context) : askFixed(gate, context);
}

export const applyRow = {
  id: "apply-gate",
  async match(unit, context) {
    const hits = applyHits(unit);
    if (hits.length === 0) return null;
    if (typeof context.previewGate !== "function") throw new Error("decide: context.previewGate is required for an apply call");
    const found = [];
    for (const hit of hits) found.push(await judgeApply(hit, context));
    return strictest(found);
  },
};
