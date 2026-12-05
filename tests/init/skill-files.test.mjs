import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { scanHarness } from "../../plugins/calmer/skills/calmer/scripts/core/harness-scan/scan.mjs";
import { loadTopics } from "../../plugins/calmer/skills/calmer/scripts/core/harness-scan/topics.mjs";
import { put, tmpDir } from "./lib/world.mjs";

const BRANCH_RULE = "Branch names use the form type/KEY-short-title.\n";

function pluginSkill(t) {
  const path = join(tmpDir(t), "SKILL.md");
  put(path, BRANCH_RULE);
  return path;
}

test("the SKILL.md of a plugin is scanned when the caller names it", (t) => {
  const skillFile = pluginSkill(t);
  const result = scanHarness({ account: tmpDir(t), repoRoot: null, skillFiles: [skillFile], topics: loadTopics() });
  assert.deepEqual(result.hits.map((hit) => [hit.topic, hit.path]), [["branch-names", skillFile]]);
});

test("the SKILL.md of a plugin that nobody names is not scanned", (t) => {
  pluginSkill(t);
  const result = scanHarness({ account: tmpDir(t), repoRoot: null, skillFiles: [], topics: loadTopics() });
  assert.deepEqual(result.hits, []);
  assert.deepEqual(result.files, []);
});
