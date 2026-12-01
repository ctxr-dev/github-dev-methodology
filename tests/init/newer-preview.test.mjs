import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { REPO, world } from "./lib/flow.mjs";

test("applying a stored init preview that a newer calmer wrote is refused with exit 6 and the file is kept", async (t) => {
  const w = world(t, { identity: REPO });
  const pending = await w.run(["--answers", w.answer(["Q5.0", "solo"])]);
  assert.equal(pending.exit, EXIT.needsUser);
  const file = join(w.home, "previews", `${pending.data.preview.id}.json`);
  writeFileSync(file, `${JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), v: 3 }, null, 2)}\n`);
  const before = readFileSync(file, "utf8");
  const applied = await w.run(["--apply", pending.data.preview.id]);
  assert.equal(applied.exit, EXIT.incompatible);
  assert.match(applied.lines.join("\n"), /v3.*update calmer/);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal(existsSync(join(w.home, "repos")), false);
});
