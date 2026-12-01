import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadGuardData } from "./guard-data.mjs";

const GUARD_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "guard");

let shipped = null;

export function shippedGuardData() {
  shipped ??= loadGuardData(GUARD_DIR);
  return shipped;
}
