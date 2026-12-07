import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";

export const OVERRIDE_KIND = "gate-override";

const digestOf = (value) => createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
const folderOf = (home, pr) => join(home, "overrides", digestOf(pr));

export const overrideFile = (home, pr, thread) => join(folderOf(home, pr), digestOf(thread) + ".json");

export function logOverride({ atomic, home, pr, thread, who, at }) {
  return atomic.writeKind(OVERRIDE_KIND, overrideFile(home, pr, thread), { v: 2, pr, thread, who, at });
}

export function loggedOverrides({ atomic, home, pr }) {
  let names;
  try {
    names = readdirSync(folderOf(home, pr));
  } catch {
    return [];
  }
  const stored = names.filter((name) => name.endsWith(".json")).map((name) => atomic.readKind(OVERRIDE_KIND, join(folderOf(home, pr), name)));
  return stored.filter((found) => found.status === "ok" && found.value.pr === pr).map((found) => found.value.thread).sort();
}

export const withLoggedOverrides = (policy, { atomic, home, pr }) => ({ ...policy, overrides: [...new Set([...(policy.overrides ?? []), ...loggedOverrides({ atomic, home, pr })])].sort() });
