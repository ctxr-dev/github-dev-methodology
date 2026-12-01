import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { filterSessionText } from "../config/session-text.mjs";
import { EXCLUSIONS, MAX_FILES, MAX_FILE_BYTES, TEXT_EXTENSION, allowlist, isCredentialName } from "./allowlist.mjs";
import { loadTopics, topicsOfLine } from "./topics.mjs";

export function createReader() {
  return {
    stat(path) {
      let stat;
      try {
        stat = lstatSync(path);
      } catch {
        return { kind: "missing", size: 0 };
      }
      if (stat.isSymbolicLink()) return { kind: "link", size: 0 };
      if (stat.isDirectory()) return { kind: "folder", size: 0 };
      return stat.isFile() ? { kind: "file", size: stat.size, id: `${stat.dev}:${stat.ino}` } : { kind: "other", size: 0 };
    },
    list(folder) {
      try {
        return readdirSync(folder).sort();
      } catch {
        return [];
      }
    },
    text: (path) => readFileSync(path, "utf8"),
  };
}

function expand(item, reader) {
  if (item.kind === "file") return [item.path];
  const found = [];
  for (const name of reader.list(item.path)) {
    if (isCredentialName(name)) continue;
    const child = join(item.path, name);
    if (item.kind === "skills" && reader.stat(child).kind === "folder") found.push(join(child, "SKILL.md"));
    else if (TEXT_EXTENSION.test(name)) found.push(child);
  }
  return found;
}

function readable(path, reader, skipped, seen) {
  const stat = reader.stat(path);
  if (stat.kind === "missing") return false;
  if (stat.kind !== "file") skipped.push({ path, reason: stat.kind === "link" ? "link" : "not a file" });
  else if (stat.size > MAX_FILE_BYTES) skipped.push({ path, reason: "large" });
  else if (stat.id !== undefined && seen.has(stat.id)) return false;
  else {
    if (stat.id !== undefined) seen.add(stat.id);
    return true;
  }
  return false;
}

function textOf(path, reader, skipped) {
  try {
    const text = reader.text(path);
    if (!text.includes("\u0000")) return text;
    skipped.push({ path, reason: "not text" });
  } catch {
    skipped.push({ path, reason: "unreadable" });
  }
  return null;
}

export function scanHarness({ account, repoRoot = null, skillFiles = [], reader = createReader(), topics = loadTopics() }) {
  const paths = [...new Set(allowlist({ account, repoRoot, skillFiles }).flatMap((item) => expand(item, reader)))];
  const files = [];
  const skipped = [];
  const hits = [];
  const seen = new Set();
  for (const path of paths) {
    if (!readable(path, reader, skipped, seen)) continue;
    if (files.length >= MAX_FILES) {
      skipped.push({ path, reason: "limit" });
      continue;
    }
    const text = textOf(path, reader, skipped);
    if (text === null) continue;
    files.push(path);
    text.split("\n").forEach((line, index) => {
      const quote = filterSessionText(line);
      if (quote === "") return;
      for (const topic of topicsOfLine(topics, quote)) hits.push({ topic: topic.id, path, line: index + 1, quote });
    });
  }
  return { files, skipped, hits, exclusions: EXCLUSIONS };
}
