import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/config.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { repoFile, world, write } from "./lib/world.mjs";

test("applying a stored preview that a newer calmer wrote is refused with exit 6 and the file is kept", async (t) => {
  const ctx = world(t);
  const { preview } = (await run(["set", "--scope", "repo", "permissions.merge", "never"], ctx)).data;
  const file = join(ctx.home, "previews", `${preview.id}.json`);
  write(file, { ...preview, v: 3 });
  const before = readFileSync(file, "utf8");
  const result = await run(["set", "--apply", preview.id], ctx);
  assert.equal(result.exit, EXIT.incompatible);
  assert.match(result.lines.join("\n"), /v3.*update calmer/);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal(existsSync(repoFile(ctx.home)), false);
});
