import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { commandProblems, pathProblems } from "./claims.mjs";
import { textProblems } from "./lint.mjs";
import { quickReferenceProblems } from "./quick-reference.mjs";

const SKILL_FILE = "SKILL.md";
const REFERENCES = "references";
export const SKILL_MAX_LINES = 200;

const lineCount = (text) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

function referenceFiles(skillDir) {
  const dir = join(skillDir, REFERENCES);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith(".md")).sort().map((name) => `${REFERENCES}/${name}`);
}

function fileProblems({ skillDir, file, forms }) {
  const text = readFileSync(join(skillDir, file), "utf8");
  const bases = [join(skillDir, file, ".."), skillDir];
  return [...textProblems(text), ...commandProblems(text, forms), ...pathProblems(text, { bases, exists: existsSync })].map((problem) => `${file}: ${problem}`);
}

function skillProblems({ skillDir, everyday, maintenance, maxLines }) {
  const text = readFileSync(join(skillDir, SKILL_FILE), "utf8");
  const size = lineCount(text) > maxLines ? [`${SKILL_FILE} has ${lineCount(text)} lines, over the cap of ${maxLines}`] : [];
  return [...size, ...quickReferenceProblems(text, { everyday, maintenance }).map((problem) => `${SKILL_FILE}: ${problem}`)];
}

export function proseProblems({ skillDir, forms, everyday, maintenance, maxLines = SKILL_MAX_LINES }) {
  if (!existsSync(join(skillDir, SKILL_FILE))) return [`${SKILL_FILE} is missing`];
  const files = [SKILL_FILE, ...referenceFiles(skillDir)];
  return [...skillProblems({ skillDir, everyday, maintenance, maxLines }), ...files.flatMap((file) => fileProblems({ skillDir, file, forms }))];
}
