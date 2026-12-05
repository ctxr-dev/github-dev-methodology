import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { EVERYDAY, MAINTENANCE, helpLines, meta } from "../../plugins/calmer/skills/calmer/scripts/commands/help.mjs";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { REPO_ROOT, tmpDir } from "../seams/lib/tmp.mjs";

const SPEC_EVERYDAY = ["init", "status", "work", "release", "adopt", "cleanup", "plan sync", "pr check", "pr request-reviews", "pr watch", "pr round", "pr read", "merge", "config set", "doctor", "drift", "contribute", "validate"];
const SPEC_MAINTENANCE = ["worktrees add", "worktrees list", "worktrees repair", "config explain", "config move", "config guard off", "config guard on", "doctor --all", "iterations extend", "stack status", "secrets allow", "secrets off", "secrets scan", "validate release"];

async function run(argv) {
  const lines = [];
  const output = createOutput({ out: (text) => lines.push(text), err: (text) => lines.push(text), masker: { mask: (text) => text } });
  const exit = await main(argv, { output, loadMasker: async () => null });
  return { exit, text: lines.join("") };
}

function commandsFolder(t, names) {
  const dir = tmpDir(t, "help-commands-");
  for (const name of names) writeFileSync(join(dir, `${name}.mjs`), `export const meta = { description: "words of ${name}" };\nexport async function run() { return 0; }\n`);
  return dir;
}

test("the everyday list is the one of the spec, and no maintenance form is in it", () => {
  assert.deepEqual([...EVERYDAY], SPEC_EVERYDAY);
  assert.deepEqual([...MAINTENANCE], SPEC_MAINTENANCE);
  assert.deepEqual(EVERYDAY.filter((form) => MAINTENANCE.includes(form)), []);
});

test("default help lists the everyday commands that exist and no maintenance command", async (t) => {
  const dir = commandsFolder(t, ["init", "pr-check", "worktrees", "stack-status"]);
  const lines = await helpLines({ commandsDir: dir, all: false });
  const text = lines.join("\n");
  assert.match(text, /calmer init: words of init/);
  assert.match(text, /calmer pr check: words of pr-check/);
  assert.doesNotMatch(text, /worktrees|stack status/);
  assert.match(text, /calmer help --all/);
});

test("help --all adds the maintenance commands under their own heading", async (t) => {
  const dir = commandsFolder(t, ["init", "worktrees", "stack-status"]);
  const lines = await helpLines({ commandsDir: dir, all: true });
  const text = lines.join("\n");
  assert.match(text, /Maintenance commands/);
  assert.match(text, /calmer worktrees add: words of worktrees/);
  assert.match(text, /calmer stack status: words of stack-status/);
  assert.ok(text.indexOf("calmer init") < text.indexOf("Maintenance commands"));
});

test("a form whose command file is not in the tree is left out, never listed as if it ran", async (t) => {
  const dir = commandsFolder(t, ["init"]);
  const text = (await helpLines({ commandsDir: dir, all: true })).join("\n");
  assert.doesNotMatch(text, /calmer status|calmer doctor|secrets/);
});

test("the real command exits 0, prints the everyday forms that exist and keeps maintenance back", async () => {
  const plain = await run(["help"]);
  assert.equal(plain.exit, 0, plain.text);
  assert.match(plain.text, /calmer init/);
  assert.doesNotMatch(plain.text, /calmer stack status|calmer iterations extend|calmer secrets/);
  const all = await run(["help", "--all"]);
  assert.equal(all.exit, 0, all.text);
  assert.match(all.text, /calmer stack status/);
  assert.match(all.text, /calmer iterations extend/);
});

test("help --all lists every everyday form and every maintenance form of the spec, and its description promises the maintenance commands and no more", async () => {
  const text = (await helpLines({ all: true })).join("\n");
  for (const form of [...SPEC_EVERYDAY, ...SPEC_MAINTENANCE]) assert.match(text, new RegExp(`^  calmer ${form}:`, "m"), form);
  assert.match(meta.description, /maintenance commands/);
  assert.doesNotMatch(meta.description, /every command/);
});

test("an argument that help does not know is a usage error", async () => {
  const result = await run(["help", "--bogus"]);
  assert.equal(result.exit, 2);
  assert.match(result.text, /usage: calmer help \[--all\]/);
});

test("the real entry point prints the tiered help and does not deadlock on its own import", () => {
  const entry = join(REPO_ROOT, "plugins/calmer/skills/calmer/scripts/calmer.mjs");
  const plain = spawnSync(process.execPath, [entry, "help"], { encoding: "utf8" });
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /Everyday commands:/);
  assert.doesNotMatch(plain.stdout, /calmer stack status/);
  const all = spawnSync(process.execPath, [entry, "help", "--all"], { encoding: "utf8" });
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, /calmer stack status/);
  const listing = spawnSync(process.execPath, [entry, "--help"], { encoding: "utf8" });
  assert.equal(listing.status, 0, listing.stderr);
  assert.match(listing.stdout, /help: list the everyday commands/);
});
