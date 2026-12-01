export function hasOwnWork(git, cwd, branch) {
  const result = git.run(cwd, ["reflog", "show", "--format=%gs", `refs/heads/${branch}`, "--"]);
  return result.status === 0 && result.stdout.split("\n").some((line) => line.startsWith("commit"));
}

function contentInDefault(git, cwd, tip, defaultRef) {
  if (git.ok(cwd, ["merge-base", "--is-ancestor", tip, defaultRef])) return true;
  const merged = git.run(cwd, ["merge-tree", "--write-tree", defaultRef, tip]);
  const tree = git.text(cwd, ["rev-parse", `${defaultRef}^{tree}`]);
  return merged.status === 0 && tree !== null && merged.stdout.split("\n")[0].trim() === tree;
}

export async function mergedEvidence({ git, cwd, branch, tip, defaultRef, provider = null }) {
  const pull = typeof provider?.pullFor === "function" ? await provider.pullFor({ branch, tip }) : null;
  if (pull?.state === "enqueued") return { merged: false, via: "pr", reason: "its merge is enqueued and not done" };
  if (pull?.state === "merged" && pull.mergedHeadSha === tip) return { merged: true, via: "pr", reason: "the tip equals the merged head of its pull request" };
  if (defaultRef === null) return { merged: false, via: null, reason: "there is no origin default branch to compare with" };
  if (branch === null || !hasOwnWork(git, cwd, branch)) return { merged: false, via: null, reason: "the branch has no commit of its own that git can show" };
  if (contentInDefault(git, cwd, tip, defaultRef)) return { merged: true, via: "merge-tree", reason: `its content is already in ${defaultRef}` };
  return { merged: false, via: null, reason: `its content is not in ${defaultRef}` };
}
