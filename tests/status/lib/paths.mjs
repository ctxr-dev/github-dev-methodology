import { readFileSync } from "node:fs";
import { join } from "node:path";

export const REPO_ROOT = join(import.meta.dirname, "..", "..", "..");
export const SKILL = join(REPO_ROOT, "plugins/calmer/skills/calmer");
export const SCRIPTS = join(SKILL, "scripts");
export const NOW = Date.parse("2026-12-01T16:00:00.000Z");

export const load = (path) => import(join(SCRIPTS, path));
export const readJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));
