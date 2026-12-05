import { existsSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readJson } from "./files.mjs";
import { REPO_URL } from "./versions.mjs";

const REQUIRED = ["test", "check", "mutate", "record", "merge", "openspec:check", "secrets:refresh", "validate:release", "evals", "e2e:clients", "e2e:live"];
const FILE_TOKEN = /(?:^|\s)((?:[\w.-]+\/)+[\w.-]+\.mjs)(?=\s|$)/g;
const SHIPPED_FOLDER = "plugins/calmer";
const NEVER_SHIPPED = ["tests", "evals", "e2e", "docs", "openspec", ".github"];
const HOMEPAGE = REPO_URL.replace(/\.git$/, "");
const METADATA = [
  ["repository", { type: "git", url: `git+${REPO_URL}` }],
  ["license", "MIT"],
  ["homepage", HOMEPAGE],
  ["bugs", { url: `${HOMEPAGE}/issues` }],
];

export function scriptProblems(root) {
  const read = readJson(root, "package.json");
  if (read.problem !== undefined) return [read.problem];
  const scripts = read.value.scripts ?? {};
  const missing = REQUIRED.filter((name) => !Object.hasOwn(scripts, name)).map((name) => `package.json has no ${name} script`);
  const dangling = Object.entries(scripts).flatMap(([name, command]) => [...String(command).matchAll(FILE_TOKEN)]
    .map((match) => match[1])
    .filter((file) => !existsSync(join(root, file)))
    .map((file) => `package.json script ${name} runs ${file}, which does not exist`));
  return [...missing, ...dangling];
}

export function packageFilesProblems(root) {
  const read = readJson(root, "package.json");
  if (read.problem !== undefined) return [read.problem];
  const files = read.value.files;
  if (!Array.isArray(files)) return ["package.json has no files list, so npm would pack tests, evals and fixtures"];
  const found = files.includes(SHIPPED_FOLDER) ? [] : [`package.json files must list ${SHIPPED_FOLDER}`];
  for (const entry of files) {
    if (NEVER_SHIPPED.some((folder) => entry === folder || entry.startsWith(`${folder}/`))) found.push(`package.json files lists ${entry}, which must not ship`);
  }
  return found;
}

export function packageMetadataProblems(root) {
  const read = readJson(root, "package.json");
  if (read.problem !== undefined) return [read.problem];
  return METADATA
    .filter(([field, wanted]) => !isDeepStrictEqual(read.value?.[field], wanted))
    .map(([field, wanted]) => `package.json ${field} must be ${JSON.stringify(wanted)}`);
}
