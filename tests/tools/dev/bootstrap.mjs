import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PS_CANDIDATES, UNKNOWN_CLIENT, clientAncestor, findOnPath, firstRecordPs, isExecutable } from "../gate/client-ancestor.mjs";
import { guarded, runMain } from "../gate/cli.mjs";
import { EXIT, GateError } from "../gate/errors.mjs";
import { git } from "../gate/git.mjs";
import { accountHome, calmerHome, repoStateDir } from "../gate/state.mjs";
import { MIN_NODE, nodeAtLeast } from "../gate/verify.mjs";

export const DEV_COMMAND = "npm run dev:bootstrap";
const TOOLS = ["git", "gh"];
const DEV_TOOLS = ["openspec", "skills"];
const USAGE = "usage: node tests/tools/dev/bootstrap.mjs [--check]";

const asJson = (value) => `${JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`;

function refuseUnderClient(client) {
  const reason = client === UNKNOWN_CLIENT ? "the process ancestry could not be read, so a client cannot be ruled out" : `it runs under ${client}`;
  throw new GateError(`dev:bootstrap refuses to run: ${reason}. Run it in your own terminal: ${DEV_COMMAND}`, EXIT.ownerOnly);
}

function writeNew(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function recordNodePath(path, execPath) {
  if (existsSync(path)) return "kept";
  writeNew(path, `${realpathSync(execPath)}\n`);
  return "wrote";
}

function recordToolPaths(path, found) {
  if (!existsSync(path)) {
    writeNew(path, asJson(found));
    return "wrote";
  }
  let current;
  try {
    current = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new GateError(`${path} is not valid JSON`);
  }
  const added = Object.keys(found).filter((key) => current[key] === undefined);
  if (added.length === 0) return "kept";
  writeFileSync(path, asJson({ ...found, ...current }));
  return `added ${added.join(", ")} to`;
}

export function bootstrapRecords({ env, ps, execPath = process.execPath }) {
  const found = { ps };
  const missing = [];
  for (const tool of TOOLS) {
    const path = findOnPath(tool, env.PATH ?? "");
    if (path === null) missing.push(tool);
    else found[tool] = path;
  }
  if (missing.length > 0) throw new GateError(`these tools are not on PATH: ${missing.join(", ")}`);
  const state = join(calmerHome(accountHome(env)), "state");
  const nodePath = join(state, "node-path");
  const toolPaths = join(state, "tool-paths");
  return [`${recordNodePath(nodePath, execPath)} ${nodePath}`, `${recordToolPaths(toolPaths, found)} ${toolPaths}`];
}

export const installCommand = (tool, dir) => (
  `mkdir -p ${dir} && cp tests/tools/${tool}/package.json tests/tools/${tool}/package-lock.json ${dir}/ && npm ci --ignore-scripts --prefix ${dir}`
);

export function bootstrapProblems({ cwd, env = process.env, nodeVersion = process.versions.node }) {
  const problems = [];
  const hooksPath = git(cwd, ["config", "--get", "core.hooksPath"], { allowFailure: true }).stdout.trim();
  if (hooksPath === "" || resolve(cwd, hooksPath) !== join(cwd, ".githooks")) problems.push("core.hooksPath is not .githooks: run npm install, which sets it");
  if (!isExecutable(join(cwd, ".githooks", "pre-push"))) problems.push(".githooks/pre-push is not executable");
  if (!nodeAtLeast(nodeVersion)) problems.push(`Node ${nodeVersion} is below ${MIN_NODE}`);
  const tools = join(repoStateDir(cwd, accountHome(env)), "tools");
  for (const tool of DEV_TOOLS.filter((name) => existsSync(join(cwd, "tests", "tools", name, "package-lock.json")))) {
    const dir = join(tools, tool);
    if (!isExecutable(join(dir, "node_modules", ".bin", tool))) problems.push(`${tool} is not the copy installed from the lockfile: ${installCommand(tool, dir)}`);
  }
  return problems;
}

async function execute(argv, io, deps = {}) {
  if (argv.length === 1 && argv[0] === "--check") {
    const problems = bootstrapProblems({ cwd: io.cwd, env: io.env, nodeVersion: deps.nodeVersion });
    for (const problem of problems) io.err(`${problem}\n`);
    return problems.length === 0 ? EXIT.ok : EXIT.failed;
  }
  if (argv.length > 0) {
    io.err(`${USAGE}\n`);
    return EXIT.usage;
  }
  const ps = "ps" in deps ? deps.ps : firstRecordPs();
  if (ps === null) throw new GateError(`ps was not found at ${PS_CANDIDATES.join(" or ")}: a client cannot be ruled out`);
  const client = (deps.ancestor ?? clientAncestor)({ ps });
  if (client !== null) refuseUnderClient(client);
  for (const line of bootstrapRecords({ env: io.env, ps })) io.out(`${line}\n`);
  return EXIT.ok;
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
