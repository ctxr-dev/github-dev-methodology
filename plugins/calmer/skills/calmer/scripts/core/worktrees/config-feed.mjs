import { configContext } from "../config/context.mjs";
import { readLayers } from "../config/layers.mjs";
import { resolve } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";

export function configReader(seams) {
  return (key) => {
    const env = configContext(seams);
    const rows = rowsOf(env.registry);
    const layers = readLayers(env);
    const profileId = resolve(layers, rows, undefined, "profile").value;
    const profile = env.profiles.get(profileId);
    if (profile === undefined) throw new Error(`calmer: the profile ${profileId} is not a built-in or custom profile`);
    return resolve(layers, rows, { profile, capabilities: [...profile.uses], clients: [] }, key).value;
  };
}
