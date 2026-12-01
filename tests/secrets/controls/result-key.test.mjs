import assert from "node:assert/strict";
import { test } from "node:test";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { maskToolResult } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/toolresult.mjs";
import { DATA_DIR } from "./helpers.mjs";

const VALUE = "SEEDa1B2c3D4e5F6g7H8i9J0";

test("a leaf is scanned together with its key", async (t) => {
  const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
  t.after(() => masker.close());
  assert.equal(await masker.mask(VALUE), VALUE);
  const { value } = await maskToolResult({ tool: "Bash", response: { password: VALUE, note: VALUE }, masker });
  assert.ok(!value.password.includes(VALUE));
  assert.equal(value.note, VALUE);
});
