import { createHash } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { stateFile } from "../paths.mjs";
import { runtimeOf } from "../worktrees/runtime.mjs";

const KIND = "first-seen";
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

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

function isOldFile(path, now) {
  try {
    const stat = statSync(path);
    return stat.isFile() && now - stat.mtimeMs > KEEP_MS;
  } catch {
    return false;
  }
}

function sweep({ atomic, home, now }) {
  for (const name of namesWith(home, "")) {
    const path = join(folderOf(home), name);
    if (name.endsWith(".json") && isOldFile(path, now())) atomic.removeKind(KIND, path);
  }
}

async function remember({ atomic, home, now }, read) {
  const prefix = `${digestOf(read.id)}-`;
  const name = `${prefix}${digestOf(read.headSha)}.json`;
  const path = join(folderOf(home), name);
  const stored = atomic.readKind(KIND, path);
  if (stored.status === "ok" && isTime(stored.value?.at)) {
    const first = earlier(stored.value.at, read.headPushedAt);
    if (first !== stored.value.at) await atomic.writeKind(KIND, path, { v: ON_DISK_VERSION, at: first });
    return first === read.headPushedAt ? read : { ...read, headPushedAt: first };
  }
  for (const old of namesWith(home, prefix)) atomic.removeKind(KIND, join(folderOf(home), old));
  await atomic.writeKind(KIND, path, { v: ON_DISK_VERSION, at: read.headPushedAt });
  sweep({ atomic, home, now });
  return read;
}

const WRAPPED = new WeakSet();

export const isFirstSeen = (changeHost) => WRAPPED.has(changeHost);

export function withFirstSeen({ ctx, changeHost }) {
  if (changeHost === null || changeHost === undefined || WRAPPED.has(changeHost)) return changeHost;
  const built = runtimeOf(ctx);
  const store = built.failure === undefined ? built.runtime : {};
  if (typeof store.home !== "string" || store.atomic === undefined) return changeHost;
  const kept = { home: store.home, atomic: store.atomic, now: typeof ctx?.now === "function" ? ctx.now : Date.now };
  const remembered = async (read) => {
    try {
      return await remember(kept, read);
    } catch {
      return read;
    }
  };
  const wrapped = { ...changeHost, snapshot: async (...args) => remembered(await changeHost.snapshot(...args)) };
  WRAPPED.add(wrapped);
  return wrapped;
}
