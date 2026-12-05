import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function writeCalmerShim(world) {
  const dir = join(world.sandbox.root, "calmer-bin");
  mkdirSync(dir, { recursive: true });
  const shim = join(dir, "calmer");
  writeFileSync(shim, `#!/bin/sh\nexec '${process.execPath}' '${world.product.calmer}' "$@"\n`);
  chmodSync(shim, 0o755);
  return dir;
}
