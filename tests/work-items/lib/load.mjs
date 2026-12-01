import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

export const REPO = join(HERE, "..", "..", "..");
export const SKILL = join(REPO, "plugins", "calmer", "skills", "calmer");
export const SCRIPTS = join(SKILL, "scripts");
export const load = (relative) => import(pathToFileURL(join(SCRIPTS, relative)).href);
