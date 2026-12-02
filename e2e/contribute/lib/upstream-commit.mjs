import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { UPSTREAM_SLUG } from "./world.mjs";

export const DEFAULT_REF = "origin/main";

export function commitUpstreamFile(world, upstream, { name, text, subject }) {
  world.gitOk(["checkout", "-q", "main"], { cwd: upstream.dir });
  const target = join(upstream.dir, name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  world.gitOk(["add", "-A"], { cwd: upstream.dir });
  world.gitOk(["commit", "-q", "-m", subject], { cwd: upstream.dir });
  world.gitOk(["push", "-q", "origin", "main"], { cwd: upstream.dir });
  const tip = world.gitOk(["rev-parse", "HEAD"], { cwd: upstream.dir });
  world.gh.update((state) => {
    state.repos[UPSTREAM_SLUG].tip = tip;
  });
  return tip;
}
