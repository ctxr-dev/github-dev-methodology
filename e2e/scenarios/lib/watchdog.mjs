import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { WATCH_MS } from "./children.mjs";
import { groupAlive, killGroup } from "./groups.mjs";

const [ownerArg, registry] = process.argv.slice(2);
const owner = Number(ownerArg);

function enrolledGroups() {
  try {
    return readdirSync(registry).map(Number).filter(Number.isInteger);
  } catch {
    return [];
  }
}

function ownerGone() {
  if (process.ppid !== owner) return true;
  try {
    process.kill(owner, 0);
    return false;
  } catch (error) {
    return error.code === "ESRCH";
  }
}

function forget(pid) {
  rmSync(join(registry, String(pid)), { force: true });
}

function finish() {
  for (const pid of enrolledGroups()) killGroup(pid);
  rmSync(registry, { recursive: true, force: true });
  process.exit(0);
}

setInterval(() => {
  if (ownerGone()) finish();
  for (const pid of enrolledGroups()) if (!groupAlive(pid)) forget(pid);
}, WATCH_MS);
