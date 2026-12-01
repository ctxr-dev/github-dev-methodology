import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { helpLines, meta } from "../../plugins/calmer/skills/calmer/scripts/commands/help.mjs";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/skill-surfaces.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";

const folderWith = (t, metas) => {
  const dir = tmpDir(t, "help-meta-");
  for (const [name, text] of Object.entries(metas)) writeFileSync(join(dir, `${name}.mjs`), `export const meta = { ${text} };\nexport async function run() { return 0; }\n`);
  return dir;
};

test("help prints meta.description, falls back to meta.summary for a file that has not moved yet, and prefers the description", async (t) => {
  const dir = folderWith(t, { init: 'description: "new words"', status: 'summary: "old words"', work: 'summary: "old", description: "new"' });
  const text = (await helpLines({ commandsDir: dir })).join("\n");
  assert.match(text, /calmer init: new words/);
  assert.match(text, /calmer status: old words/);
  assert.match(text, /calmer work: new$/m);
});

test("the help command has its description, no surface of its own and no need, and no summary", () => {
  assert.equal(meta.description, "list the everyday commands, or every command with --all");
  assert.equal(meta.surfaces, "none");
  assert.deepEqual(meta.needs, []);
  assert.equal(meta.summary, undefined);
});

function plugin(t, { quick = true, skills = true }) {
  const skillDir = join(tmpDir(t, "surfaces-doctor-"), "skills", "calmer");
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(skillDir, "SKILL.md"), quick ? "## Quick reference\n" : "no reference\n");
  if (skills) {
    for (const name of ["init", "status", "work", "plan", "pr", "merge", "release", "config", "cleanup", "doctor", "split", "contribute"]) {
      mkdirSync(join(dirname(skillDir), `calmer-${name}`), { recursive: true });
      writeFileSync(join(dirname(skillDir), `calmer-${name}`, "SKILL.md"), "x\n");
    }
  }
  return join(skillDir, "assets");
}

test("doctorChecks finds the skill folder from the assets folder: a whole install is ok", (t) => {
  assert.deepEqual(doctorChecks({ assetsDir: plugin(t, {}) }), [{ id: "skill-surfaces", level: "ok", message: "the skill and the command skills are in place" }]);
});

test("doctorChecks warns for a missing quick reference and for missing command skills", (t) => {
  const assetsDir = plugin(t, { quick: false, skills: false });
  const lines = doctorChecks({ assetsDir });
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["skill-quick-reference", "warn"], ["skill-surfaces", "warn"]]);
  assert.match(lines[1].message, /^Codex has no skill for calmer-init, calmer-status/);
});

test("doctorChecks is red when the skill file is missing", (t) => {
  const root = tmpDir(t, "surfaces-doctor-empty-");
  const [line] = doctorChecks({ assetsDir: join(root, "skills", "calmer", "assets") });
  assert.equal(line.id, "skill-surfaces");
  assert.equal(line.level, "fail");
});
