import {
  appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

const [configPath, , change] = process.argv.slice(2);
const config = JSON.parse(readFileSync(configPath, "utf8"));
const root = process.cwd();

function parseDelta(text) {
  const sections = {};
  let section;
  let block;
  for (const line of text.split("\n")) {
    const header = line.match(/^## (ADDED|MODIFIED|REMOVED) Requirements\s*$/);
    if (header) {
      section = header[1];
      sections[section] = [];
      block = undefined;
    } else if (/^## /.test(line)) {
      section = undefined;
    } else if (section && /^### Requirement: /.test(line)) {
      block = [line];
      sections[section].push(block);
    } else if (section && block) {
      block.push(line);
    }
  }
  const named = (blocks) => (blocks ?? []).map((lines) => ({
    name: lines[0].slice("### Requirement: ".length).trim(),
    raw: lines.join("\n").trimEnd(),
  }));
  return {
    purpose: text.match(/^## Purpose\n+([^\n]+)/m)?.[1],
    added: named(sections.ADDED),
    modified: named(sections.MODIFIED),
    removed: named(sections.REMOVED).map((entry) => entry.name),
  };
}

function parseMain(text) {
  const [head, ...rest] = text.split(/^(?=### Requirement: )/m);
  const blocks = rest.map((chunk) => ({
    name: chunk.split("\n")[0].slice("### Requirement: ".length).trim(),
    raw: chunk.trimEnd(),
  }));
  return { head, blocks };
}

function capabilities(changeDir) {
  const specsDir = join(changeDir, "specs");
  const found = [];
  const walk = (dir, segments) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name), [...segments, entry.name]);
      else if (entry.name === "spec.md" && segments.length > 0) found.push(segments.join("/"));
    }
  };
  if (existsSync(specsDir)) walk(specsDir, []);
  return found.sort();
}

function mutateBlock(raw) {
  const [first, ...others] = raw.split("\n");
  return [first, `${others[0]} (changed by the fake)`, ...others.slice(1)].join("\n");
}

function applyDelta(capability, changeDir) {
  const delta = parseDelta(readFileSync(join(changeDir, "specs", capability, "spec.md"), "utf8"));
  const mainPath = join(root, "openspec", "specs", capability, "spec.md");
  const main = existsSync(mainPath)
    ? parseMain(readFileSync(mainPath, "utf8"))
    : { head: `# ${capability} Specification\n\n## Purpose\n${delta.purpose ?? "Fixture purpose."}\n\n## Requirements\n\n`, blocks: [] };
  let blocks = main.blocks;
  const removed = config.mode === "keep-removed" ? [] : delta.removed;
  blocks = blocks.filter((block) => !removed.includes(block.name));
  for (const block of delta.modified) blocks = blocks.map((old) => (old.name === block.name ? block : old));
  blocks = [...blocks, ...delta.added];
  if (config.mode === "corrupt" && blocks.length > 0) blocks[0] = { ...blocks[0], raw: mutateBlock(blocks[0].raw) };
  mkdirSync(dirname(mainPath), { recursive: true });
  writeFileSync(mainPath, `${main.head}${blocks.map((block) => block.raw).join("\n\n")}\n`);
}

function archive(change) {
  const changeDir = join(root, "openspec", "changes", change);
  if (config.mode === "fail") {
    console.error("Aborted. No files were changed.");
    process.exit(1);
  }
  if (config.mode !== "skip-specs") for (const capability of capabilities(changeDir)) applyDelta(capability, changeDir);
  if (config.mode === "fail-midway") {
    console.error("Error: could not move the change folder");
    process.exit(1);
  }
  if (config.mode === "no-move") {
    console.log("Specs updated successfully.");
    return;
  }
  const archivedAs = `${config.date}-${change}`;
  const target = join(root, "openspec", "changes", "archive", archivedAs);
  mkdirSync(dirname(target), { recursive: true });
  renameSync(changeDir, target);
  if (config.mode === "touch-delta") {
    for (const capability of capabilities(target)) appendFileSync(join(target, "specs", capability, "spec.md"), "\nextra\n");
  }
  if (config.breakGit) rmSync(join(root, ".git", "HEAD"));
  console.log(`Change '${change}' archived as '${archivedAs}'.`);
}

archive(change);
