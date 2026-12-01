import { captureRepo, homeProblems, nameProblems, originRefProblems, readOrigin, repoProblems } from "../../../tests/helpers/footprint.mjs";

const BRANCH_REF = /^\.git\/(?:logs\/)?refs\/heads\/(.+): outside the footprint allowlist$/;
const BRANCH_CONFIG = /^\.git\/config: \[branch "(.+?)"\]/;

const isBranchOrParent = (path, branch) => path === branch || branch.startsWith(`${path}/`);

export function watchFootprint(world, repo) {
  const problems = [];
  const branches = [];
  const ofWorkBranch = (problem) => {
    const ref = BRANCH_REF.exec(problem)?.[1];
    if (ref !== undefined) return branches.some((branch) => isBranchOrParent(ref, branch));
    const configured = BRANCH_CONFIG.exec(problem)?.[1];
    return configured !== undefined && branches.includes(configured);
  };
  const calmer = (args, options = {}) => {
    const before = captureRepo(repo.dir);
    const result = world.calmer(args, { cwd: repo.dir, ...options });
    const found = repoProblems(before, captureRepo(repo.dir)).filter((problem) => !ofWorkBranch(problem));
    problems.push(...found.map((problem) => `calmer ${args.join(" ")}: ${problem}`));
    return result;
  };
  return { calmer, problems, allowBranch: (branch) => branches.push(branch) };
}

export function remoteProblems(world, repo, { localOnly = [] } = {}) {
  const origin = readOrigin(world.git, repo.bare);
  return {
    origin,
    refs: originRefProblems(origin.refs),
    names: nameProblems({ ...origin, requestLog: world.calls(), localOnly }),
    home: homeProblems(world.home),
  };
}
