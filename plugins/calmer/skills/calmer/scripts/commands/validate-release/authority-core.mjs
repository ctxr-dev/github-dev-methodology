import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileSchema } from "../../core/data.mjs";
import { loadSinks } from "../../core/fs-atomic.mjs";
import { checkGuardData, loadGuardData } from "../../core/authority/guard-data.mjs";
import { RECORD_KIND } from "../../core/authority/git-config-record.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const LOCK_KEYS = ["permissions.commit", "permissions.push", "permissions.pr", "permissions.merge", "permissions.auto_merge"];
const THREAD_KEY = "permissions.resolve_person_threads";
const ROW_FIELDS = ["id", "type", "layers", "default", "requires", "since", "category", "profile_derived", "per_reviewer", "yield", "copy"];

function guardProblems(root) {
  try {
    return checkGuardData(loadGuardData(join(root, SKILL, "assets/guard")));
  } catch (error) {
    return [error.message];
  }
}

function rowProblems(row) {
  const missing = ROW_FIELDS.filter((field) => !(field in row)).map((field) => row.id + " lacks the field " + field);
  if (missing.length > 0) return missing;
  const check = compileSchema(typeof row.type === "string" ? { type: row.type } : row.type);
  const problems = check(row.default).map((text) => row.id + " default: " + text);
  if (LOCK_KEYS.includes(row.id) && row.default !== "ask") problems.push(row.id + " must default to ask");
  if (LOCK_KEYS.includes(row.id) && check("always").length === 0) problems.push(row.id + " accepts the value always");
  return problems;
}

function registryProblems(root) {
  let rows;
  try {
    rows = JSON.parse(readFileSync(join(root, SKILL, "assets/registry/permissions.json"), "utf8"));
  } catch (error) {
    return ["permissions.json cannot be read: " + error.message];
  }
  const ids = rows.map((entry) => entry.id);
  const problems = [...LOCK_KEYS, THREAD_KEY].filter((id) => !ids.includes(id)).map((id) => "permissions.json lacks the key " + id);
  for (const id of ids.filter((id, at) => ids.indexOf(id) !== at)) problems.push("permissions.json lists " + id + " twice");
  return [...problems, ...rows.flatMap(rowProblems)];
}

function sinkProblems(root) {
  try {
    const kind = loadSinks(join(root, SKILL, "assets/sinks")).kinds.get(RECORD_KIND);
    if (kind === undefined) return ["no sink file maps the kind " + RECORD_KIND];
    return kind.mode === "machine" && kind.fields?.["files[]"] === "path" ? [] : ["the kind " + RECORD_KIND + " must be a machine file with files[] as paths"];
  } catch (error) {
    return [error.message];
  }
}

export const checks = [
  { name: "authority-core guard data", run: (root) => guardProblems(root) },
  { name: "authority-core registry file", run: (root) => registryProblems(root) },
  { name: "authority-core sink file", run: (root) => sinkProblems(root) },
];
