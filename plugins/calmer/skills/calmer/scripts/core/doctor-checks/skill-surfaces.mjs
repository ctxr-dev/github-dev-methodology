import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const THIN_COMMANDS = Object.freeze(["init", "status", "work", "plan", "pr", "merge", "release", "config", "cleanup", "doctor", "split", "contribute"]);
const QUICK_REFERENCE = "## Quick reference";

export function skillSurfacesChecks({ skillDir, exists = existsSync, read = (path) => readFileSync(path, "utf8") }) {
  const skillFile = join(skillDir, "SKILL.md");
  if (!exists(skillFile)) return [{ id: "skill-surfaces", level: "fail", message: `the skill file ${skillFile} is missing, so agents get none of Calmer's rules: install the plugin again` }];
  const results = [];
  if (!read(skillFile).includes(QUICK_REFERENCE)) results.push({ id: "skill-quick-reference", level: "warn", message: "the skill file has no quick reference, so agents cannot see the everyday commands: install the plugin again" });
  const plugin = join(skillDir, "..");
  const missing = THIN_COMMANDS.filter((name) => !exists(join(plugin, `calmer-${name}`, "SKILL.md")));
  if (missing.length > 0) results.push({ id: "skill-surfaces", level: "warn", message: `Codex has no skill for ${missing.map((name) => `calmer-${name}`).join(", ")}: install the plugin again` });
  return results.length > 0 ? results : [{ id: "skill-surfaces", level: "ok", message: "the skill and the command skills are in place" }];
}

export const doctorChecks = (ports) => skillSurfacesChecks({ skillDir: dirname(ports.assetsDir) });
