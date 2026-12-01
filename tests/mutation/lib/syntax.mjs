import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";

const SCRIPT_EXTENSIONS = new Set([".mjs", ".js", ".cjs"]);

function scriptProblem(path, full) {
  const result = spawnSync(process.execPath, ["--check", full], { encoding: "utf8" });
  if (result.status === 0) return null;
  const lines = result.stderr.split("\n").map((line) => line.trim()).filter(Boolean);
  return `${path} no longer parses: ${lines.find((line) => /Error/.test(line)) ?? lines[0] ?? "no message"}`;
}

function jsonProblem(path, full) {
  try {
    JSON.parse(readFileSync(full, "utf8"));
    return null;
  } catch (error) {
    return `${path} is no longer valid JSON: ${error.message}`;
  }
}

export function syntaxProblems(dir, paths) {
  const problems = [];
  for (const path of paths) {
    const full = join(dir, path);
    if (!existsSync(full)) continue;
    const extension = extname(path);
    const problem = SCRIPT_EXTENSIONS.has(extension) ? scriptProblem(path, full) : extension === ".json" ? jsonProblem(path, full) : null;
    if (problem !== null) problems.push(problem);
  }
  return problems;
}
