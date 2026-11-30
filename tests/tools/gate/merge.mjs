import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { bootstrapProblems } from "../dev/bootstrap.mjs";
import { loadBaseTooling } from "./base-tooling.mjs";
import { guarded, runMain } from "./cli.mjs";
import { EXIT, GateError } from "./errors.mjs";
import { git, hasObject, isAncestor, repoRoot, resolveCommit } from "./git.mjs";
import { OWNER_SENTENCE, ownerMergeHits, ownerMergePatterns } from "./owner-merge.mjs";
import { accountHome, repoStateDir } from "./state.mjs";
import { verdictWith } from "./verdict.mjs";

const USAGE = "usage: npm run merge -- <pull request number>";
const MAX_LISTED = 10;
const GH_BUFFER = 64 * 1024 * 1024;

export function runGh(args, cwd) {
  const result = spawnSync("gh", args, { cwd, encoding: "utf8", maxBuffer: GH_BUFFER });
  if (result.error) throw new GateError(`gh could not run: ${result.error.message}`);
  if (result.status !== 0) throw new GateError(`gh ${args.slice(0, 2).join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout;
}

const listed = (lines) => lines.slice(0, MAX_LISTED).map((line) => `  ${line}`).join("\n");

function fetchTips({ cwd, pr, view }) {
  const { baseRefName, headRefOid } = view;
  git(cwd, ["fetch", "-q", "origin", `+refs/heads/${baseRefName}:refs/remotes/origin/${baseRefName}`]);
  if (!hasObject(cwd, headRefOid)) git(cwd, ["fetch", "-q", "origin", `refs/pull/${pr}/head`]);
  if (!hasObject(cwd, headRefOid)) throw new GateError(`the head ${headRefOid.slice(0, 12)} of pull request ${pr} is not available locally`);
  return { base: resolveCommit(cwd, `refs/remotes/origin/${baseRefName}`), head: headRefOid };
}

const changedPaths = (cwd, base, head) => git(cwd, ["diff", "--name-only", "-z", "--no-renames", `${base}...${head}`]).stdout.split("\0").filter(Boolean);

async function prefixProblems({ tooling, cwd, base, head, branch }) {
  const file = join(tooling.dir, "tests", "tools", "openspec", "guards", "prefix.mjs");
  if (!existsSync(file)) return ["the base tip has no prefix guard"];
  try {
    const problems = await (await import(pathToFileURL(file).href)).check({ root: cwd, base, head, branch });
    return Array.isArray(problems) ? problems : ["the prefix guard returned no list of problems"];
  } catch (error) {
    return [`the prefix guard failed: ${error.message}`];
  }
}

export async function mergePullRequest({ cwd, pr, io, gh, bootstrapCheck }) {
  const setup = bootstrapCheck({ cwd, env: io.env });
  if (setup.length > 0) throw new GateError(`bootstrap:check fails:\n${listed(setup)}`);
  const view = JSON.parse(gh(["pr", "view", pr, "--json", "headRefOid,headRefName,baseRefName,files"], cwd));
  const { base, head } = fetchTips({ cwd, pr, view });
  const hits = ownerMergeHits(ownerMergePatterns(cwd, base), changedPaths(cwd, base, head));
  if (hits.length > 0) throw new GateError(`${OWNER_SENTENCE}:\n${listed(hits)}`, EXIT.ownerOnly);
  if (!isAncestor(cwd, base, head)) {
    throw new GateError("the base tip is not an ancestor of the head: update the branch from the base, then run npm run check again");
  }
  const tooling = await loadBaseTooling({ cwd, base });
  try {
    const verdict = verdictWith(tooling, { cwd, sha: head, state: repoStateDir(cwd, accountHome(io.env)) });
    if (!verdict.ok) throw new GateError(`no record covers the head:\n${listed(verdict.problems)}`);
    const problems = await prefixProblems({ tooling, cwd, base, head, branch: view.headRefName });
    if (problems.length > 0) throw new GateError(`the prefix guard refuses this diff:\n${listed(problems)}`);
    if (tooling.describeCommit(cwd, head).gateDigest !== tooling.describeCommit(cwd, base).gateDigest) {
      throw new GateError("this pull request changes what a green record means (gate tooling or scripts): the owner merges it", EXIT.ownerOnly);
    }
  } finally {
    tooling.cleanup();
  }
  io.out(gh(["pr", "merge", pr, "--squash", "--match-head-commit", head], cwd));
  return EXIT.ok;
}

async function execute(argv, io, { gh = runGh, bootstrapCheck = bootstrapProblems } = {}) {
  if (argv.length !== 1 || !/^\d+$/.test(argv[0])) {
    io.err(`${USAGE}\n`);
    return EXIT.usage;
  }
  return mergePullRequest({ cwd: repoRoot(io.cwd), pr: argv[0], io, gh, bootstrapCheck });
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
