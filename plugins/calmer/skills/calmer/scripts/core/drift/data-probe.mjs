import { patternDataStatus } from "../secrets/status.mjs";

const SOURCE = "secrets-patterns";
const notChecked = (detail) => ({ status: "unknown", detail });

export function runData(row, { dataDir, now, read } = {}) {
  if (row.data?.source !== SOURCE || dataDir === undefined) return notChecked("the pattern data cannot be found here");
  let found;
  try {
    found = patternDataStatus({ dir: dataDir, now: Date.parse(now), ...(read === undefined ? {} : { read }) });
  } catch {
    return notChecked("the pattern data could not be read");
  }
  if (!found.ok) return { status: "broken", cause: "changed", detail: found.problems.join("; ") };
  if (found.warnings.length === 0) return { status: "ok" };
  return { status: "warn", cause: "stale", loud: found.warnings.some((warning) => warning.level === "loud"), detail: found.warnings.map((warning) => warning.message).join(" ") };
}
