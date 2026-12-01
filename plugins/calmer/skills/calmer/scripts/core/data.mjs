import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

export class FolderError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "FolderError";
    this.problems = problems;
  }
}

const KINDS = new Map([
  [".json", "whole"],
  [".jsonl", "lines"],
]);

function extensionOf(name) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot);
}

function listFiles(dir, prefix = "") {
  let found = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) found = found.concat(listFiles(dir, relative));
    else if (entry.isFile() && KINDS.has(extensionOf(entry.name))) found.push(relative);
  }
  return found.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function parse(text, where, problems) {
  try {
    return { value: JSON.parse(text) };
  } catch {
    problems.push(`${where}: not valid JSON`);
    return undefined;
  }
}

function check(schema, value, where, problems) {
  const found = schema(value, where);
  if (Array.isArray(found)) for (const problem of found) problems.push(`${where}: ${problem}`);
}

function readWhole(text, name, schema, entries, problems) {
  const parsed = parse(text, name, problems);
  if (parsed === undefined) return;
  check(schema, parsed.value, name, problems);
  entries.push({ file: name, value: parsed.value });
}

function readLines(text, name, schema, entries, problems) {
  text.split("\n").forEach((raw, index) => {
    if (raw.trim() === "") return;
    const where = `${name}:${index + 1}`;
    const parsed = parse(raw, where, problems);
    if (parsed === undefined) return;
    check(schema, parsed.value, where, problems);
    entries.push({ file: name, line: index + 1, value: parsed.value });
  });
}

function listOrThrow(dir) {
  try {
    return listFiles(dir);
  } catch {
    throw new FolderError([`${dir} cannot be read`]);
  }
}

export function loadFolder(dir, { schema = () => [], read = readFileSync, label = "" } = {}) {
  const hash = createHash("sha256");
  const entries = [];
  const problems = [];
  for (const relative of listOrThrow(dir)) {
    const bytes = Buffer.from(read(join(dir, relative)));
    hash.update(`${relative}\n${bytes.length}\n`);
    hash.update(bytes);
    const name = label === "" ? relative : `${label}/${relative}`;
    const reader = KINDS.get(extensionOf(relative)) === "whole" ? readWhole : readLines;
    reader(bytes.toString("utf8"), name, schema, entries, problems);
  }
  if (problems.length > 0) throw new FolderError(problems);
  return { entries, digest: hash.digest("hex") };
}

const ANNOTATIONS = new Set(["$schema", "$id", "title", "description", "integrity"]);
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const TYPES = {
  string: (value) => typeof value === "string",
  number: (value) => typeof value === "number" && Number.isFinite(value),
  integer: Number.isInteger,
  boolean: (value) => typeof value === "boolean",
  object: isObject,
  array: Array.isArray,
  null: (value) => value === null,
};
const TYPE_WORDS = { string: "a string", number: "a number", integer: "an integer", boolean: "a boolean", object: "an object", array: "an array", null: "null" };
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const FORMATS = { "date-time": (value) => DATE_TIME.test(value) && !Number.isNaN(Date.parse(value)) };

const named = (where) => (where === "" ? "the value" : where);
const member = (where, key) => (where === "" ? key : `${where}.${key}`);
const show = (value) => (typeof value === "string" ? value : JSON.stringify(value));
const when = (type, inner) => (value, where) => (TYPES[type](value) ? inner(value, where) : []);
const complaint = (test, text) => (value, where) => (test(value) ? [] : [`${named(where)} ${text}`]);

function listOf(keyword, rule) {
  if (!Array.isArray(rule)) throw new Error(`calmer: schema ${keyword} must be an array`);
  return rule;
}

function resolve(root, ref) {
  const parts = ref === "#" ? [] : ref.startsWith("#/") ? ref.slice(2).split("/") : null;
  let found = parts === null ? undefined : root;
  for (const part of parts ?? []) found = isObject(found) && Object.hasOwn(found, part) ? found[part] : undefined;
  if (!isObject(found)) throw new Error(`calmer: schema $ref "${ref}" does not resolve`);
  return found;
}

const KEYWORDS = {
  $defs: (rule, node, build) => {
    for (const sub of Object.values(rule)) build(sub);
    return () => [];
  },
  $ref: (rule, node, build, root) => {
    const target = resolve(root, rule);
    let compiled;
    return (value, where) => (compiled ??= build(target))(value, where);
  },
  type: (rule) => {
    const names = [].concat(rule);
    for (const name of names) if (!Object.hasOwn(TYPES, name)) throw new Error(`calmer: schema type "${name}" is not supported`);
    return complaint((value) => names.some((name) => TYPES[name](value)), `must be ${names.map((name) => TYPE_WORDS[name]).join(" or ")}`);
  },
  enum: (rule) => {
    const items = listOf("enum", rule);
    return complaint((value) => items.some((item) => isDeepStrictEqual(item, value)), `must be one of ${items.map(show).join(", ")}`);
  },
  const: (rule) => complaint((value) => isDeepStrictEqual(rule, value), `must be ${JSON.stringify(rule)}`),
  required: (rule) => {
    const keys = listOf("required", rule);
    return when("object", (value, where) => keys.filter((key) => !Object.hasOwn(value, key)).map((key) => `${member(where, key)} is missing`));
  },
  properties: (rule, node, build) => {
    const entries = Object.entries(rule).map(([key, sub]) => [key, build(sub)]);
    return when("object", (value, where) => entries.flatMap(([key, run]) => (Object.hasOwn(value, key) ? run(value[key], member(where, key)) : [])));
  },
  additionalProperties: (rule, node, build) => {
    const known = new Set(Object.keys(node.properties ?? {}));
    const unknown = (value) => Object.keys(value).filter((key) => !known.has(key));
    if (typeof rule === "boolean") return when("object", (value, where) => (rule ? [] : unknown(value).map((key) => `${member(where, key)} is not allowed`)));
    const each = build(rule);
    return when("object", (value, where) => unknown(value).flatMap((key) => each(value[key], member(where, key))));
  },
  items: (rule, node, build) => {
    const each = build(rule);
    return when("array", (value, where) => value.flatMap((item, index) => each(item, `${where}[${index}]`)));
  },
  minItems: (rule) => when("array", complaint((value) => value.length >= rule, `must hold at least ${rule} items`)),
  maxItems: (rule) => when("array", complaint((value) => value.length <= rule, `must hold at most ${rule} items`)),
  uniqueItems: (rule) => when("array", complaint((value) => !rule || value.every((item, index) => value.findIndex((other) => isDeepStrictEqual(item, other)) === index), "must not repeat an item")),
  minLength: (rule) => when("string", complaint((value) => value.length >= rule, `must have at least ${rule} characters`)),
  maxLength: (rule) => when("string", complaint((value) => value.length <= rule, `must have at most ${rule} characters`)),
  pattern: (rule) => when("string", complaint((value) => new RegExp(rule).test(value), `must match ${rule}`)),
  minimum: (rule) => when("number", complaint((value) => value >= rule, `must be at least ${rule}`)),
  maximum: (rule) => when("number", complaint((value) => value <= rule, `must be at most ${rule}`)),
  format: (rule) => {
    if (!Object.hasOwn(FORMATS, rule)) throw new Error(`calmer: schema format "${rule}" is not supported`);
    return when("string", complaint(FORMATS[rule], `must be a ${rule}`));
  },
  oneOf: (rule, node, build) => {
    const branches = listOf("oneOf", rule).map(build);
    return (value, where) => {
      const results = branches.map((run) => run(value, where));
      const matching = results.filter((problems) => problems.length === 0).length;
      if (matching === 1) return [];
      if (matching > 1) return [`${named(where)} matches more than one of ${branches.length} shapes`];
      return [`${named(where)} must match exactly one of ${branches.length} shapes (${results.flat().join("; ")})`];
    };
  },
};

function build(node, root) {
  if (!isObject(node)) throw new Error("calmer: a schema must be an object");
  const parts = Object.entries(node).filter(([keyword]) => !ANNOTATIONS.has(keyword)).map(([keyword, rule]) => {
    if (!Object.hasOwn(KEYWORDS, keyword)) throw new Error(`calmer: schema keyword "${keyword}" is not supported`);
    return KEYWORDS[keyword](rule, node, (sub) => build(sub, root), root);
  });
  return (value, where) => parts.flatMap((part) => part(value, where));
}

export function compileSchema(schema) {
  const run = build(schema, schema);
  return (value) => run(value, "");
}
