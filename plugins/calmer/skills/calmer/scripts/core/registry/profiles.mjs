import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { FolderError, loadFolder } from "../data.mjs";

export const BUILT_IN_PROFILES = Object.freeze(["branches-only", "flow", "scrum", "initiative-roadmap", "oss-tracking", "solo", "pr-only"]);
const FIELDS = Object.freeze(["id", "name", "levels", "optionalLevels", "acceptedDepths", "parents", "types", "sizes", "iteration", "milestones", "tracker", "uses", "flags", "inertReasons", "checklistPrimary", "subIssues", "statusFromVerdict", "keepMergedInReview"]);
const REQUIRED = Object.freeze(["id", "name", "levels", "optionalLevels", "acceptedDepths", "parents", "types", "sizes", "iteration", "milestones", "tracker", "uses", "flags", "inertReasons"]);
const ENUMS = Object.freeze({ tracker: ["none", "github", "other"], iteration: ["none", "projects-v2"], milestones: ["never", "optional-release"], subIssues: ["none", "optional", "required"] });
const SWITCHES = Object.freeze(["checklistPrimary", "statusFromVerdict", "keepMergedInReview"]);
const STATUS_NEEDS = Object.freeze(["change-host", "work-items"]);
const ID = /^[a-z][a-z0-9-]*$/;
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const strings = (value) => Array.isArray(value) && value.every((item) => typeof item === "string" && item !== "");
const integers = (value) => Array.isArray(value) && value.every((item) => Number.isInteger(item) && item > 0);
const whole = (value) => Number.isInteger(value) && value > 0;

export class ProfileError extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "ProfileError";
  }
}

function checkSizes(sizes, levels, where) {
  if (sizes === null) return levels.length === 0 ? [] : [`${where}: the field sizes may be null only when the profile has no levels`];
  if (!isObject(sizes)) return [`${where}: the field sizes must be an object or null`];
  const problems = [];
  const { children, weeks } = sizes;
  if (!isObject(children) || !["target", "warn", "fail"].every((name) => whole(children[name]))) problems.push(`${where}: sizes.children must hold target, warn and fail`);
  if (!isObject(weeks) || !["epic", "feature", "task"].every((name) => whole(weeks[name]))) problems.push(`${where}: sizes.weeks must hold epic, feature and task`);
  if (!whole(sizes.depthCap) || !whole(sizes.depthCapWithoutInitiative)) problems.push(`${where}: sizes must hold depthCap and depthCapWithoutInitiative`);
  return problems;
}

function checkLists(profile, where) {
  const problems = [];
  for (const field of ["levels", "optionalLevels", "types", "uses"]) if (!strings(profile[field])) problems.push(`${where}: the field ${field} must be an array of names`);
  if (!integers(profile.acceptedDepths)) problems.push(`${where}: the field acceptedDepths must be an array of whole numbers`);
  if (!isObject(profile.parents) || !Object.values(profile.parents).every(strings)) problems.push(`${where}: the field parents must map a level to the levels above it`);
  if (!isObject(profile.flags) || !Object.values(profile.flags).every((value) => typeof value === "boolean")) problems.push(`${where}: the field flags must map a key id to true or false`);
  if (!isObject(profile.inertReasons) || !Object.values(profile.inertReasons).every((value) => typeof value === "string")) problems.push(`${where}: the field inertReasons must map a category to a sentence`);
  return problems;
}

function checkSwitches(profile, where) {
  const problems = SWITCHES.filter((field) => field in profile && typeof profile[field] !== "boolean").map((field) => `${where}: the field ${field} must be true or false`);
  if (profile.keepMergedInReview === true && profile.statusFromVerdict !== true) problems.push(`${where}: the field keepMergedInReview needs statusFromVerdict`);
  if (profile.statusFromVerdict !== true || !strings(profile.uses)) return problems;
  return [...problems, ...STATUS_NEEDS.filter((name) => !profile.uses.includes(name)).map((name) => `${where}: the field statusFromVerdict needs ${name} in uses`)];
}

export function checkProfile(profile, where) {
  if (!isObject(profile)) return [`${where}: a profile must be an object`];
  const problems = Object.keys(profile).filter((field) => !FIELDS.includes(field)).map((field) => `${where}: unknown field ${field}`);
  for (const field of REQUIRED) if (!(field in profile)) problems.push(`${where}: the field ${field} is missing`);
  if (problems.length > 0) return problems;
  if (typeof profile.id !== "string" || !ID.test(profile.id)) problems.push(`${where}: the field id must be a lower-case name`);
  if (typeof profile.name !== "string" || profile.name === "") problems.push(`${where}: the field name must be a non-empty string`);
  for (const [field, allowed] of Object.entries(ENUMS)) if (field in profile && !allowed.includes(profile[field])) problems.push(`${where}: the field ${field} must be one of ${allowed.join(", ")}`);
  problems.push(...checkLists(profile, where), ...checkSwitches(profile, where));
  if (strings(profile.levels)) problems.push(...checkSizes(profile.sizes, profile.levels, where));
  return problems;
}

function schemaFor(matchFile) {
  return (value, where) => {
    const problems = checkProfile(value, where);
    if (matchFile && problems.length === 0 && where !== `${value.id}.json`) problems.push(`${where}: the id ${value.id} must equal the file name`);
    return problems;
  };
}

function readFolder(dir, { matchFile }) {
  try {
    return loadFolder(dir, { schema: schemaFor(matchFile) }).entries;
  } catch (error) {
    if (error instanceof FolderError) throw new ProfileError(`the profiles in ${dir} are invalid:\n${error.problems.join("\n")}`);
    throw error;
  }
}

export function loadProfiles(dir) {
  const profiles = new Map(readFolder(dir, { matchFile: true }).map(({ value }) => [value.id, Object.freeze(value)]));
  const missing = BUILT_IN_PROFILES.filter((id) => !profiles.has(id));
  const extra = [...profiles.keys()].filter((id) => !BUILT_IN_PROFILES.includes(id));
  if (missing.length > 0 || extra.length > 0) throw new ProfileError(`the built-in profiles must be exactly ${BUILT_IN_PROFILES.join(", ")} (missing: ${missing.join(", ") || "none"}; extra: ${extra.join(", ") || "none"})`);
  return profiles;
}

function customDirs(home) {
  const dirs = [{ dir: join(home, "profiles"), layer: "global" }];
  const orgs = join(home, "orgs");
  if (!existsSync(orgs)) return dirs;
  for (const host of readdirSync(orgs, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
    for (const owner of readdirSync(join(orgs, host.name), { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
      dirs.push({ dir: join(orgs, host.name, owner.name, "profiles"), layer: `org:${host.name}/${owner.name}` });
    }
  }
  return dirs;
}

export function loadCustomProfiles({ home, builtIn }) {
  const reserved = new Set([...BUILT_IN_PROFILES, ...builtIn.keys()]);
  const custom = new Map();
  for (const { dir, layer } of customDirs(home)) {
    if (!existsSync(dir)) continue;
    for (const { file, value } of readFolder(dir, { matchFile: false })) {
      if (reserved.has(value.id)) throw new ProfileError(`the custom profile in ${join(dir, file)} reuses the built-in profile id ${value.id}`);
      if (custom.has(value.id)) throw new ProfileError(`the custom profile id ${value.id} is defined twice: in ${custom.get(value.id).layer} and in ${layer}`);
      custom.set(value.id, Object.freeze({ ...value, layer }));
    }
  }
  return custom;
}
