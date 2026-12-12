import { directoryHits } from "./protected-dirs.mjs";
import { isFileTool } from "./file-tools.mjs";
import { findExemptions, realScriptPath } from "./protected-exempt.mjs";
import { carriesText, interpreterHits } from "./protected-interpreter.mjs";
import { createKit } from "./protected-kit.mjs";
import { groupedHits } from "./protected-call.mjs";
import { askHit, denyHit, mergeHits } from "./protected-reasons.mjs";
import { exactHits, segmentHits } from "./protected-segment.mjs";
import { buildView, isPlainWrapperUnit } from "./protected-view.mjs";
import { unwrap } from "./unwrap.mjs";

export { loadProtectedFacts } from "./protected-facts.mjs";
export { resolveTargets } from "./protected-resolve.mjs";

const NEVER_BY_FILE_TOOL = new Set(["sentinel", "switch-file"]);
const NOTHING = Object.freeze({ hits: [], exempt: false, exemptUnits: [] });

function shellText(call) {
  if (typeof call === "string") return call;
  if (call === null || typeof call !== "object" || call.tool === "mcp") return null;
  return call.tool === "shell" || (typeof call.text === "string" && call.path === undefined) ? (typeof call.text === "string" ? call.text : "") : null;
}

function unitHits(unit, exemptions, kit) {
  if (unit.call === null) return carriesText(unit) ? interpreterHits(unit, kit) : [];
  if (isPlainWrapperUnit(unit)) return [];
  const views = unit.call.segments.map((segment) => buildView(segment, kit, exemptions.words.get(segment) ?? null));
  const copies = unit.call.segments.filter((segment) => exemptions.copies.has(segment)).map(() => askHit("protected-any-verb", unit.id, ["calmer-home"]));
  return [
    ...copies,
    ...views.flatMap((view) => [...segmentHits(view, unit, kit.readers), ...directoryHits(view, unit, kit)]),
    ...exactHits(views, unit, kit.readers),
    ...groupedHits(views, unit.call, unit, kit.readers),
    ...(carriesText(unit) ? interpreterHits(unit, kit) : []),
  ];
}

function shellVerdict(text, context) {
  const kit = createKit(context);
  const { units } = unwrap(text, { cwd: context.cwd, ...context.ports });
  const exemptions = findExemptions(units, kit, realScriptPath(context));
  const skipped = new Set();
  const hits = [];
  for (const unit of units) {
    if (exemptions.units.has(unit.id) || skipped.has(unit.parent)) skipped.add(unit.id);
    else hits.push(...unitHits(unit, exemptions, kit));
  }
  return { hits: mergeHits(hits), exempt: skipped.size > 0 || exemptions.words.size > 0, exemptUnits: [...skipped] };
}

function fileVerdict(call, context) {
  const scope = call.scope === true;
  if ((!scope && !isFileTool(call.tool)) || typeof call.path !== "string" || call.path === "") return NOTHING;
  const kit = createKit(context);
  const [target] = kit.resolveWhole(scope ? { raw: call.path } : { raw: call.path, plain: true });
  if (target === undefined) return NOTHING;
  if (target.kind !== "path") return { ...NOTHING, hits: [askHit("write-argument-unresolved", 0)] };
  const found = [...kit.judge(target).filter((match) => match.how !== "ancestor"), ...(scope ? kit.reach(target) : [])];
  const hits = found.map((match) => (NEVER_BY_FILE_TOOL.has(match.id) ? denyHit("sentinel-file-tool", 0, [match.id]) : askHit("policy-files", 0, [match.id])));
  return { ...NOTHING, hits: mergeHits(hits) };
}

export function protectedVerdict(call, context) {
  const text = shellText(call);
  if (text !== null) return shellVerdict(text, context);
  return call !== null && typeof call === "object" && call.tool !== "mcp" ? fileVerdict(call, context) : NOTHING;
}
