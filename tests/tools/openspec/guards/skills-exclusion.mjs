import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ambientEnv, binaryVersionFailures, readPin, run,
} from "../regen.mjs";

export const name = "skills-exclusion";

const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const SKILL_NAME_LINE = /^│ {4}(\S+)\s*$/;

export function parseListing(output) {
  const lines = output.replace(ANSI, "").split("\n");
  const start = lines.findIndex((line) => line.includes("Available Skills"));
  if (start === -1) return [];
  return lines.slice(start + 1).flatMap((line) => {
    const match = line.match(SKILL_NAME_LINE);
    return match ? [match[1]] : [];
  });
}

export function listingFailures(listed, ownNames) {
  const failures = listed
    .filter((skill) => skill.startsWith("openspec-"))
    .map((skill) => `skills add ./ --list offers ${skill}`);
  for (const own of ownNames) {
    if (!listed.includes(own)) {
      failures.push(`skills add ./ --list does not offer the repository's own skill ${own}`);
    }
  }
  return failures;
}

function frontmatterName(text) {
  const head = text.startsWith("---\n") ? text.slice(4, text.indexOf("\n---", 4)) : "";
  const line = head.split("\n").find((l) => l.startsWith("name:"));
  return line?.slice("name:".length).trim().replace(/^["']|["']$/g, "");
}

export function ownSkillNames(root) {
  const plugins = join(root, "plugins");
  if (!existsSync(plugins)) return [];
  return readdirSync(plugins).flatMap((plugin) => {
    const skills = join(plugins, plugin, "skills");
    if (!existsSync(skills)) return [];
    return readdirSync(skills).flatMap((skill) => {
      const file = join(skills, skill, "SKILL.md");
      const skillName = existsSync(file) ? frontmatterName(readFileSync(file, "utf8")) : undefined;
      return skillName ? [skillName] : [];
    });
  });
}

export async function check({ root, skillsBin }) {
  const ownNames = ownSkillNames(root);
  if (ownNames.length === 0) return ["no own skill found under plugins/*/skills/*/SKILL.md"];
  const versionFailures = binaryVersionFailures(skillsBin, "skills", readPin(root).skills);
  if (versionFailures.length > 0) return versionFailures;
  const result = run(skillsBin, ["add", "./", "--list"], { cwd: root, env: ambientEnv() });
  if (result.status !== 0) {
    return [`skills add ./ --list failed (exit ${result.status})\n${result.output.trimEnd()}`];
  }
  return listingFailures(parseListing(result.output), ownNames);
}
