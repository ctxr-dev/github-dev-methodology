import { accessSync, constants, existsSync, readFileSync, statSync } from "node:fs";
import { delimiter, join } from "node:path";
import { guarded, runMain } from "./cli.mjs";
import { EXIT } from "./errors.mjs";
import { packedTree } from "./matrix-pack.mjs";
import { accountHome } from "./state.mjs";
import { runScriptStep, tailOf } from "./steps.mjs";

const USAGE = "usage: node tests/tools/gate/matrix-leg.mjs [--packed] [--test-concurrency <n>]";

export const LEG_STEPS = [
  { name: "unit", script: "test", report: "junit", required: true },
  { name: "e2e", script: "e2e", report: "junit", required: true },
];
export const PACKED_STEP = { name: "packed-e2e", script: "e2e", report: "junit", required: true };
export const REQUIRED_TOOLS = ["node", "git", "gh", "ps"];

const isExecutable = (path) => {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

export function missingTools(names, path = "") {
  const folders = path.split(delimiter).filter(Boolean);
  return names.filter((name) => !folders.some((folder) => isExecutable(join(folder, name))));
}

export function accountProblems(info) {
  let home;
  try {
    home = info().homedir;
  } catch (error) {
    return [`no account entry with a home folder: ${error.message}`];
  }
  if (typeof home !== "string" || home === "") return ["the account entry has no home folder"];
  return existsSync(home) ? [] : [`the home folder ${home} of the account does not exist`];
}

const readScripts = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).scripts ?? {};
const defaultRun = ({ step, dir, env }) => runScriptStep({ step, dir, env, scripts: readScripts(dir) });
const stderrLog = (text) => process.stderr.write(text);

const withConcurrency = (step, testConcurrency) =>
  (step.script === "test" && testConcurrency !== undefined ? { ...step, args: [`--test-concurrency=${testConcurrency}`] } : step);

function execute(run, log, request) {
  const { entry, output } = run(request);
  if (entry.failed > 0 && output !== "") log(`${tailOf(output)}\n`);
  return entry;
}

function packedEntry({ run, log, dir, env, pack }) {
  try {
    const copy = pack({ dir, env });
    try {
      return execute(run, log, { step: PACKED_STEP, dir: copy.tree, env });
    } finally {
      copy.cleanup();
    }
  } catch (error) {
    return { name: PACKED_STEP.name, notRun: `the packed copy could not be made: ${error.message}` };
  }
}

export function runLeg({
  dir, env, packed, testConcurrency, run = defaultRun, pack = packedTree, log = stderrLog,
  requiredTools = REQUIRED_TOOLS, info = () => ({ homedir: accountHome(env) }),
}) {
  const problems = [
    ...missingTools(requiredTools, env.PATH ?? "").map((tool) => `${tool} is missing from the image`),
    ...accountProblems(info),
  ];
  const home = problems.length === 0 ? info().homedir : undefined;
  const stepEnv = home === undefined ? env : { ...env, GATE_ACCOUNT_HOME: home };
  const steps = LEG_STEPS.map((step) => execute(run, log, { step: withConcurrency(step, testConcurrency), dir, env: stepEnv }));
  if (packed) steps.push(packedEntry({ run, log, dir, env: stepEnv, pack }));
  return { node: process.versions.node, arch: process.arch, problems, steps };
}

function parse(argv) {
  const options = { packed: false, testConcurrency: undefined };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--packed") options.packed = true;
    else if (argv[index] === "--test-concurrency" && /^[1-9][0-9]*$/.test(argv[index + 1] ?? "")) {
      options.testConcurrency = Number(argv[index + 1]);
      index += 1;
    } else return null;
  }
  return options;
}

async function runCli(argv, io, { runLeg: leg = runLeg } = {}) {
  const options = parse(argv);
  if (options === null) {
    io.err(`${USAGE}\n`);
    return EXIT.usage;
  }
  const report = leg({ dir: io.cwd, env: io.env, ...options });
  io.out(`${JSON.stringify(report)}\n`);
  return report.problems.length > 0 ? EXIT.failed : EXIT.ok;
}

export const main = (argv, io, deps) => guarded(io, () => runCli(argv, io, deps));

await runMain(import.meta.url, main);
