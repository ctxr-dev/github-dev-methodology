const ORDER = Object.freeze(["mergeMethods", "deleteBranchOnMerge", "autoMerge", "requiredChecks", "issueTypes", "lockedLabels"]);
const NAMES = Object.freeze({ mergeMethods: "merge methods", deleteBranchOnMerge: "delete branch on merge", autoMerge: "auto-merge", requiredChecks: "required checks", issueTypes: "issue types", lockedLabels: "locked labels" });

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isList = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const listText = (values) => (values.length === 0 ? "none" : values.join(", "));
const switchText = (value) => (value ? "on" : "off");
const nameOf = (entry) => entry.split("|")[0];

function labelChange(before, after) {
  const was = new Map(before.map((entry) => [nameOf(entry), entry]));
  const now = new Map(after.map((entry) => [nameOf(entry), entry]));
  const removed = [...was.keys()].filter((name) => !now.has(name)).sort();
  const added = [...now.keys()].filter((name) => !was.has(name)).sort();
  const changed = [...now.keys()].filter((name) => was.has(name) && was.get(name) !== now.get(name)).sort();
  return [...removed.map((name) => `removed ${name}`), ...added.map((name) => `added ${name}`), ...changed.map((name) => `changed ${name}`)].join(", ");
}

function describeKey(key, before, after) {
  const label = NAMES[key];
  if (label === undefined) return `${key} changed`;
  if (typeof before === "boolean" && typeof after === "boolean") return `${label}: ${switchText(before)} -> ${switchText(after)}`;
  if (!isList(before) || !isList(after)) return `${label} changed`;
  if (key === "lockedLabels") return `${label}: ${labelChange(before, after)}`;
  return `${label}: ${listText(before)} -> ${listText(after)}`;
}

export function describeChange(stored, current) {
  if (!isObject(stored) || !isObject(current)) return "";
  const keys = [...ORDER, ...Object.keys(current).filter((key) => !ORDER.includes(key)).sort()];
  const shared = keys.filter((key) => Object.hasOwn(stored, key) && Object.hasOwn(current, key));
  return shared.filter((key) => !same(stored[key], current[key])).map((key) => describeKey(key, stored[key], current[key])).join("; ");
}
