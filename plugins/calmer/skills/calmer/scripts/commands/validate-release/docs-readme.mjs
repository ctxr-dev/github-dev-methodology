import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const GUARD = "tests/docs/lib/problems.mjs";

async function docsCheck(root) {
  const guard = join(root, GUARD);
  if (!existsSync(guard)) return [`${GUARD} is missing, so no README or doc is checked`];
  const { docProblems } = await import(pathToFileURL(guard).href);
  return docProblems(root);
}

export const checks = [{ name: "readme and docs", run: docsCheck }];
