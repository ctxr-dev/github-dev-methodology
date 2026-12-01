import { existsSync } from "node:fs";
import { join } from "node:path";
import { readJson } from "./files.mjs";

const REQUIRED = ["test", "check", "mutate", "record", "merge", "openspec:check", "secrets:refresh", "validate:release", "evals"];
const FILE_TOKEN = /(?:^|\s)((?:[\w.-]+\/)+[\w.-]+\.mjs)(?=\s|$)/g;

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
