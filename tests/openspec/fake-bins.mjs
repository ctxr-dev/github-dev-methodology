import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const TWELVE_WORKFLOWS = [
  "propose", "explore", "apply", "update", "sync", "archive",
  "new", "continue", "ff", "bulk-archive", "verify", "onboard",
];

export function profileText(workflows = TWELVE_WORKFLOWS) {
  return `${JSON.stringify({ profile: "custom", delivery: "both", workflows }, null, 2)}\n`;
}

export function tempDir(label) {
  return mkdtempSync(join(tmpdir(), `g3-${label}-`));
}

const FAKE_OPENSPEC = `#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const VERSION = process.env.FAKE_OPENSPEC_VERSION ?? "__VERSION__";
const SKILL_DIRS = {
  propose: "openspec-propose", explore: "openspec-explore", apply: "openspec-apply-change",
  update: "openspec-update-change", sync: "openspec-sync-specs", archive: "openspec-archive-change",
  new: "openspec-new-change", continue: "openspec-continue-change", ff: "openspec-ff-change",
  "bulk-archive": "openspec-bulk-archive-change", verify: "openspec-verify-change", onboard: "openspec-onboard",
};
const [command, ...rest] = process.argv.slice(2);

function put(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function bodyFor(workflow) {
  const lines = ["Fake " + workflow + " workflow.", ""];
  if (workflow === "archive" || workflow === "bulk-archive") {
    lines.push("Run: mv \\"<changeRoot>\\" \\"<archive>\\"", "Then sync with /opsx:sync.");
  }
  if (workflow === "sync") lines.push("Edit main specs directly.");
  if (workflow === "onboard") {
    lines.push("**DO:** Archive the change (\`--yes\` answers the confirmation prompts, which you cannot answer from a tool call):");
    lines.push("openspec archive \\"<name>\\" --yes");
  }
  return lines.join("\\n") + "\\n";
}

function writeSkill(base, workflow) {
  const dir = SKILL_DIRS[workflow];
  const head = ["---", "name: " + dir, "description: Fake " + workflow, "license: MIT", "metadata:",
    "  author: openspec", '  version: "1.0"', '  generatedBy: "' + VERSION + '"', "---", "", ""].join("\\n");
  put(join(base, dir, "SKILL.md"), head + bodyFor(workflow));
}

function writeCommand(path, workflow) {
  put(path, '---\\ndescription: "Fake ' + workflow + '"\\n---\\n\\n' + bodyFor(workflow));
}

function init() {
  const profile = JSON.parse(readFileSync(join(process.env.XDG_CONFIG_HOME, "openspec", "config.json"), "utf8"));
  for (const workflow of profile.workflows) {
    writeSkill(".claude/skills", workflow);
    writeSkill(".agents/skills", workflow);
    writeSkill(".omp/skills", workflow);
    writeCommand(".claude/commands/opsx/" + workflow + ".md", workflow);
    writeCommand(".omp/commands/opsx-" + workflow + ".md", workflow);
  }
  put(".agents/skills/.openspec-target", "codex\\n");
  put("openspec/config.yaml", "schema: spec-driven\\n");
  put("openspec/specs/.gitkeep", "");
  put("openspec/changes/archive/.gitkeep", "");
}

function validate() {
  const exitCode = Number(process.env.FAKE_VALIDATE_EXIT ?? 0);
  if (process.env.FAKE_VALIDATE_RAW !== undefined) {
    console.log(process.env.FAKE_VALIDATE_RAW);
    process.exit(exitCode);
  }
  if (!rest.includes("--json")) {
    console.error("fake validate " + rest.join(" "));
    process.exit(exitCode);
  }
  const count = Number(process.env.FAKE_VALIDATE_ITEMS ?? 3);
  const invalid = Number(process.env.FAKE_VALIDATE_INVALID ?? 0);
  const items = Array.from({ length: count }, (_, index) => ({
    id: "item-" + index,
    type: "change",
    valid: index >= invalid,
    issues: index < invalid ? [{ level: "ERROR", path: "specs/a/spec.md", message: "fake validate " + rest.join(" ") + " rejected it" }] : [],
    durationMs: 1,
  }));
  const failed = Math.min(invalid, count);
  console.log(JSON.stringify({ items, summary: { totals: { items: count, passed: count - failed, failed } }, version: "1.0" }));
  process.exit(exitCode);
}

if (command === "--version") console.log(VERSION);
else if (command === "init") init();
else if (command === "validate") validate();
else process.exit(64);
`;

export function makeFakeOpenspec(version = "1.14.1") {
  const dir = tempDir("bin");
  const path = join(dir, "openspec");
  writeFileSync(path, FAKE_OPENSPEC.replace("__VERSION__", version));
  chmodSync(path, 0o755);
  return path;
}

const FAKE_SKILLS = `#!/usr/bin/env node
const VERSION = process.env.FAKE_SKILLS_VERSION ?? "__VERSION__";
const args = process.argv.slice(2);
if (args[0] === "--version") console.log(VERSION);
else if (args[0] === "add") {
  console.log("◇  Available Skills");
  for (const name of (process.env.FAKE_SKILLS ?? "").split(",").filter(Boolean)) {
    console.log("│");
    console.log("│    " + name);
    console.log("│");
    console.log("│      Description of " + name + ".");
  }
  console.log("└  Use --skill <name> to install specific skills");
  process.exit(Number(process.env.FAKE_SKILLS_EXIT ?? 0));
}
`;

export function makeFakeSkills(version = "1.9.0") {
  const dir = tempDir("skills-bin");
  const path = join(dir, "skills");
  writeFileSync(path, FAKE_SKILLS.replace("__VERSION__", version));
  chmodSync(path, 0o755);
  return path;
}

export function writeOwnSkill(root, name, plugin = "calmer") {
  const dir = join(root, "plugins", plugin, "skills", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: Own skill\n---\n\nBody.\n`);
}
