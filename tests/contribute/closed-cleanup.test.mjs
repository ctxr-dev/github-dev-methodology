import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { closedWords } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/closed-contribution.mjs";
import { previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git, makeEnv, publish } from "../worktrees/lib/env.mjs";

const CLOSED_UNMERGED = { pullFor: async () => ({ state: "closed", mergedHeadSha: null }) };

test("C4: cleanup keeps the worktree of a pull request that the maintainers closed unmerged, and says that it is not merged", async (t) => {
  const env = makeEnv(t);
  const started = await work(env.kit(), { key: "ABC-1", branch: "fix/abc-1" });
  assert.equal(started.exit, 0, started.lines.join("\n"));
  const path = join(env.home, "worktrees/github.com/acme/widgets/fix-abc-1");
  writeFileSync(join(path, "answer.txt"), "42\n");
  git(path, "add", "-A");
  git(path, "commit", "-q", "-m", "fix(answer): return 42");
  publish(env.repo);
  const preview = await previewCleanup(env.kit(undefined, { evidence: CLOSED_UNMERGED }), { only: null });
  assert.deepEqual(preview.data.candidates, []);
  assert.match(preview.lines.join("\n"), /not merged/);
  assert.equal(existsSync(path), true);
});

test("C4: the closing text says that the folder stays and why, and does not promise that cleanup removes it", () => {
  assert.match(closedWords(), /The folder stays, and cleanup keeps it because the work was not merged\./);
  assert.doesNotMatch(closedWords(), /until you run cleanup/);
});
