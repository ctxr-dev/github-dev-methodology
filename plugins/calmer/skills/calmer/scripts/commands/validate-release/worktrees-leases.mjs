import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadSinks } from "../../core/fs-atomic.mjs";
import { loadRegistry } from "../../core/registry/load.mjs";
import { loadForeignRoots } from "../../core/worktrees/foreign.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const REGISTRY_IDS = ["worktrees.enabled", "worktrees.copy_list"];
const CLIENT_ROOTS = ["claude", "codex", "omp"];
const KINDS = ["lease", "lease-quarantine", "worktree-copy"];
const COMMANDS = ["work", "release", "adopt", "cleanup", "worktrees"];

function foreignRoots(root) {
  try {
    const owners = loadForeignRoots(join(root, SKILL, "assets/foreign-roots.json")).map((item) => item.owner);
    return CLIENT_ROOTS.filter((name) => !owners.includes(name)).map((name) => `foreign-roots.json has no ${name} root`);
  } catch (error) {
    return [`foreign-roots.json is not valid: ${error.message}`];
  }
}

function sinkKinds(root) {
  try {
    const { kinds } = loadSinks(join(root, SKILL, "assets/sinks"));
    return KINDS.filter((kind) => !kinds.has(kind)).map((kind) => `no sink file maps the kind ${kind}`);
  } catch (error) {
    return [`the sink files do not load: ${error.message}`];
  }
}

function registryRows(root) {
  try {
    const { files } = loadRegistry(join(root, SKILL, "assets/registry"));
    const mine = [...files].filter(([, file]) => file === "worktrees.json").map(([id]) => id);
    const missing = REGISTRY_IDS.filter((id) => !mine.includes(id)).map((id) => `worktrees.json does not define ${id}`);
    const stray = mine.filter((id) => !id.startsWith("worktrees.")).map((id) => `worktrees.json defines ${id}, which is not a worktrees key`);
    const retired = mine.includes("worktrees.foreign_roots") ? ["worktrees.foreign_roots is retired: the foreign roots are the data file"] : [];
    return [...missing, ...stray, ...retired];
  } catch (error) {
    return [`the registry does not load: ${error.message}`];
  }
}

async function commandFiles(root) {
  const dir = join(root, SKILL, "scripts/commands");
  const problems = [];
  for (const name of COMMANDS) {
    const file = join(dir, `${name}.mjs`);
    if (!existsSync(file)) {
      problems.push(`commands/${name}.mjs is missing`);
      continue;
    }
    const loaded = await import(pathToFileURL(file).href);
    if (typeof loaded.run !== "function" || loaded.meta?.canary === undefined) problems.push(`commands/${name}.mjs lacks run or a canary fixture`);
  }
  if (readdirSync(dir).some((name) => name.startsWith("handoff"))) problems.push("there is a handoff command, and release is the only handoff");
  return problems;
}

export const checks = [
  { name: "worktrees-leases foreign roots", run: async (root) => foreignRoots(root) },
  { name: "worktrees-leases sink kinds", run: async (root) => sinkKinds(root) },
  { name: "worktrees-leases registry rows", run: async (root) => registryRows(root) },
  { name: "worktrees-leases commands", run: commandFiles },
];
