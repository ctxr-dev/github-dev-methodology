import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { REPO_ROOT, SCRIPTS } from "../outcomes/lib/world.mjs";

const SKILL = join(REPO_ROOT, "plugins/calmer/skills/calmer");
const SAMPLE = { repoUrl: "https://github.com/o/r", mentions: [] };
const POSTED_FOLDER = "plugins/calmer/skills/calmer/assets/posted";
const noSecretCheck = async () => {};

async function load(path) {
  return import(pathToFileURL(join(SCRIPTS, path)).href);
}

const DESCRIPTION_FILE = "documents/pr-description.md";
const DESCRIPTION_SAMPLES = Object.freeze([
  { id: "(work key ABC-12)", values: { title: "Add the retry guard to the request layer", key: "ABC-12" } },
  { id: "(no work key)", values: { title: "Add the retry guard to the request layer" } },
]);

function descriptionTemplates(root) {
  const path = join(root, "plugins/calmer/skills/calmer/assets", DESCRIPTION_FILE);
  if (!existsSync(path)) return [];
  const text = readFileSync(path, "utf8");
  return DESCRIPTION_SAMPLES.map(({ id, values }) => ({ file: DESCRIPTION_FILE, id, rules: "description", text, sample: values, naming: true }));
}

export async function lintPostedText({ root = REPO_ROOT, assertSendable = noSecretCheck } = {}) {
  const { FolderError } = await load("core/data.mjs");
  const { checkPostedText, loadPostedData, postedRules, renderPosted } = await load("core/posted-text.mjs");
  const { render } = await load("core/naming/render.mjs");
  let posted;
  try {
    posted = loadPostedData(join(root, POSTED_FOLDER));
  } catch (error) {
    if (error instanceof FolderError) return error.problems;
    throw error;
  }
  const problems = [];
  for (const template of [...posted.templates, ...descriptionTemplates(root)]) {
    let text;
    try {
      text = template.naming ? render("body", template.text, template.sample) : renderPosted(template.text, template.sample ?? {});
    } catch (error) {
      problems.push(template.file + " " + template.id + ": " + error.message);
      continue;
    }
    const found = await checkPostedText(text, postedRules(posted.style, template.rules), { ...SAMPLE, assertSendable });
    for (const problem of found.problems) problems.push(template.file + " " + template.id + ": " + problem);
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const problems = await lintPostedText();
  for (const problem of problems) process.stderr.write(problem + "\n");
  process.exitCode = problems.length === 0 ? 0 : 1;
}
