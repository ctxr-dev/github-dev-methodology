import { existsSync } from "node:fs";
import { join } from "node:path";
import { integrityFindings } from "../../tools/release/integrity.mjs";

const LIST = "plugins/calmer/integrity.json";
const RECORD = "evidence/release.json";

export function integrityProblems(root) {
  if (!existsSync(join(root, LIST)) && !existsSync(join(root, RECORD))) return [];
  try {
    return integrityFindings(root);
  } catch (error) {
    return [error.message];
  }
}
