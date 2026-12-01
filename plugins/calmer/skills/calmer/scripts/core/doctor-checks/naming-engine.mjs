import { checkNaming } from "../naming/check.mjs";
import { KINDS } from "../naming/tokens.mjs";

function lineFor(kind, result) {
  const id = `naming.${kind}`;
  if (result.option === "own") return { id, level: "ok", message: `${kind} names follow your own rules, so Calmer checks none` };
  if (result.problems.length > 0) return { id, level: "fail", message: result.problems.join("; ") };
  if (result.warnings.length > 0) return { id, level: "warn", message: result.warnings.join("; ") };
  return { id, level: "ok", message: `${kind} pattern gives 4 good previews` };
}

export function namingChecks({ naming = {}, ...rest } = {}, { refCheck } = {}) {
  return KINDS.map((kind) => lineFor(kind, checkNaming({ kind, stored: naming[kind], refCheck, ...rest })));
}
