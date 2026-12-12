import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { commitFile } from "./push-world.mjs";

export const oidOf = (content) => createHash("sha256").update(content).digest("hex");
export const pointerOf = (oid, size, version = "https://git-lfs.github.com/spec/v1") => `version ${version}\noid sha256:${oid}\nsize ${size}\n`;
const storeAt = (dir, oid) => join(dir, "objects", oid.slice(0, 2), oid.slice(2, 4), oid);

export function putObject(dir, content, oid = oidOf(content)) {
  const path = storeAt(dir, oid);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return oid;
}

export function pointerCommit(world, content, { name = "prod.env", store = true } = {}) {
  const oid = oidOf(content);
  if (store) putObject(join(world.work, ".git", "lfs"), content, oid);
  commitFile(world.work, name, pointerOf(oid, content.length));
  return oid;
}
