import { openKit } from "../worktrees/command.mjs";
import { release } from "../worktrees/work.mjs";

export async function releaseThrough(ctx, key) {
  const opened = openKit(ctx);
  return opened.failure ?? release(opened.kit, { key });
}
