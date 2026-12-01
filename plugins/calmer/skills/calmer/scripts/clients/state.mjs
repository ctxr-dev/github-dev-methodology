import { join } from "node:path";
import { ASSETS_DIR } from "../core/config/context.mjs";
import { isActive } from "../core/config/activation.mjs";
import { identityFeed } from "../core/config/identity-feed.mjs";
import { readLayers } from "../core/config/layers.mjs";
import { loadRegistry } from "../core/registry/load.mjs";
import { resolve, resolveGlobalOnly } from "../core/registry/resolve.mjs";
import { ExecRefused, createExec } from "../core/exec.mjs";
import { sharedAtomicOf } from "./probe.mjs";

export const LOCKS = Object.freeze(["commit", "push", "pr", "merge", "auto_merge"]);
const ANSWERS = Object.freeze(["ask", "scoped", "never"]);
let sharedRegistry;
const registryOf = () => (sharedRegistry ??= loadRegistry(join(ASSETS_DIR, "registry")));
const NOT_SET_UP = Object.freeze({ setUp: false, permissions: Object.freeze({}), effective: Object.freeze({}), layers: [] });

function globalOnly(layers, registry) {
  const global = layers.find((layer) => layer.scope === "global");
  const permissions = {};
  for (const lock of LOCKS) {
    const found = resolveGlobalOnly(global, registry, `permissions.${lock}`);
    if (found.source === "global" && ANSWERS.includes(found.value)) permissions[lock] = found.value === "scoped" ? "ask" : found.value;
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
  if (!isActive(repo)) return globalOnly(layers, registry);
  const facts = { profile: { flags: {} }, capabilities: new Set(["change-host", "work-items"]), clients: new Map() };
  const permissions = {};
  const effective = {};
  for (const lock of LOCKS) {
    const found = resolve(layers, registry, facts, `permissions.${lock}`);
    permissions[lock] = found.value;
    effective[`permissions.${lock}`] = found.value;
  }
  return { setUp: true, permissions, effective, layers, identity, registry };
}
