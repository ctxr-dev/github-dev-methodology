import { isActive } from "../config/activation.mjs";
import { checkNaming, gitRefCheck } from "../naming/check.mjs";
import { KINDS } from "../naming/tokens.mjs";
import { layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";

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

const repoLayerOf = (layers) => layers.find((layer) => String(layer.scope).startsWith("repo"));

export function doctorChecks(ports) {
  if (ports.home === null) return [];
  const rows = rowsOf(ports.registry);
  const { layers } = ports.layersRead;
  if (!isActive(repoLayerOf(layers))) return [];
  const valueOf = (key) => layered(layers, rows.get(key)).value;
  const naming = Object.fromEntries(KINDS.map((kind) => [kind, valueOf(`naming.${kind}`)]));
  const mergeStyle = rows.has("merge.style") ? valueOf("merge.style") : null;
  const keyPattern = rows.has("naming.key_pattern") ? valueOf("naming.key_pattern") : undefined;
  const keyRequired = rows.has("tracker.kind") && valueOf("tracker.kind") !== "none";
  const refCheck = gitRefCheck((tool, args) => ports.exec.run(tool, args));
  return namingChecks({ naming, mergeStyle, keyRequired, ...(keyPattern === undefined ? {} : { keyPattern }) }, { refCheck });
}
