import { readJson, readText } from "./files.mjs";

const RUNBOOK = "docs/dev/release.md";
const NPM_RUN = /\bnpm run ([\w:-]+)/g;

export function runbookScriptProblems(root) {
  const text = readText(root, RUNBOOK);
  if (text === null) return [`${RUNBOOK} is missing`];
  const read = readJson(root, "package.json");
  if (read.problem !== undefined) return [read.problem];
  const scripts = read.value.scripts ?? {};
  const named = new Set([...text.matchAll(NPM_RUN)].map((match) => match[1]));
  return [...named]
    .filter((name) => !Object.hasOwn(scripts, name))
    .map((name) => `${RUNBOOK} runs npm run ${name}, and package.json has no ${name} script`);
}
