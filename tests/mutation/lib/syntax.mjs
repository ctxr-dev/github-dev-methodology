import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { parse as parseYaml } from "../../tools/secrets/readers/yaml-subset.mjs";

function commandProblem(path, command, args) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.status === 0) return null;
  const lines = String(result.stderr ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
  return `${path} no longer parses: ${result.error?.message ?? lines.find((line) => /Error/.test(line)) ?? lines[0] ?? "no message"}`;
}

const scriptProblem = (path, full) => commandProblem(path, process.execPath, ["--check", full]);
const shellProblem = (path, full) => commandProblem(path, "bash", ["-n", full]);

function textProblem(path, full, label, read) {
  try {
    read(readFileSync(full, "utf8"));
    return null;
  } catch (error) {
    return `${path} is no longer valid ${label}: ${error.message}`;
  }
}

const jsonProblem = (path, full) => textProblem(path, full, "JSON", JSON.parse);
const yamlProblem = (path, full) => textProblem(path, full, "YAML", parseYaml);

const CHECKS = new Map([
  [".mjs", scriptProblem],
  [".js", scriptProblem],
  [".cjs", scriptProblem],
  [".sh", shellProblem],
  [".json", jsonProblem],
  [".yml", yamlProblem],
  [".yaml", yamlProblem],
]);

export function syntaxProblems(dir, paths) {
  const problems = [];
  for (const path of paths) {
    const full = join(dir, path);
    const check = CHECKS.get(extname(path));
    if (check === undefined || !existsSync(full)) continue;
    const problem = check(path, full);
    if (problem !== null) problems.push(problem);
  }
  return problems;
}
