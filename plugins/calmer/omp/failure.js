import { accountFolder, calmerHome } from "../skills/calmer/scripts/core/paths.mjs";
import { createStamps } from "./stamps.js";

export function recordLoadFailure({ account = accountFolder(), now = Date.now } = {}) {
  const home = calmerHome(account);
  if (home !== null) createStamps({ client: "omp", now }).failed(home);
}
