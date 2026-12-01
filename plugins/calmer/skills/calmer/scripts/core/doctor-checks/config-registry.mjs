import { ProfileError, loadCustomProfiles } from "../registry/profiles.mjs";
import { repoUsingProfile } from "../config/repo-list.mjs";

export function customProfileUsage({ home, builtIn }) {
  let custom;
  try {
    custom = loadCustomProfiles({ home, builtIn });
  } catch (error) {
    if (error instanceof ProfileError) return [{ id: "custom-profiles", level: "error", message: error.message }];
    throw error;
  }
  const usage = repoUsingProfile(home);
  return [...custom.keys()].sort().map((id) => {
    const repos = (usage.get(id) ?? []).sort();
    const message = repos.length > 0 ? `custom profile ${id} is used by ${repos.join(", ")}` : `custom profile ${id} is not used by any repository`;
    return { id: `custom-profile-${id}`, level: "ok", message };
  });
}
