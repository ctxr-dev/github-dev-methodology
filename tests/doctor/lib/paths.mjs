import { join } from "node:path";
import { SCRIPTS_DIR, SKILL_DIR } from "../../seams/lib/tmp.mjs";

export { SKILL_DIR, SCRIPTS_DIR };
export const DOCTOR_DIR = join(SCRIPTS_DIR, "core/doctor");
export const CHECKS_DIR = join(SCRIPTS_DIR, "core/doctor-checks");
export const COMMANDS_DIR = join(SCRIPTS_DIR, "commands");
export const scriptFile = (path) => join(SCRIPTS_DIR, path);
