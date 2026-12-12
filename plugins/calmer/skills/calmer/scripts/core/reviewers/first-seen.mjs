import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { stateFile } from "../paths.mjs";
import { runtimeOf } from "../worktrees/runtime.mjs";

const KIND = "first-seen";

const digestOf = (value) => createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
const folderOf = (home) => stateFile(home, "first-seen");
const isTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
const earlier = (left, right) => (Date.parse(left) <= Date.parse(right) ? left : right);

function namesWith(home, prefix) {
  try {
    return readdirSync(folderOf(home)).filter((name) => name.startsWith(prefix));
  } catch {
    return [];
  }
}

async function remember({ atomic, home }, read) {
  const prefix = `${digestOf(read.id)}-`;
  const name = `${prefix}${digestOf(read.headSha)}.json`;
  const path = join(folderOf(home), name);
  const stored = atomic.readKind(KIND, path);
  if (stored.status === "ok" && isTime(stored.value.at)) {
    const first = earlier(stored.value.at, read.headPushedAt);
    if (first !== stored.value.at) await atomic.writeKind(KIND, path, { v: ON_DISK_VERSION, at: first });
    return first === read.headPushedAt ? read : { ...read, headPushedAt: first };
  }
  for (const old of namesWith(home, prefix)) atomic.removeKind(KIND, join(folderOf(home), old));
  await atomic.writeKind(KIND, path, { v: ON_DISK_VERSION, at: read.headPushedAt });
  return read;
}

export function withFirstSeen({ ctx, changeHost }) {
  const built = runtimeOf(ctx);
  const store = built.failure === undefined ? built.runtime : {};
  if (typeof store.home !== "string" || store.atomic === undefined) return changeHost;
  return { ...changeHost, snapshot: async (...args) => remember(store, await changeHost.snapshot(...args)) };
}
