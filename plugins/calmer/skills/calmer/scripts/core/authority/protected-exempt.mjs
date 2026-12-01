import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLEARED_VARIABLES } from "../launcher-contract.mjs";
import { readInterpreter } from "./interpreters.mjs";
import { sameComponents, splitComponents } from "./path-glob.mjs";
import { effectiveSegment } from "./protected-view.mjs";

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOADER_VARIABLES = new Set(CLEARED_VARIABLES);
const NODE_NAME = /^node(js)?$/;
const ALLOWED_FLAG = "--no-warnings";
const CALMER_SCRIPT = "calmer.mjs";
const CALMER_COMMAND = "calmer";

export const realScriptPath = (context) => (typeof context.calmerScript === "string" && context.calmerScript !== "" ? context.calmerScript : join(SCRIPTS_DIR, "calmer.mjs"));

const isLoaderWord = (text) => LOADER_VARIABLES.has(text.slice(0, Math.max(text.indexOf("="), 0)));
const carriesLoaderWord = (call) => call.segments.some((segment) => segment.vars.some((variable) => LOADER_VARIABLES.has(variable.name)) || segment.words.some((word) => isLoaderWord(word.raw) || isLoaderWord(word.value)));
const runsCalmerCommand = (segment) => effectiveSegment(segment).name === CALMER_COMMAND;

function calmerScriptWord(segment) {
  const { name, words } = effectiveSegment(segment);
  if (name === null || !NODE_NAME.test(name)) return null;
  const read = readInterpreter(name, words.slice(1));
  if (read.script === null || read.evalText !== null || read.module !== null || read.testRunner) return null;
  if (read.script.value.split("/").pop() !== CALMER_SCRIPT) return null;
  return { script: read.script, flags: words.slice(1, words.indexOf(read.script)) };
}

function isRealScript(found, kit, realScript) {
  if (found.flags.some((word) => word.value !== ALLOWED_FLAG)) return false;
  const [target] = kit.resolveWhole(found.script);
  if (target?.kind !== "path" || target.alternatives.length !== 1 || target.alternatives[0].pattern) return false;
  return sameComponents(target.alternatives[0].components, kit.physical(splitComponents(realScript)));
}

export function findExemptions(units, kit, realScript) {
  const words = new Map();
  const copies = new Set();
  const exemptUnits = new Set();
  const loader = units.some((unit) => unit.call !== null && carriesLoaderWord(unit.call));
  for (const unit of units) {
    if (unit.call === null) continue;
    for (const segment of unit.call.segments) {
      const found = calmerScriptWord(segment);
      if (found === null) {
        if (loader && runsCalmerCommand(segment)) copies.add(segment);
        continue;
      }
      if (loader || !isRealScript(found, kit, realScript)) {
        copies.add(segment);
        continue;
      }
      words.set(segment, found.script);
      for (const other of units) if (other.parent === unit.id && other.kind === "script-text" && other.source === found.script.value) exemptUnits.add(other.id);
    }
  }
  return { words, copies, units: exemptUnits };
}
