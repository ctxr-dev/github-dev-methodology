import { OMP } from "./files.mjs";
import { RULES } from "./sinks.mjs";

const WORKER_RULE = RULES.find((rule) => rule.id === "worker");

export const OMP_SEAMS = Object.freeze([
  { match: (path) => path === "maskhost.js", exempt: ["worker"] },
]);

const exemptFrom = (path) => OMP_SEAMS.filter((seam) => seam.match(path)).flatMap((seam) => seam.exempt);

export function ompSinkViolations(files) {
  const problems = [];
  for (const [fullPath, source] of files) {
    if (!fullPath.startsWith(`${OMP}/`)) continue;
    const exempt = exemptFrom(fullPath.slice(OMP.length + 1));
    if (!exempt.includes(WORKER_RULE.id) && WORKER_RULE.test.test(source)) problems.push(`${fullPath} ${WORKER_RULE.say} outside its seam (${WORKER_RULE.id})`);
  }
  return problems.sort();
}
