import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { EXIT } from "../core/output.mjs";

export const meta = { description: "check every release file of this repository", usage: "calmer validate release [--root <dir>]", surfaces: "none", needs: [], canary: { args: ["--root", "/nonexistent-canary-root"] } };

const CHECKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "validate-release");
const REPO_NAME = "@ctxr/calmer";

function rootOf(args) {
  const at = args.indexOf("--root");
  return at >= 0 ? args[at + 1] : process.cwd();
}

function isCalmerRepo(root) {
  try {
    return JSON.parse(readFileSync(join(root, "package.json"), "utf8")).name === REPO_NAME;
  } catch {
    return false;
  }
}

async function runCheck(check, root) {
  try {
    return { name: check.name, problems: await check.run(root) };
  } catch (error) {
    return { name: check.name, problems: [`threw ${error.message}`] };
  }
}

async function loadChecks() {
  const names = readdirSync(CHECKS_DIR).filter((name) => name.endsWith(".mjs")).sort();
  const modules = await Promise.all(names.map((name) => import(pathToFileURL(join(CHECKS_DIR, name)).href)));
  return modules.flatMap((loaded) => loaded.checks);
}

export async function run(args) {
  const root = rootOf(args);
  if (!isCalmerRepo(root)) return { exit: EXIT.usage, errors: [{ message: `${root} is not the ${REPO_NAME} repository` }] };
  const results = [];
  for (const check of await loadChecks()) results.push(await runCheck(check, root));
  const failed = results.filter((result) => result.problems.length > 0);
  const lines = results.map((result) => (result.problems.length === 0 ? `ok ${result.name}` : `FAIL ${result.name}: ${result.problems.join("; ")}`));
  if (failed.length > 0) return { exit: EXIT.error, lines, data: { checks: results.length, failed: failed.length }, errors: failed.map((result) => ({ message: `${result.name}: ${result.problems.join("; ")}` })) };
  return { exit: EXIT.ok, lines: [...lines, `validate release: ${results.length} checks ok`], data: { checks: results.length, failed: 0 } };
}
