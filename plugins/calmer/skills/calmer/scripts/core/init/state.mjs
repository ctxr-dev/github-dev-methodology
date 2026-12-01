import { existsSync } from "node:fs";
import { githubFeatures } from "../config/identity-feed.mjs";
import { readLayers, usageError } from "../config/layers.mjs";
import { layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { codexFolder } from "./codex-inputs.mjs";
import { harnessScanner } from "./overlap.mjs";

export const LAYERS = Object.freeze(["global", "org", "repo"]);
const FALLBACK_PROFILE = "branches-only";

export function chooseScope(layer, identity) {
  const scope = layer ?? (identity == null ? "global" : "repo");
  if (!LAYERS.includes(scope)) throw usageError(`"${scope}" is not a layer: use ${LAYERS.join(", ")}`);
  if (scope !== "global" && identity == null) throw usageError(`the ${scope} layer belongs to a repository: run this inside one, or use --layer global`);
  if (scope === "org" && identity.host === "local") throw usageError("this repository has no remote, so it has no organization layer");
  return scope;
}

export function initState(env, { scope, copy }) {
  const layers = readLayers(env);
  const rows = rowsOf(env.registry);
  const effective = (key, fallback) => (rows.has(key) ? layered(layers, rows.get(key)).value : fallback);
  const profile = env.profiles.get(effective("profile", FALLBACK_PROFILE)) ?? env.profiles.get(FALLBACK_PROFILE);
  const onGithub = env.identity == null || githubFeatures(env.identity, effective("provider.github.hosts", ["github.com"]));
  const facts = { "codex-folder": existsSync(codexFolder(env)), ...env.facts };
  return { registry: env.registry, copy, layers, scope, identity: env.identity, profile, capabilities: onGithub ? [...profile.uses] : [], facts, home: env.home, harness: harnessScanner(env) };
}

export function placeLine(state) {
  const texts = state.copy.menu.texts;
  if (state.scope === "global") return texts["PLACE-DEFAULTS"];
  if (state.scope === "org") return texts["PLACE-ORG"].replace("<name>", state.identity.owner);
  return texts["PLACE-PROJECT"].replace("<name>", state.identity.repo);
}
