import { existsSync } from "node:fs";
import { bootstrapProblems } from "../dev/bootstrap.mjs";
import { guarded } from "./cli.mjs";
import { EXIT, GateError } from "./errors.mjs";
import { describeCommit } from "./fingerprint.mjs";
import { git, hasObject, isAncestor } from "./git.mjs";
import { OWNER_SENTENCE, ownerMergeHits, ownerMergePatterns } from "./owner-merge.mjs";
import { accountHome, repoStateDir } from "./state.mjs";
import { verdictOf } from "./verdict.mjs";

const MAX_LISTED = 10;
const PREFIX_GUARD = new URL("../openspec/guards/prefix.mjs", import.meta.url);

const listed = (lines) => lines.slice(0, MAX_LISTED).map((line) => `  ${line}`).join("\n");

function fetchHead({ cwd, pr, head }) {
  if (!hasObject(cwd, head)) git(cwd, ["fetch", "-q", "origin", `refs/pull/${pr}/head`]);
  if (!hasObject(cwd, head)) throw new GateError(`the head ${head.slice(0, 12)} of pull request ${pr} is not available locally`);
}

const changedPaths = (cwd, base, head) => git(cwd, ["diff", "--name-only", "-z", "--no-renames", `${base}...${head}`]).stdout.split("\0").filter(Boolean);

async function prefixProblems({ cwd, base, head, branch }) {
  if (!existsSync(PREFIX_GUARD)) return ["the base tip has no prefix guard"];
  try {
    const problems = await (await import(PREFIX_GUARD.href)).check({ root: cwd, base, head, branch });
    return Array.isArray(problems) ? problems : ["the prefix guard returned no list of problems"];
  } catch (error) {
    return [`the prefix guard failed: ${error.message}`];
  }
}

async function execute(io, { cwd, pr, view, base, gh, bootstrapCheck = bootstrapProblems, readyOnly = false }) {
  const setup = bootstrapCheck({ cwd, env: io.env });
  if (setup.length > 0) throw new GateError(`bootstrap:check fails:\n${listed(setup)}`);
  if (view.isCrossRepository !== false) {
    throw new GateError(`pull request ${pr} comes from a fork and is merged by the owner`, EXIT.ownerOnly);
  }
  const head = view.headRefOid;
  fetchHead({ cwd, pr, head });
  const hits = ownerMergeHits(ownerMergePatterns(cwd, base), changedPaths(cwd, base, head));
  if (hits.length > 0) throw new GateError(`${OWNER_SENTENCE}:\n${listed(hits)}`, EXIT.ownerOnly);
  if (!isAncestor(cwd, base, head)) {
    throw new GateError("the base tip is not an ancestor of the head: update the branch from the base, then run npm run check again");
  }
  const verdict = verdictOf({ cwd, sha: head, state: repoStateDir(cwd, accountHome(io.env)) });
  if (!verdict.ok) throw new GateError(`no record covers the head:\n${listed(verdict.problems)}`);
  const problems = await prefixProblems({ cwd, base, head, branch: view.headRefName });
  if (problems.length > 0) throw new GateError(`the prefix guard refuses this diff:\n${listed(problems)}`);
  const gateMoved = describeCommit(cwd, head).gateDigest !== describeCommit(cwd, base).gateDigest;
  if (gateMoved) {
    throw new GateError("this pull request changes what a green record means (gate tooling or scripts): the owner merges it", EXIT.ownerOnly);
  }
  if (readyOnly) {
    io.out(`ready: pull request ${pr} at ${head} passes every check that the merge makes\n`);
    return EXIT.ok;
  }
  io.out(gh(["pr", "merge", pr, "--squash", "--match-head-commit", head], cwd));
  return EXIT.ok;
}

export const main = (argv, io, context) => guarded(io, () => execute(io, context));
