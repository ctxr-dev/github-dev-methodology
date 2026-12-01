import { resolve } from "node:path";
import { BRANCH_PREFIX, PIN_PREFIX } from "./ref-writes.mjs";

const lines = (stdout) => String(stdout ?? "").split("\n").filter((line) => line !== "");

function pinOf(line) {
  const space = line.lastIndexOf(" ");
  return { ref: line.slice(0, space), value: line.slice(space + 1) };
}

export function gitRefFacts({ git, cwd, leaseState = () => null }) {
  return (dirs = []) => {
    const where = dirs.reduce((base, dir) => resolve(base, dir), cwd);
    const run = (args) => git(args, where);
    const first = (args) => {
      const done = run(args);
      return done.status === 0 ? lines(done.stdout)[0] ?? null : null;
    };
    const commitOf = (name) => (name.startsWith("-") ? null : first(["rev-parse", "--verify", "--quiet", `${name}^{commit}`]));
    return {
      tip: commitOf,
      resolve: commitOf,
      exists: (ref) => run(["rev-parse", "--verify", "--quiet", ref]).status === 0,
      pins: () => lines(run(["for-each-ref", "--format=%(refname) %(objectname)", PIN_PREFIX]).stdout).map(pinOf),
      isAncestor: (older, newer) => run(["merge-base", "--is-ancestor", older, newer]).status === 0,
      leaseState: (branch) => leaseState(branch, where),
      unpushed: (branch) => first(["rev-list", "--max-count=1", `${BRANCH_PREFIX}${branch}`, "--not", "--remotes"]) !== null,
      branches: () => lines(run(["for-each-ref", "--format=%(refname:strip=2)", BRANCH_PREFIX]).stdout),
    };
  };
}
