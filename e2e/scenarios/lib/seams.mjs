import { join } from "node:path";
import { pathToFileURL } from "node:url";

export async function loadSeams(scripts) {
  const load = (relative) => import(pathToFileURL(join(scripts, relative)).href);
  const { createMasker } = await load("core/secrets/mask.mjs");
  const { loadRules } = await load("core/secrets/rules-core.mjs");
  const dataDir = join(scripts, "..", "assets", "data", "secrets");
  const shipped = loadRules({ dir: dataDir, requireManifest: false });
  const masker = createMasker({ dataDir, env: process.env, requireManifest: false, ...(shipped.shortfall ? { minRules: shipped.ruleCount } : {}) });
  return { load, masker, assertSendable: (text, context) => masker.assertSendable(text, context) };
}
