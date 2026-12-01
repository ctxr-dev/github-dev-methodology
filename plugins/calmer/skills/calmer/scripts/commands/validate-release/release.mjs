import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const GUARD = "tests/release/lib/problems.mjs";

async function releaseCheck(root) {
  const guard = join(root, GUARD);
  if (!existsSync(guard)) return [`${GUARD} is missing, so no release file is checked`];
  const { releaseProblems } = await import(pathToFileURL(guard).href);
  return releaseProblems(root);
}

export const checks = [{ name: "release files", run: releaseCheck }];
