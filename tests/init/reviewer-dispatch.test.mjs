import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { toolPathsFile } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { calmer } from "./lib/dispatch.mjs";
import { REPO, world } from "./lib/flow.mjs";
import { REVIEWS_ON } from "./lib/reviews.mjs";
import { put } from "./lib/world.mjs";

const fakeGh = (log) => `#!/bin/sh
echo "$*" >> "${log}"
case "$*" in
  "api users/dana-lead --jq .node_id") echo NODE_dana ;;
  "api orgs/acme/teams/security --jq .node_id") echo NODE_security ;;
  *) echo "Not Found" >&2; exit 1 ;;
esac
`;

function recordedGh(w) {
  const gh = join(w.account, "bin", "gh");
  const log = join(w.account, "gh.log");
  put(gh, fakeGh(log), 0o755);
  put(toolPathsFile(w.home), JSON.stringify({ gh }));
  return () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []);
}

test("through the dispatcher the recorded gh gives the node id that is stored with who, and a name it does not know is stored without one", async (t) => {
  const w = world(t, { identity: REPO });
  const calls = recordedGh(w);
  assert.equal((await calmer(w, ["init", "--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])])).exit, 0);
  assert.equal((await calmer(w, ["init", ...REVIEWS_ON])).exit, 0);
  const answers = w.answer(["Q4.2", "people"], ["Q4.4", undefined, "dana-lead, ghost"], ["Q4.6.1", "yes"], ["Q4.3", "team"], ["Q4.4", undefined, "acme/security"]);
  const result = await calmer(w, ["init", "--answers", answers]);
  assert.equal(result.exit, 0);
  assert.deepEqual(w.layer("repo").set["review.reviewers"], {
    "dana-lead": { kind: "human", who: "dana-lead", id: "NODE_dana", when: "always" },
    ghost: { kind: "human", who: "ghost", when: "always" },
    "acme/security": { kind: "team", who: "acme/security", id: "NODE_security", when: "always" },
  });
  assert.match(result.out, /reviewer "ghost" has no id, so it is unavailable/);
  assert.doesNotMatch(result.out, /reviewer "dana-lead" has no id/);
  assert.deepEqual(calls(), ["api users/dana-lead --jq .node_id", "api users/ghost --jq .node_id", "api orgs/acme/teams/security --jq .node_id"]);
});

test("through the dispatcher a refused reviewer answer runs nothing and writes nothing", async (t) => {
  const w = world(t, { identity: REPO });
  const calls = recordedGh(w);
  await calmer(w, ["init", "--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])]);
  await calmer(w, ["init", ...REVIEWS_ON]);
  const result = await calmer(w, ["init", "--answers", w.answer(["Q4.2", "people"], ["Q4.4", undefined, "acme/dana"]), "--json"]);
  assert.equal(result.exit, 2);
  assert.equal(JSON.parse(result.out).ok, false);
  assert.equal(w.layer("repo"), undefined);
  assert.deepEqual(calls(), []);
});
