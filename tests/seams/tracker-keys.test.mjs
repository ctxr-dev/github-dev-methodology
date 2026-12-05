import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { SKILL_DIR } from "./lib/tmp.mjs";

const { rows } = loadRegistry(join(SKILL_DIR, "assets/registry"));
const ids = [...rows.keys()];

test("the registry holds the tracker kind and the hint and no tracker access-method key", () => {
  assert.deepEqual(ids.filter((id) => id.startsWith("tracker.")).sort(), ["tracker.hint", "tracker.kind"]);
  assert.deepEqual(ids.filter((id) => /tracker|jira|linear|ticket/i.test(id)).sort(), ["tracker.hint", "tracker.kind"]);
});

test("the tracker kind is a closed choice and the hint is an optional free text", () => {
  assert.deepEqual(rows.get("tracker.kind").type, { enum: ["none", "github", "other"] });
  assert.deepEqual(rows.get("tracker.hint").type.type, ["string", "null"]);
  assert.equal(rows.get("tracker.hint").default, null);
});
