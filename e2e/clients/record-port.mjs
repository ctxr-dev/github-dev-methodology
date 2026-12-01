import { repoRoot, resolveCommit } from "../../tests/tools/gate/git.mjs";
import { refuseDirtyTree, refuseInsideTest, refuseRunner, writeSection } from "../../tests/tools/gate/record.mjs";
import { accountHome, repoStateDir } from "../../tests/tools/gate/state.mjs";

export function recordPort({ cwd, env = process.env }) {
  const root = repoRoot(cwd);
  return {
    guard() {
      refuseRunner(env);
      refuseInsideTest(env);
      refuseDirtyTree(root);
    },
    write(section, entries) {
      const commit = resolveCommit(root, "HEAD");
      const state = repoStateDir(root, accountHome(env));
      return writeSection({ cwd: root, commit, state, section, entries, env });
    },
  };
}
