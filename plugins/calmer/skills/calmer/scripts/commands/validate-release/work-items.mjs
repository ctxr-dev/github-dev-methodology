import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadSinks } from "../../core/fs-atomic.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const COMMANDS = ["plan", "validate"];

function sinkProblems(root) {
  try {
    const { kinds } = loadSinks(join(root, SKILL, "assets/sinks"));
    return kinds.has("plan-ledger") ? [] : ["no sink file maps the kind plan-ledger"];
  } catch (error) {
    return [`the sink files do not load: ${error.message}`];
  }
}

function documentProblems(root) {
  const dir = join(root, SKILL, "assets/documents/work-items");
  if (!existsSync(dir)) return ["assets/documents/work-items is missing"];
  const files = readdirSync(dir).filter((name) => name.endsWith(".graphql"));
  const unbalanced = files.filter((name) => {
    const text = readFileSync(join(dir, name), "utf8");
    return text.split("{").length !== text.split("}").length || text.split("(").length !== text.split(")").length;
  });
  return [...(files.length === 0 ? ["assets/documents/work-items holds no document"] : []), ...unbalanced.map((name) => `${name} has unbalanced braces`)];
}

async function commandProblems(root) {
  const problems = [];
  for (const name of COMMANDS) {
    const file = join(root, SKILL, "scripts/commands", `${name}.mjs`);
    if (!existsSync(file)) {
      problems.push(`commands/${name}.mjs is missing`);
      continue;
    }
    const loaded = await import(pathToFileURL(file).href);
    if (typeof loaded.run !== "function" || loaded.meta?.canary === undefined) problems.push(`commands/${name}.mjs lacks run or a canary fixture`);
  }
  return problems;
}

export const checks = [
  { name: "work-items sink kind", run: async (root) => sinkProblems(root) },
  { name: "work-items documents", run: async (root) => documentProblems(root) },
  { name: "work-items commands", run: commandProblems },
];
