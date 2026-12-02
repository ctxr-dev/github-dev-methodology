import { globMatches } from "../../plugins/calmer/skills/calmer/scripts/core/size/measure.mjs";

const GROWTH = 4;
const ALLOWED_STEP_RATIO = 5;
const BASE_STEP_BUDGET = 50_000_000;

class BudgetExceeded extends Error {}

function countedText(text, run) {
  return new Proxy(new String(text), {
    get(target, key) {
      run.steps += 1;
      if (run.steps > run.limit) throw new BudgetExceeded("step budget exceeded");
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export function measure(build, size, limit = Infinity, matcher = globMatches) {
  const { pattern, segments } = build(size);
  const run = { steps: 0, limit, exceeded: false };
  const path = { split: () => segments.map((segment) => countedText(segment, run)) };
  try {
    matcher(pattern, path);
  } catch (error) {
    if (!(error instanceof BudgetExceeded)) throw error;
    run.exceeded = true;
  }
  return run;
}

export function growth(build, size, matcher = globMatches) {
  const base = measure(build, size, BASE_STEP_BUDGET, matcher);
  if (base.exceeded) return { linear: false, base, grown: base };
  const budget = ALLOWED_STEP_RATIO * base.steps;
  const grown = measure(build, GROWTH * size, budget, matcher);
  return { linear: !grown.exceeded && grown.steps <= budget, base, grown };
}

export const growsLinearly = (build, size, matcher = globMatches) => growth(build, size, matcher).linear;
