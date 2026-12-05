import { join } from "node:path";
import { ProfileError, loadCustomProfiles, loadProfiles } from "../registry/profiles.mjs";
import { repoUsingProfile } from "../config/repo-list.mjs";

const unreadableLine = (label) => ({ id: `unreadable-layer-${label}`, level: "warn", message: `layer ${label} could not be read: fix or remove its file, because Calmer cannot tell which profile it chose` });

export function customProfileUsage({ home, builtIn }) {
  let custom;
  try {
    custom = loadCustomProfiles({ home, builtIn });
  } catch (error) {
    if (error instanceof ProfileError) return [{ id: "custom-profiles", level: "fail", message: error.message }];
    throw error;
  }
  if (custom.size === 0) return [];
  const { usage, unreadable } = repoUsingProfile(home);
  const lines = [...custom.keys()].sort().map((id) => {
    const repos = (usage.get(id) ?? []).sort();
    const message = repos.length > 0 ? `custom profile ${id} is used by ${repos.join(", ")}` : `custom profile ${id} is not used by any repository`;
    return { id: `custom-profile-${id}`, level: "ok", message };
  });
  return [...lines, ...unreadable.map(unreadableLine)];
}



export function ignoredKeyLines(layers) {
  return layers.filter((layer) => layer.ignored?.length > 0).map((layer) => ({
    id: `ignored-keys-${layer.scope}`,
    level: "warn",
    message: `layer ${layer.scope} holds the unknown ${layer.ignored.length === 1 ? "key" : "keys"} ${layer.ignored.join(", ")}, which ${layer.ignored.length === 1 ? "is" : "are"} ignored: fix or remove ${layer.ignored.length === 1 ? "it" : "them"} in its file`,
  }));
}

export function doctorChecks(ports) {
  if (ports.home === null) return [];
  const usage = customProfileUsage({ home: ports.home, builtIn: loadProfiles(join(ports.assetsDir, "profiles")) });
  return [...usage, ...ignoredKeyLines(ports.layersRead?.layers ?? [])];
}
