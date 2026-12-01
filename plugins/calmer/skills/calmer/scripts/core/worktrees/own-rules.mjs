import { existsSync } from "node:fs";
import { join } from "node:path";
import { NamingError } from "../naming/errors.mjs";
import { templateOf } from "../naming/modes.mjs";
import { ownFolder, ownWorktree } from "../naming/own.mjs";
import { worktreesDir } from "../paths.mjs";

const SUFFIX_ATTEMPTS = 8;

export const ownRulesMode = (kit) => templateOf("branch", kit.config?.("naming.branch")) === null;

export const ownKeyPath = (kit, key) => join(worktreesDir(kit.home, kit.repository.identity), ownFolder({ key }));

export function detachedPlan(kit, { key = null, base }) {
  const root = worktreesDir(kit.home, kit.repository.identity);
  if (key !== null) return ownWorktree({ key, root, base });
  for (let attempt = 0; attempt < SUFFIX_ATTEMPTS; attempt += 1) {
    const plan = ownWorktree({ root, base });
    if (!existsSync(plan.path)) return plan;
  }
  throw new NamingError("no-free-folder", "no free folder name was found for the worktree");
}

export const contextLineOf = (kit, key) => detachedPlan(kit, { key, base: "HEAD" }).contextLine;
