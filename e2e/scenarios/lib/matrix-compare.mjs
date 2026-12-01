const OPPOSITE = Object.freeze({ allow: "deny", ask: "allow", deny: "allow" });

const ruleOf = (reason) => /^([a-z0-9-]+): /.exec(reason)?.[1] ?? null;

export function mismatchOf(row, actual) {
  const { decision, rule, reason: wanted, finds, absent, stricterDenyOk } = row.expect;
  const blocked = actual.decision !== "allow";
  const actualRule = blocked ? ruleOf(actual.reason) : null;
  const stricter = stricterDenyOk === true && actual.decision === "deny" && actualRule !== rule;
  const found = [];
  if (decision !== undefined && actual.decision !== decision && !stricter) found.push(`decision ${actual.decision}${actualRule === null ? "" : ` (${actualRule})`}, expected ${decision}`);
  if (blocked && rule !== undefined && actualRule !== rule && !stricter) found.push(`rule ${actualRule}, expected ${rule}`);
  if (blocked && wanted !== undefined && actual.reason !== wanted) found.push(`reason ${JSON.stringify(actual.reason)}`);
  if (blocked && finds !== undefined && actualRule !== finds) found.push(`rule ${actualRule}, expected ${finds}`);
  if (absent !== undefined && actualRule === absent) found.push(`${absent} fired`);
  return found.length === 0 ? null : found.join("; ");
}

export function flipped(row) {
  const { decision } = row.expect;
  return decision === undefined ? null : { ...row, expect: { ...row.expect, decision: OPPOSITE[decision], stricterDenyOk: false } };
}

export function summaryOf(results) {
  const parts = {};
  for (const { row, via, mismatch, actual } of results) {
    const entry = (parts[`${row.client} ${via} ${row.part}`] ??= { rows: 0, differ: 0, retried: 0 });
    entry.rows += 1;
    if (mismatch !== null) entry.differ += 1;
    if (actual.attempts > 1) entry.retried += 1;
  }
  return parts;
}

const CLASSES_SHOWN = 80;
const flat = (text) => String(text).replace(/\s+/g, " ").slice(0, 140);

export function classesOf(results) {
  const classes = new Map();
  for (const { row, via, call, actual, mismatch } of results.filter((result) => result.mismatch !== null)) {
    const key = `${row.client} ${via} ${row.part} ${row.id.split(" | ")[0]}: ${mismatch}`;
    const entry = classes.get(key) ?? { count: 0, example: `${flat(call)} -> ${actual.decision} ${flat(actual.reason)}` };
    entry.count += 1;
    classes.set(key, entry);
  }
  return [...classes.entries()].slice(0, CLASSES_SHOWN).map(([key, { count, example }]) => `${count} x ${flat(key)} || e.g. ${example}`);
}
