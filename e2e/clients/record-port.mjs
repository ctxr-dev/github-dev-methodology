import { GateError } from "../../tests/tools/gate/errors.mjs";
import { repoRoot, resolveCommit } from "../../tests/tools/gate/git.mjs";
import { refuseDirtyTree, refuseInsideTest, refuseRunner, writeSection } from "../../tests/tools/gate/record.mjs";
import { accountHome, repoStateDir } from "../../tests/tools/gate/state.mjs";

export function recordPort({ cwd, env = process.env }) {
  const root = repoRoot(cwd);
  let proven = null;
  return {
    guard() {
      refuseRunner(env);
      refuseInsideTest(env);
      refuseDirtyTree(root);
      proven = resolveCommit(root, "HEAD");
    },
    write(section, entries) {
      if (proven === null) throw new GateError("the record port writes a section only after its guard has cleared the commit that the run proves");
      const head = resolveCommit(root, "HEAD");
      if (head !== proven) throw new GateError(`HEAD moved from ${proven} to ${head} during the run: the run proved the first commit, not this one, so it writes nothing; run it again on the commit to record`);
      const state = repoStateDir(root, accountHome(env));
      return writeSection({ cwd: root, commit: proven, state, section, entries, env });
    },
  };
}
