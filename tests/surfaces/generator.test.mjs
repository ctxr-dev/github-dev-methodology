import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { OMP_FILE, SCRIPT_COMMANDS, claudePath, codexPath, codexPolicyPath, generate, outputs } from "../tools/gen/surfaces.mjs";
import { NO_SURFACE, SURFACES, USER_COMMANDS } from "./lib/surface-table.mjs";
import { REPO_ROOT, tmpDir } from "../seams/lib/tmp.mjs";

const TEN = ["init", "status", "work", "plan", "pr", "merge", "release", "config", "cleanup", "doctor"];
const GITHUB = ["plan", "pr", "merge"];

function fixtureRoot(t, commands) {
  const root = tmpDir(t, "surfaces-root-");
  const dir = join(root, SCRIPT_COMMANDS);
  mkdirSync(dir, { recursive: true });
  for (const [name, meta] of Object.entries(commands)) writeFileSync(join(dir, `${name}.mjs`), `export const meta = ${JSON.stringify(meta)};\nexport async function run() { return 0; }\n`);
  return root;
}

const frontmatter = (text) => /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "";

test("the user commands are the ten of the spec and the two explicit additions, in that order", () => {
  assert.deepEqual([...USER_COMMANDS], [...TEN, "split", "contribute"]);
  assert.deepEqual(SURFACES.filter((surface) => surface.explicit).map((surface) => surface.name), ["split", "contribute"]);
});

test("the outputs are one Claude file and one Codex skill for each user command, a policy file for each explicit one and the one OMP list, and nothing for the commands without a surface", () => {
  assert.equal(outputs.length, USER_COMMANDS.length * 2 + 2 + 1);
  for (const name of USER_COMMANDS) assert.ok(outputs.includes(claudePath(name)) && outputs.includes(codexPath(name)), name);
  assert.deepEqual(outputs.filter((path) => path.endsWith("openai.yaml")), [codexPolicyPath("contribute"), codexPolicyPath("split")]);
  assert.ok(outputs.includes(OMP_FILE));
  for (const word of ["drift", "secrets", "config-guard", "guard"]) assert.ok(!outputs.some((path) => path.includes(`/${word}.`) || path.includes(`calmer-${word}/`)), word);
  assert.deepEqual([...NO_SURFACE], ["drift", "secrets", "config guard"]);
});

test("every Codex skill sits in the one skills folder of the plugin beside the main skill, and no other skills folder exists", async () => {
  const files = await generate(REPO_ROOT);
  const codex = [...files.keys()].filter((path) => path.endsWith("/SKILL.md"));
  assert.equal(codex.length, USER_COMMANDS.length);
  for (const path of codex) assert.match(path, /^plugins\/calmer\/skills\/calmer-[a-z]+\/SKILL\.md$/);
  const folders = readdirSync(join(REPO_ROOT, "plugins/calmer")).filter((name) => /skills/.test(name));
  assert.deepEqual(folders, ["skills"]);
});

test("the generated files are exactly the outputs", async () => {
  assert.deepEqual([...(await generate(REPO_ROOT)).keys()].sort(), [...outputs].sort());
});

test("a Codex skill names the call with the plugin prefix and its own name", async () => {
  const files = await generate(REPO_ROOT);
  for (const name of USER_COMMANDS) {
    const text = files.get(codexPath(name));
    assert.match(frontmatter(text), new RegExp(`^name: calmer-${name}$`, "m"));
    assert.ok(text.includes(`$calmer:calmer-${name}`), name);
    assert.match(text, /does not load it/);
  }
});

test("a Claude command file has a description and an argument hint", async () => {
  const files = await generate(REPO_ROOT);
  for (const name of USER_COMMANDS) {
    const head = frontmatter(files.get(claudePath(name)));
    assert.match(head, /^description: ".+\."$/m, name);
    assert.match(head, /^argument-hint: ".*"$/m, name);
    assert.ok(files.get(claudePath(name)).includes("$ARGUMENTS"), name);
  }
});

test("the commands that need a tracker are marked in all three clients and no other command is", async () => {
  const files = await generate(REPO_ROOT);
  const omp = JSON.parse(files.get(OMP_FILE)).commands;
  for (const name of USER_COMMANDS) {
    const marked = GITHUB.includes(name);
    for (const text of [files.get(claudePath(name)), files.get(codexPath(name)), omp.find((entry) => entry.name === `calmer-${name}`).prompt]) {
      assert.equal(text.includes("needs the GitHub tracker"), marked, name);
    }
  }
});

test("split and contribute are explicit only in every client and no other command is", async () => {
  const files = await generate(REPO_ROOT);
  const omp = JSON.parse(files.get(OMP_FILE)).commands;
  for (const name of USER_COMMANDS) {
    const explicit = name === "split" || name === "contribute";
    assert.equal(/^disable-model-invocation: true$/m.test(frontmatter(files.get(claudePath(name)))), explicit, name);
    assert.equal(/Use it only when the user types/.test(files.get(codexPath(name))), explicit, name);
    assert.equal(omp.find((entry) => entry.name === `calmer-${name}`).explicitOnly, explicit, name);
  }
});

test("the OMP list names every command as calmer-<cmd> and marks init for the native form", async () => {
  const list = JSON.parse((await generate(REPO_ROOT)).get(OMP_FILE));
  assert.deepEqual(list.commands.map((entry) => entry.name), USER_COMMANDS.map((name) => `calmer-${name}`));
  assert.deepEqual(list.commands.filter((entry) => entry.dialog !== undefined).map((entry) => entry.name), ["calmer-init"]);
  assert.equal(list.argsToken, "{args}");
  for (const entry of list.commands) assert.ok(entry.prompt.includes("{args}") && entry.description !== "", entry.name);
});

test("a new description in a command's meta reaches all three surfaces and no other file is edited", async (t) => {
  const root = fixtureRoot(t, { work: { summary: "old words", description: "carry the new words" } });
  const files = await generate(root);
  const omp = JSON.parse(files.get(OMP_FILE)).commands.find((entry) => entry.name === "calmer-work");
  for (const text of [files.get(claudePath("work")), files.get(codexPath("work")), omp.description]) assert.ok(text.includes("Carry the new words."), text);
  assert.ok(!files.get(claudePath("work")).includes("old words"));
});

test("a meta that needs the tracker marks its surface, and an empty needs list unmarks it", async (t) => {
  const root = fixtureRoot(t, { release: { summary: "s", description: "hand it back", needs: ["github"] }, init: { summary: "s", description: "pick settings", needs: [] } });
  const files = await generate(root);
  assert.ok(files.get(claudePath("release")).includes("Hand it back. Needs the GitHub tracker."));
  assert.ok(files.get(claudePath("init")).includes("Pick settings."));
  assert.ok(!files.get(claudePath("init")).includes("needs the GitHub tracker"));
});

test("a command file that exports no meta falls back to the text of the table", async (t) => {
  const root = tmpDir(t, "surfaces-bare-");
  mkdirSync(join(root, SCRIPT_COMMANDS), { recursive: true });
  writeFileSync(join(root, SCRIPT_COMMANDS, "status.mjs"), "export async function run() { return 0; }\n");
  const files = await generate(root);
  assert.ok(files.get(claudePath("status")).includes("Show which work needs you"));
});

test("no generated text names a harness-only tool, a raw review read or a heredoc commit", async () => {
  const files = await generate(REPO_ROOT);
  for (const [path, text] of files) {
    assert.doesNotMatch(text, /xd:\/\/|AskUserQuestion|request_user_input|ExitPlanMode|SendMessage/, path);
    assert.doesNotMatch(text, /gh pr view|gh api|gh run view|git commit/, path);
  }
});

test("a policy file keeps the explicit Codex skills from being picked up without a request", async () => {
  const files = await generate(REPO_ROOT);
  for (const name of ["split", "contribute"]) assert.equal(files.get(codexPolicyPath(name)), "policy:\n  allow_implicit_invocation: false\n");
  assert.equal(files.has(codexPolicyPath("init")), false);
});

test("on Claude Code only the main skill is listed: every thin skill is hidden from the model and from the menu", async () => {
  const files = await generate(REPO_ROOT);
  for (const name of USER_COMMANDS) {
    const head = frontmatter(files.get(codexPath(name)));
    assert.match(head, /^disable-model-invocation: true$/m, name);
    assert.match(head, /^user-invocable: false$/m, name);
  }
  const folders = readdirSync(join(REPO_ROOT, "plugins/calmer/skills"), { withFileTypes: true }).filter((entry) => entry.isDirectory());
  const visible = folders.filter((entry) => {
    const head = frontmatter(readFileSync(join(REPO_ROOT, "plugins/calmer/skills", entry.name, "SKILL.md"), "utf8"));
    return !/^user-invocable: false$/m.test(head) && !/^disable-model-invocation: true$/m.test(head);
  });
  assert.deepEqual(visible.map((entry) => entry.name), ["calmer"]);
});

test("a new command file that declares all three surfaces gets them and no other file is edited", async (t) => {
  const root = fixtureRoot(t, { frobnicate: { summary: "frob it", description: "frob the thing", usage: "calmer frobnicate <thing>", surfaces: ["claude", "omp", "codex"] } });
  const files = await generate(root);
  assert.ok(files.get(claudePath("frobnicate")).includes("Frob the thing."));
  assert.ok(files.get(claudePath("frobnicate")).includes("calmer frobnicate $ARGUMENTS"));
  assert.ok(files.get(codexPath("frobnicate")).includes("$calmer:calmer-frobnicate"));
  const entry = JSON.parse(files.get(OMP_FILE)).commands.find((item) => item.name === "calmer-frobnicate");
  assert.equal(entry.argumentHint, "<thing>");
  assert.deepEqual([...files.keys()].filter((path) => path.includes("frobnicate")).sort(), [claudePath("frobnicate"), codexPath("frobnicate")]);
});

test("a command with surfaces none, a partial list or none at all gets no surface", async (t) => {
  const root = fixtureRoot(t, { quiet: { summary: "q", surfaces: "none" }, half: { summary: "h", surfaces: ["claude", "omp"] }, bare: { summary: "b" } });
  const keys = [...(await generate(root)).keys()];
  for (const name of ["quiet", "half", "bare"]) assert.ok(!keys.some((path) => path.includes(`calmer-${name}/`) || path.endsWith(`/${name}.md`)), name);
});
