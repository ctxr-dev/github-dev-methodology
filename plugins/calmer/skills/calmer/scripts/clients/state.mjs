import { join } from "node:path";
import { BRANCHES_ONLY, GITHUB_HOSTS_KEY } from "../bootstrap.mjs";
import { ASSETS_DIR } from "../core/config/context.mjs";
import { LOCK_KEYS, isActive, unsetRepoLock } from "../core/config/activation.mjs";
import { identityFeed } from "../core/config/identity-feed.mjs";
import { readLayers } from "../core/config/layers.mjs";
import { loadRegistry } from "../core/registry/load.mjs";
import { rowsOf } from "../core/registry/rows.mjs";
import { resolve } from "../core/registry/resolve.mjs";
import { ExecRefused, createExec } from "../core/exec.mjs";
import { sharedAtomicOf } from "./probe.mjs";

export const LOCKS = Object.freeze(["commit", "push", "pr", "merge", "auto_merge"]);
export const FENCE_KEY = "permissions.write_fence";
const PERMISSIONS_PREFIX = "permissions.";
let sharedRegistry;
const registryOf = () => (sharedRegistry ??= loadRegistry(join(ASSETS_DIR, "registry")));
const NOT_SET_UP = Object.freeze({ setUp: false, permissions: Object.freeze({}), effective: Object.freeze({}), layers: [] });

function globalOnly(layers) {
  const global = layers.find((layer) => layer.scope === "global");
  const permissions = {};
  for (const key of LOCK_KEYS) {
    const lock = unsetRepoLock(global, key);
    if (lock.enforced) permissions[key.slice(PERMISSIONS_PREFIX.length)] = lock.value;
  }
  return { setUp: false, permissions, effective: {}, layers };
}

function identityOfCwd(exec, cwd) {
  try {
    return identityFeed({ exec, cwd: cwd ?? process.cwd() })?.identity ?? null;
  } catch (error) {
    if (error instanceof ExecRefused) return null;
    throw error;
  }
}

export function resolveState({ home, cwd, ports }) {
  if (home === null || home === undefined) return NOT_SET_UP;
  const registry = ports.registry ?? registryOf();
  const atomic = ports.atomic ?? sharedAtomicOf();
  const exec = ports.exec ?? createExec({ home });
  const identity = ports.identity !== undefined ? ports.identity : identityOfCwd(exec, cwd);
  const layers = readLayers({ home, identity, atomic, registry });
  const repo = layers.find((layer) => String(layer.scope).startsWith("repo"));
  if (!isActive(repo)) return globalOnly(layers);
  const facts = { profile: { flags: {} }, capabilities: new Set(["change-host", "work-items"]), clients: new Map() };
  const permissions = {};
  const effective = {};
  for (const lock of LOCKS) {
    const found = resolve(layers, registry, facts, `permissions.${lock}`);
    permissions[lock] = found.value;
    effective[`permissions.${lock}`] = found.value;
  }
  for (const key of [FENCE_KEY, GITHUB_HOSTS_KEY]) if (rowsOf(registry).has(key)) effective[key] = resolve(layers, registry, facts, key).value;
  const splittingGuide = rowsOf(registry).has("splitting.guide") ? resolve(layers, registry, facts, "splitting.guide").value : "on";
  const profile = rowsOf(registry).has("profile") ? resolve(layers, registry, undefined, "profile").value : BRANCHES_ONLY;
  return { setUp: true, permissions, effective, layers, identity, registry, splittingGuide, profile };
}
