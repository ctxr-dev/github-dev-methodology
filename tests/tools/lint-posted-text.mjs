import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { REPO_ROOT, SCRIPTS } from "../outcomes/lib/world.mjs";

const SKILL = join(REPO_ROOT, "plugins/calmer/skills/calmer");
const SAMPLE = { repoUrl: "https://github.com/o/r", mentions: [] };
const noSecretCheck = async () => {};

async function load(path) {
  return import(pathToFileURL(join(SCRIPTS, path)).href);
}

function templatesOf(root) {
  const dir = join(root, "plugins/calmer/skills/calmer/assets/posted");
  const found = [];
  for (const name of readdirSync(dir).filter((file) => file.endsWith(".json") && file !== "style.json").sort()) {
    const file = JSON.parse(readFileSync(join(dir, name), "utf8"));
    for (const template of file.templates ?? []) found.push({ file: name, ...template });
  }
  return found;
}

function descriptionTemplates(root) {
  const dir = join(root, "plugins/calmer/skills/calmer/assets/documents");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.startsWith("pr-description")).map((name) => ({ file: "documents/" + name, id: name, rules: "description", text: readFileSync(join(dir, name), "utf8"), sample: {} }));
}

export async function lintPostedText({ root = REPO_ROOT, assertSendable = noSecretCheck } = {}) {
  const { checkPostedText, postedRules, renderPosted } = await load("core/posted-text.mjs");
  const style = JSON.parse(readFileSync(join(root, "plugins/calmer/skills/calmer/assets/posted/style.json"), "utf8"));
  const problems = [];
  for (const template of [...templatesOf(root), ...descriptionTemplates(root)]) {
    let text;
    try {
      text = renderPosted(template.text, template.sample ?? {});
    } catch (error) {
      problems.push(template.file + " " + template.id + ": " + error.message);
      continue;
    }
    const found = await checkPostedText(text, postedRules(style, template.rules), { ...SAMPLE, assertSendable });
    for (const problem of found.problems) problems.push(template.file + " " + template.id + ": " + problem);
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const problems = await lintPostedText();
  for (const problem of problems) process.stderr.write(problem + "\n");
  process.exitCode = problems.length === 0 ? 0 : 1;
}
