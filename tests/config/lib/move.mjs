import assert from "node:assert/strict";
import { run } from "../../../plugins/calmer/skills/calmer/scripts/commands/config.mjs";
import { EXIT } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";

export async function planMove(ctx, from, to) {
  const planned = await run(["move", from, to], ctx);
  assert.equal(planned.exit, EXIT.ok, planned.lines.join("\n"));
  return planned.data.preview.id;
}

export const applyMove = (ctx, from, to, id) => run(["move", from, to, "--apply", id], ctx);

export async function moveBoth(ctx, from, to) {
  return applyMove(ctx, from, to, await planMove(ctx, from, to));
}
