import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const QUESTION_FILE = /^q\d.*\.json$/;
const read = (dir, name) => JSON.parse(readFileSync(join(dir, name), "utf8"));

export const copyDir = (assetsDir) => join(assetsDir, "registry", "copy");

export function loadCopy(assetsDir) {
  const dir = copyDir(assetsDir);
  const structure = read(dir, "structure.json");
  const texts = new Map();
  for (const file of readdirSync(dir).filter((name) => QUESTION_FILE.test(name)).sort()) {
    for (const [id, entry] of Object.entries(read(dir, file))) texts.set(id, entry);
  }
  const unstructured = [...texts.keys()].filter((id) => structure[id] === undefined);
  const untexted = Object.keys(structure).filter((id) => !texts.has(id));
  if (unstructured.length > 0 || untexted.length > 0) {
    throw new Error(`calmer: the init copy and its structure disagree (no structure for: ${unstructured.join(", ") || "none"}; no text for: ${untexted.join(", ") || "none"})`);
  }
  const questions = new Map(Object.keys(structure).map((id) => [id, Object.freeze({ id, ...texts.get(id), ...structure[id] })]));
  const menu = read(dir, "menu.json");
  return Object.freeze({ questions, menu, inheritId: menu.ids.inherit });
}
