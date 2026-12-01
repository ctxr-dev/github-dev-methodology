import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadGuardData } from "./guard-data.mjs";

export const GUARD_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "guard");

let loaded = null;
export const guard = () => (loaded ??= loadGuardData(GUARD_DIR));
