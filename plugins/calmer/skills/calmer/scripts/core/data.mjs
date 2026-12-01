import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
