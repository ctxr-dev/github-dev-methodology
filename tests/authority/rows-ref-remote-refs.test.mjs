import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { loadGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { derivedNearMisses, matchRemoteRefForm } from "../../plugins/calmer/skills/calmer/scripts/core/authority/remote-refs.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ref.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const data = loadGuardData(join(SKILL_DIR, "assets/guard")).remoteRefs;
const TIP = "1".repeat(40);
const OTHER = "2".repeat(40);
const TRACKING_FORMS = ["update-ref-tracking", "fetch-refspec-tracking", "pull-refspec-tracking", "push-refspec-tracking"];

const everyBranchLeasedAndUnsaved = {
  refFacts: () => ({
    tip: () => TIP,
    resolve: () => OTHER,
    exists: () => false,
    pins: () => [],
    isAncestor: () => false,
    leaseState: () => "active",
    unpushed: () => true,
    branches: () => ["x"],
  }),
};

const judge = (words) => {
  const hits = unwrap(words.join(" "), {}).units.flatMap((unit) => rows.map((row) => row.match(unit, everyBranchLeasedAndUnsaved))).filter((hit) => hit !== null);
  return hits.find((hit) => hit.decision === "deny")?.decision ?? hits[0]?.decision ?? null;
};

const trackingPositives = () => data.forms.filter((form) => TRACKING_FORMS.includes(form.id)).flatMap((form) => form.positives);

test("the leased row never claims a write that the remote-ref row names", () => {
  assert.ok(trackingPositives().length >= 8);
  for (const words of trackingPositives()) {
    assert.ok(TRACKING_FORMS.includes(matchRemoteRefForm(words, data)), words.join(" "));
    assert.equal(judge(words), null, words.join(" "));
  }
});

test("the forms that the remote-ref data derives for refs/heads split into the leased forms and the stated limits", () => {
  const expected = {
    "git update-ref refs/heads/origin/x HEAD": "deny",
    "git update-ref -d refs/heads/origin/x": "deny",
    "git update-ref refs/heads/origin/x HEAD -m why": "deny",
    "git update-ref --no-deref refs/heads/origin/HEAD refs/heads/origin/main": "deny",
    "git fetch . HEAD:refs/heads/origin/x": null,
    "git fetch origin +refs/heads/main:refs/heads/origin/main": "deny",
    "git pull . HEAD:refs/heads/origin/x": null,
    "git pull origin main:refs/heads/origin/main": null,
    "git push . HEAD:refs/heads/origin/x": "deny",
    "git push . :refs/heads/origin/x": "deny",
    "git push --force . +HEAD:refs/heads/origin/x": "deny",
  };
  const derived = derivedNearMisses(data).map((words) => words.join(" "));
  assert.deepEqual([...derived].sort(), Object.keys(expected).sort());
  for (const text of derived) assert.equal(judge(text.split(" ")), expected[text], text);
});

test("the near misses of the remote-ref row that name a branch or a tag follow the leased row", () => {
  const expected = {
    "git update-ref refs/heads/feature HEAD": "deny",
    "git update-ref -d refs/heads/feature": "deny",
    "git update-ref refs/tags/v1 HEAD": null,
    "git fetch origin refs/heads/main:refs/heads/copy": null,
    "git push origin HEAD:refs/heads/feature": null,
    "git push . HEAD:refs/heads/x": "deny",
    "git pull --rebase origin main": null,
    "git fetch --all": null,
  };
  const listed = new Set(data.forms.flatMap((form) => form.nearMisses.map((words) => words.join(" "))));
  for (const text of Object.keys(expected)) assert.ok(listed.has(text), `${text} is no near miss of the data`);
  for (const [text, decision] of Object.entries(expected)) assert.equal(judge(text.split(" ")), decision, text);
});
