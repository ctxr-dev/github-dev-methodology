import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { citedCommands, citedPaths, commandProblems, pathProblems } from "../../plugins/calmer/skills/calmer/scripts/core/prose-claims/claims.mjs";
import { proseProblems } from "../../plugins/calmer/skills/calmer/scripts/core/prose-claims/gate.mjs";
import { quickReferenceForms, quickReferenceProblems } from "../../plugins/calmer/skills/calmer/scripts/core/prose-claims/quick-reference.mjs";
import { EVERYDAY, MAINTENANCE } from "../../plugins/calmer/skills/calmer/scripts/commands/help.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";

const FORMS = [...EVERYDAY, ...MAINTENANCE, "help", "split"];

test("a cited command is read from code only, with its words up to the first argument", () => {
  const text = "Run `calmer pr check [<pr>]` and `calmer pr round 7 --apply abc`, then `node <skill-dir>/scripts/calmer.mjs doctor --all`. The calmer skill says more.";
  assert.deepEqual(citedCommands(text).map((entry) => entry.words), [["pr", "check"], ["pr", "round"], ["doctor"]]);
  assert.deepEqual(citedCommands("Use `calmer` or `~/.calmer/x.json` or `plugins/calmer/skills/calmer/SKILL.md`."), []);
});

test("a cited command that no form of the product starts is a dead command and is named", () => {
  const text = "Use `calmer pr wach 5` and `calmer frobnicate` and `calmer pr watch 5` and `calmer status now`.";
  assert.deepEqual(commandProblems(text, FORMS), ["cites calmer pr wach, which is not a command", "cites calmer frobnicate, which is not a command"]);
});

test("a command with a sub-form that the tiers know passes, and the family word alone passes", () => {
  const text = "`calmer config guard off`, `calmer pr`, `calmer secrets scan <id>`, `calmer help --all`, `calmer split`";
  assert.deepEqual(commandProblems(text, FORMS), []);
});

test("a cited path is a backticked relative path with a folder and a known extension", () => {
  assert.deepEqual(citedPaths("See `references/pr-loop.md`, `scripts/calmer.mjs`, `SKILL.md`, `~/.calmer/state.json`, `/tmp/x.md`, `assets/<x>/y.json` and `a/b.txt`."), ["references/pr-loop.md", "scripts/calmer.mjs"]);
});

test("a cited path that resolves nowhere is a dead path, and one that resolves beside the citing file or in the skill folder is not", () => {
  const have = new Set(["/skill/references/a.md", "/skill/scripts/calmer.mjs"]);
  const exists = (path) => have.has(path);
  assert.deepEqual(pathProblems("`references/a.md` `scripts/calmer.mjs` `references/gone.md`", { bases: ["/skill/references", "/skill"], exists }), ["cites references/gone.md, which does not exist"]);
});

const SECTION = ["## Quick reference", "", "- `calmer init` first", "- `calmer plan sync <manifest>`", "- `calmer config set --scope repo <key> <value>`", "- `node <skill-dir>/scripts/calmer.mjs doctor`", "", "## Next", "- `calmer stack status <pr>`"].join("\n");

test("the quick reference forms are the commands of its own section only", () => {
  assert.deepEqual(quickReferenceForms(SECTION), ["init", "plan sync <manifest>", "config set --scope repo <key> <value>", "doctor"]);
  assert.deepEqual(quickReferenceForms("no section here"), null);
});

test("the quick reference must list every everyday form and no maintenance form", () => {
  const found = quickReferenceProblems(SECTION, { everyday: EVERYDAY, maintenance: MAINTENANCE });
  assert.ok(found.includes("the quick reference does not list calmer status"));
  assert.ok(found.includes("the quick reference does not list calmer pr check"));
  assert.ok(!found.some((line) => /calmer (init|doctor|plan sync|config set)$/.test(line)));
  assert.deepEqual(found.filter((line) => /maintenance/.test(line)), []);
  const bad = quickReferenceProblems(`${SECTION.split("## Next")[0]}- \`calmer stack status 7\`\n- \`calmer doctor --all\`\n`, { everyday: [], maintenance: MAINTENANCE });
  assert.deepEqual(bad, ["the quick reference lists the maintenance command calmer doctor --all", "the quick reference lists the maintenance command calmer stack status"]);
  assert.deepEqual(quickReferenceProblems("nothing", { everyday: EVERYDAY, maintenance: MAINTENANCE }), ["has no Quick reference section"]);
});

function skillFolder(t, files) {
  const dir = tmpDir(t, "skill-");
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

const GATE = { forms: FORMS, everyday: [], maintenance: [] };

test("the gate reads SKILL.md and every reference and names the file of each problem", (t) => {
  const dir = skillFolder(t, {
    "SKILL.md": "# calmer\n\n## Quick reference\n\n- `calmer init`\n\nSee `references/one.md`.\n",
    "references/one.md": "Use `gh pr view 5 --comments` and `calmer nosuch` and `references/missing.md`.\n",
  });
  const found = proseProblems({ skillDir: dir, ...GATE });
  assert.equal(found.length, 3);
  for (const line of found) assert.match(line, /^references\/one\.md: /);
});

test("a clean skill folder passes the gate and a missing SKILL.md fails it", (t) => {
  const dir = skillFolder(t, { "SKILL.md": "## Quick reference\n\n- `calmer init`\n", "references/a.md": "Read `references/a.md`.\n" });
  assert.deepEqual(proseProblems({ skillDir: dir, ...GATE }), []);
  assert.deepEqual(proseProblems({ skillDir: tmpDir(t, "empty-"), ...GATE }), ["SKILL.md is missing"]);
});

test("the gate holds SKILL.md to its line cap", (t) => {
  const dir = skillFolder(t, { "SKILL.md": `## Quick reference\n\n- \`calmer init\`\n${"filler line\n".repeat(40)}` });
  assert.deepEqual(proseProblems({ skillDir: dir, ...GATE, maxLines: 20 }), ["SKILL.md has 43 lines, over the cap of 20"]);
});
