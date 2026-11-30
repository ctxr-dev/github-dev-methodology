import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempDir } from "./fake-bins.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
let scratch;

before(() => {
  scratch = tempDir("gitignore");
  spawnSync("git", ["init", "-q"], { cwd: scratch });
  copyFileSync(join(REPO, ".gitignore"), join(scratch, ".gitignore"));
});

function touch(path) {
  mkdirSync(dirname(join(scratch, path)), { recursive: true });
  writeFileSync(join(scratch, path), "x\n");
}

function isIgnored(path) {
  touch(path);
  return spawnSync("git", ["check-ignore", "-q", path], { cwd: scratch }).status === 0;
}

test("the generated OpenSpec skills and commands of every client are tracked", () => {
  for (const path of [
    ".claude/skills/openspec-explore/SKILL.md",
    ".claude/commands/opsx/apply.md",
    ".agents/skills/openspec-explore/SKILL.md",
    ".agents/skills/.openspec-target",
    ".omp/skills/openspec-explore/SKILL.md",
    ".omp/commands/opsx-apply.md",
  ]) assert.equal(isIgnored(path), false, path);
});

test("the owner's local Claude files stay ignored", () => {
  for (const path of [
    ".claude/settings.local.json",
    ".claude/worktrees/feature/file.md",
    ".claude/skills/own-skill/SKILL.md",
    ".claude/commands/own-command.md",
    ".claude/commands/other/command.md",
    ".claude/memory/note.md",
  ]) assert.equal(isIgnored(path), true, path);
});

test("every path that pin.json lists is tracked", () => {
  const pin = JSON.parse(readFileSync(join(REPO, "openspec", "pin.json"), "utf8"));
  const ignored = Object.keys(pin.files).filter(isIgnored);
  assert.deepEqual(ignored, []);
});
