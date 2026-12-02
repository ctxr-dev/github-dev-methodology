const NATIVE_INDEX_OF = String.prototype.indexOf;

const GROWTH = 4;
const ALLOWED_STEP_RATIO = 5;
const BASE_STEP_BUDGET = 50_000_000;

class BudgetExceeded extends Error {}

let meter = null;

function spend(amount) {
  if (meter === null) return;
  meter.steps += amount;
  if (meter.steps > meter.limit) throw new BudgetExceeded("step budget exceeded");
}

const isAnchored = (pattern) => pattern.sticky || (pattern.source.startsWith("^") && !pattern.multiline);

function execCost(pattern, text, start, found) {
  if (found !== null) return found.index + found[0].length - start + 1;
  return isAnchored(pattern) ? 1 : text.length - start + 1;
}

function meteredExec(original) {
  return function exec(text) {
    const input = String(text);
    const start = this.global || this.sticky ? this.lastIndex : 0;
    const found = original.call(this, input);
    if (meter !== null && !isAnchored(this)) meter.widest = Math.max(meter.widest, input.length);
    spend(execCost(this, input, start, found));
    return found;
  };
}

function searchCost(text, found, from, backwards) {
  const length = String(text).length;
  if (backwards) return 1 + (found < 0 ? length : length - found);
  const start = Math.max(0, Number(from) || 0);
  return Math.max(1, (found < 0 ? length : found) - start + 1);
}

function meteredSearch(original, backwards) {
  return function search(needle, from) {
    const found = original.call(this, needle, from);
    spend(searchCost(this, found, from, backwards));
    return found;
  };
}

function meteredPrefix(original) {
  return function prefix(needle, from) {
    spend(1 + String(needle).length);
    return original.call(this, needle, from);
  };
}

function meteredWhole(original) {
  return function whole(...args) {
    if (!(args[0] instanceof RegExp)) spend(1 + String(this).length);
    return original.apply(this, args);
  };
}

function meteredIterator(original) {
  return function iterator() {
    spend(1 + String(this).length);
    return original.call(this);
  };
}

const WHOLE_METHODS = ["split", "replace", "replaceAll", "match", "matchAll", "search", "normalize", "toLowerCase", "toUpperCase", "trim", "trimStart", "trimEnd"];
const PREFIX_METHODS = ["startsWith", "endsWith"];

function installPatches() {
  const undo = [];
  const patch = (owner, key, make) => {
    const original = owner[key];
    owner[key] = make(original);
    undo.push(() => { owner[key] = original; });
  };
  patch(RegExp.prototype, "exec", meteredExec);
  patch(String.prototype, "indexOf", (original) => meteredSearch(original, false));
  patch(String.prototype, "includes", () => function includes(needle, from) {
    const found = NATIVE_INDEX_OF.call(this, needle, from);
    spend(searchCost(this, found, from, false));
    return found >= 0;
  });
  patch(String.prototype, "lastIndexOf", (original) => meteredSearch(original, true));
  for (const key of PREFIX_METHODS) patch(String.prototype, key, meteredPrefix);
  for (const key of WHOLE_METHODS) patch(String.prototype, key, meteredWhole);
  patch(String.prototype, Symbol.iterator, meteredIterator);
  return () => undo.reverse().forEach((restore) => restore());
}

export function measure(work, size, limit = Infinity) {
  const run = { steps: 0, widest: 0, limit, exceeded: false };
  const restore = installPatches();
  meter = run;
  try {
    work(size);
  } catch (error) {
    if (!(error instanceof BudgetExceeded)) throw error;
    run.exceeded = true;
  } finally {
    meter = null;
    restore();
  }
  return run;
}

export function growth(work, size) {
  const base = measure(work, size, BASE_STEP_BUDGET);
  if (base.exceeded) return { linear: false, base, grown: base };
  const budget = ALLOWED_STEP_RATIO * base.steps;
  const grown = measure(work, GROWTH * size, budget);
  const linear = !grown.exceeded && grown.steps <= budget && grown.widest <= base.widest;
  return { linear, base, grown };
}

export const staysBounded = (work, size) => {
  const { base, grown } = growth(work, size);
  return !grown.exceeded && grown.steps <= base.steps && grown.widest <= base.widest;
};
