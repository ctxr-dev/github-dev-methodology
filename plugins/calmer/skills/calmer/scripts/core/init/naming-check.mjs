import { checkNaming, gitRefCheck, previewLines } from "../naming/check.mjs";
import { optionOf } from "../naming/modes.mjs";
import { KINDS } from "../naming/tokens.mjs";
import { layerKind, layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";

export const GIT_NOT_RUN = "git could not be run here, so the branch names were not checked against git's rules: run calmer doctor.";
const SETTINGS = Object.freeze(["merge.style", "naming.key_pattern", "tracker.kind"]);
const LINE_BREAKS = /\s*\n+\s*/g;

function layersAfter(layers, scope, writes) {
  const here = layers.find((layer) => layerKind(layer) === scope) ?? { scope, set: {} };
  const set = { ...(here.set ?? {}) };
  for (const write of writes) {
    if (write.op === "set") set[write.key] = write.value;
    else delete set[write.key];
  }
  return [...layers.filter((layer) => layer !== here), { ...here, set }];
}

function linesOf(result) {
  if (result.template === null) return [];
  return [
    `Checked the ${result.kind} pattern:`,
    ...previewLines(result).map((line) => `  ${line.replace(LINE_BREAKS, " / ")}`),
    ...result.warnings.map((warning) => `warning: ${warning}`),
    ...result.problems.map((problem) => `problem: ${problem}`),
  ];
}

function refCheckOf(env, skipped) {
  const check = gitRefCheck((tool, args) => env.exec.run(tool, args));
  return (name) => {
    try {
      return check(name);
    } catch {
      skipped.add(name);
      return { ok: true, reason: null };
    }
  };
}

export function namingLines(env, state, writes) {
  const rows = rowsOf(state.registry);
  const layers = layersAfter(state.layers, state.scope, writes);
  const valueOf = (key) => (rows.has(key) ? layered(layers, rows.get(key)).value : undefined);
  const written = new Set(writes.filter((write) => write.op === "set").map((write) => write.key));
  const settingsChanged = SETTINGS.some((key) => written.has(key));
  const kinds = KINDS.filter((kind) => written.has(`naming.${kind}`) || (settingsChanged && optionOf(kind, valueOf(`naming.${kind}`)) === "custom"));
  const tracker = valueOf("tracker.kind");
  const skipped = new Set();
  const shared = { mergeStyle: valueOf("merge.style") ?? null, keyPattern: valueOf("naming.key_pattern"), keyRequired: tracker !== undefined && tracker !== "none", refCheck: refCheckOf(env, skipped) };
  const lines = kinds.flatMap((kind) => linesOf(checkNaming({ kind, stored: valueOf(`naming.${kind}`), ...shared })));
  return skipped.size === 0 ? lines : [...lines, GIT_NOT_RUN];
}
