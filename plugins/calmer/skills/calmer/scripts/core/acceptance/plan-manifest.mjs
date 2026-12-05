import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { clip } from "./finding.mjs";
import { BODY_CAP } from "./parse.mjs";
import { stripMarkers } from "./untrusted.mjs";

export const MAX_ITEMS = 1000;
const PLAN_ID = /^[a-z][a-z0-9-]{0,31}$/;
const KEY = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const PLACEHOLDER = /\{\{([A-Za-z][A-Za-z0-9_-]{0,31})\}\}/g;
const PROJECT_ADDRESS = /^https:\/\/[^/\s]+\/(orgs|users)\/([A-Za-z0-9_.-]{1,100})\/projects\/(\d{1,9})\/?$/;
const FIELD_NOUN = { fields: "field", project_fields: "project_fields entry" };

export class ManifestError extends Error {
  constructor(message) {
    super(message);
    this.name = "ManifestError";
  }
}

export const markerOf = (planId, key) => `<!-- plan=${planId}:${key} -->`;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const outside = (rel) => rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel);

function listOf(value, what) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string" || entry === "" || entry.length > 100)) throw new ManifestError(`${what} must be a list of short non-empty strings`);
  return [...new Set(value)];
}

function fieldsOf(value, where, key = "fields") {
  if (value === undefined || value === null) return new Map();
  if (!isObject(value)) throw new ManifestError(`${where}: ${key} must be an object`);
  const entries = Object.entries(value);
  if (entries.some(([name, entry]) => name.length > 60 || (typeof entry !== "string" && typeof entry !== "number"))) throw new ManifestError(`${where}: each ${FIELD_NOUN[key]} needs a short name and a text or number value`);
  return new Map(entries);
}

function projectOf(value) {
  if (value === undefined || value === null) return null;
  const match = typeof value === "string" ? PROJECT_ADDRESS.exec(value) : null;
  if (match === null) throw new ManifestError("project_url must be the address of a GitHub project, such as https://github.com/orgs/acme/projects/7");
  return Object.freeze({ org: match[1] === "orgs", owner: match[2], number: Number(match[3]), url: value });
}

function readInside(baseDir, file, where) {
  const base = realpathSync(baseDir);
  if (outside(relative(base, resolve(base, file)))) throw new ManifestError(`${where}: body_file "${clip(file, 60)}" is outside the manifest folder`);
  let real;
  try {
    real = realpathSync(resolve(base, file));
  } catch {
    throw new ManifestError(`${where}: body_file "${clip(file, 60)}" was not found`);
  }
  if (outside(relative(base, real))) throw new ManifestError(`${where}: body_file "${clip(file, 60)}" is outside the manifest folder`);
  const info = statSync(real);
  if (!info.isFile()) throw new ManifestError(`${where}: body_file "${clip(file, 60)}" is not a file`);
  if (info.size > BODY_CAP) throw new ManifestError(`${where}: body_file "${clip(file, 60)}" is longer than 64 KB`);
  return readFileSync(real, "utf8");
}

function bodyOf(entry, baseDir, where) {
  if (entry.body !== undefined && entry.body_file !== undefined) throw new ManifestError(`${where} has both body and body_file`);
  if (entry.body_file !== undefined) {
    if (typeof entry.body_file !== "string" || entry.body_file === "") throw new ManifestError(`${where}: body_file must be a path`);
    return readInside(baseDir, entry.body_file, where);
  }
  if (entry.body === undefined) return "";
  if (typeof entry.body !== "string" || Buffer.byteLength(entry.body) > BODY_CAP) throw new ManifestError(`${where}: body must be text under 64 KB`);
  return entry.body;
}

function itemOf(entry, index, baseDir) {
  const where = `item ${index + 1}`;
  if (!isObject(entry)) throw new ManifestError(`${where} must be an object`);
  if (typeof entry.key !== "string" || !KEY.test(entry.key)) throw new ManifestError(`${where}: key must be a letter, then letters, digits, _ or -, at most 32 characters`);
  if (typeof entry.title !== "string" || entry.title.trim() === "" || entry.title.length > 256 || /[\n\r]/.test(entry.title)) throw new ManifestError(`${where} (${entry.key}): title must be one line of 1 to 256 characters`);
  if (entry.type !== undefined && entry.type !== null && (typeof entry.type !== "string" || entry.type.length > 40)) throw new ManifestError(`${where} (${entry.key}): type must be a short name`);
  if (entry.parent !== undefined && entry.parent !== null && typeof entry.parent !== "string") throw new ManifestError(`${where} (${entry.key}): parent must be a key`);
  const label = `${where} (${entry.key})`;
  return Object.freeze({
    key: entry.key, title: entry.title.trim(), type: entry.type ?? null, parent: entry.parent ?? null,
    blockedBy: listOf(entry.blocked_by, `${label}: blocked_by`), labels: listOf(entry.labels, `${label}: labels`),
    fields: fieldsOf(entry.fields, label), projectFields: fieldsOf(entry.project_fields, label, "project_fields"), body: stripMarkers(bodyOf(entry, baseDir, label)),
  });
}

export const placeholdersOf = (text) => [...new Set([...text.matchAll(PLACEHOLDER)].map((match) => match[1]))];
export const edgesOf = (item) => [...new Set([...(item.parent === null ? [] : [item.parent]), ...item.blockedBy, ...placeholdersOf(item.body)])].filter((key) => key !== item.key);

export function parseManifest(text, baseDir) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ManifestError("the manifest is not valid JSON");
  }
  if (!isObject(raw)) throw new ManifestError("the manifest must be a JSON object");
  if (typeof raw.plan_id !== "string" || !PLAN_ID.test(raw.plan_id)) throw new ManifestError("plan_id must start with a lowercase letter and hold lowercase letters, digits or -, at most 32 characters");
  if (typeof raw.repo !== "string" || !REPO.test(raw.repo)) throw new ManifestError("repo must be owner/name");
  if (!Array.isArray(raw.items) || raw.items.length === 0 || raw.items.length > MAX_ITEMS) throw new ManifestError(`items must be a list of 1 to ${MAX_ITEMS} entries`);
  const items = raw.items.map((entry, index) => itemOf(entry, index, baseDir));
  const keys = new Set();
  for (const item of items) {
    if (keys.has(item.key)) throw new ManifestError(`key ${item.key} is used twice: plan keys are unique and never renumbered`);
    keys.add(item.key);
  }
  for (const item of items) {
    const named = [...(item.parent === null ? [] : [item.parent]), ...item.blockedBy, ...placeholdersOf(item.body)];
    if (named.includes(item.key)) throw new ManifestError(`${item.key} points at itself`);
    const unknown = named.find((key) => !keys.has(key));
    if (unknown !== undefined) throw new ManifestError(`${item.key} names ${clip(unknown, 40)}, which is not a key of this plan`);
  }
  const project = projectOf(raw.project_url);
  for (const item of items) if (project === null && item.projectFields.size > 0) throw new ManifestError(`${item.key}: project_fields needs project_url`);
  return Object.freeze({ planId: raw.plan_id, repo: raw.repo, release: typeof raw.release === "string" ? raw.release : null, project, items: Object.freeze(items) });
}

export function readManifest(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new ManifestError(`the manifest ${clip(file, 80)} could not be read`);
  }
  return parseManifest(text, resolve(file, ".."));
}

export function orderItems(items) {
  const waiting = new Map(items.map((item) => [item.key, new Set(edgesOf(item))]));
  const ordered = [];
  while (waiting.size > 0) {
    const ready = items.filter((item) => waiting.get(item.key)?.size === 0);
    if (ready.length === 0) throw new ManifestError(`the manifest has a cycle between: ${[...waiting.keys()].slice(0, 10).join(", ")}`);
    for (const item of ready) {
      ordered.push(item);
      waiting.delete(item.key);
    }
    for (const pending of waiting.values()) for (const item of ready) pending.delete(item.key);
  }
  return ordered;
}

export const renderBody = (item, numbers) => item.body.replace(PLACEHOLDER, (_, key) => `#${numbers.get(key)}`);
