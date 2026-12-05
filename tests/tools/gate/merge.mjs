import { spawnSync } from "node:child_process";
import { runFromBase } from "./base-tooling.mjs";
import { guarded, runMain } from "./cli.mjs";
import { EXIT, GateError } from "./errors.mjs";
import { git, repoRoot, resolveCommit } from "./git.mjs";

const USAGE = "usage: npm run merge -- <pull request number>";
const READY_USAGE = "usage: npm run merge-ready -- <pull request number>";
const VIEW_FIELDS = "headRefOid,headRefName,baseRefName,isCrossRepository";
const GH_BUFFER = 64 * 1024 * 1024;

function runGh(args, cwd) {
  const result = spawnSync("gh", args, { cwd, encoding: "utf8", maxBuffer: GH_BUFFER });
  if (result.error) throw new GateError(`gh could not run: ${result.error.message}`);
  if (result.status !== 0) throw new GateError(`gh ${args.slice(0, 2).join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout;
}

async function execute(argv, io, { gh = runGh, bootstrapCheck, readyOnly = false } = {}) {
  if (argv.length !== 1 || !/^\d+$/.test(argv[0])) {
    io.err(`${readyOnly ? READY_USAGE : USAGE}\n`);
    return EXIT.usage;
  }
  const [pr] = argv;
  const cwd = repoRoot(io.cwd);
  const view = JSON.parse(gh(["pr", "view", pr, "--json", VIEW_FIELDS], cwd));
  const { baseRefName } = view;
  git(cwd, ["fetch", "-q", "origin", `+refs/heads/${baseRefName}:refs/remotes/origin/${baseRefName}`]);
  const base = resolveCommit(cwd, `refs/remotes/origin/${baseRefName}`);
  return runFromBase({ cwd, base, entry: "merge-run.mjs", argv, io, context: { cwd, pr, view, base, gh, bootstrapCheck, readyOnly } });
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
