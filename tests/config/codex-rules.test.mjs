import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SCRIPT_PATH } from "../../plugins/calmer/skills/calmer/scripts/core/init/codex-inputs.mjs";
import { renderCodexRules } from "../../plugins/calmer/skills/calmer/scripts/core/init/codex-rules.mjs";
import { calmer } from "./lib/dispatch.mjs";
import { globalFile, read, tmpDir, world } from "./lib/world.mjs";

const STALE = "# written by an older calmer\n";
const rendered = (global = {}, more = {}) => renderCodexRules({ global, scriptPath: SCRIPT_PATH, ...more }).text;

function setup(t, { rules = STALE, extra = {} } = {}) {
  const account = tmpDir(t, "cfg-account-");
  const file = join(account, ".codex", "rules", "calmer.rules");
  mkdirSync(join(account, ".codex", "rules"), { recursive: true });
  if (rules !== null) writeFileSync(file, rules);
  return { ctx: world(t, { account, env: {}, ...extra }), account, file };
}

async function change(ctx, scope, key, value) {
  const preview = await calmer(ctx, ["config", "set", "--scope", scope, key, value, "--json"]);
  assert.equal(preview.exit, 4);
  return calmer(ctx, ["config", "set", "--apply", JSON.parse(preview.out).data.preview.id, "--json"]);
}

const data = (result) => JSON.parse(result.out).data;

test("a global permissions change re-renders the Codex rules file that exists", async (t) => {
  const { ctx, file } = setup(t);
  const applied = await change(ctx, "global", "permissions.push", "never");
  assert.equal(applied.exit, 0);
  assert.equal(readFileSync(file, "utf8"), rendered({ "permissions.push": "never" }));
  assert.deepEqual(data(applied).codexRules, { status: "updated", path: file });
  assert.equal(read(globalFile(ctx.home)).set["permissions.push"], "never");
});

test("a later global change keeps the earlier entries and adds the merge rules", async (t) => {
  const { ctx, file } = setup(t);
  await change(ctx, "global", "permissions.push", "never");
  await change(ctx, "global", "permissions.merge", "scoped");
  const expected = rendered({ "permissions.push": "never", "permissions.merge": "scoped" });
  assert.equal(readFileSync(file, "utf8"), expected);
  assert.ok(expected.includes('"merge"'));
});

test("the apply line says the file was updated", async (t) => {
  const { ctx, file } = setup(t);
  const preview = await calmer(ctx, ["config", "set", "--scope", "global", "permissions.pr", "never", "--json"]);
  const applied = await calmer(ctx, ["config", "set", "--apply", JSON.parse(preview.out).data.preview.id]);
  assert.equal(applied.exit, 0);
  assert.ok(applied.out.includes(`Updated the Codex rules file ${file}.`));
});

test("a file the user declined stays absent and the setting is still saved", async (t) => {
  const { ctx, account, file } = setup(t, { rules: null });
  const applied = await change(ctx, "global", "permissions.push", "never");
  assert.equal(applied.exit, 0);
  assert.equal(existsSync(file), false);
  assert.deepEqual(data(applied).codexRules, { status: "absent", path: file });
  assert.equal(existsSync(join(account, ".codex", "rules", "calmer.rules")), false);
  assert.equal(read(globalFile(ctx.home)).set["permissions.push"], "never");
});

test("a project entry and a key that is no lock never reach the file", async (t) => {
  const { ctx, file } = setup(t);
  await change(ctx, "repo", "permissions.push", "never");
  await change(ctx, "global", "size.limit", "250");
  assert.equal(readFileSync(file, "utf8"), STALE);
  const repo = await change(ctx, "repo", "permissions.pr", "never");
  assert.equal(data(repo).codexRules, undefined);
});

test("the script path and the template of the context are the ones the file is rendered with", async (t) => {
  const scriptPath = "/opt/plugin/skills/calmer/scripts/calmer.mjs";
  const template = "# custom header\n{{rules}}\n";
  const { ctx, file } = setup(t, { extra: { scriptPath, template } });
  await change(ctx, "global", "permissions.commit", "never");
  assert.equal(readFileSync(file, "utf8"), renderCodexRules({ global: { "permissions.commit": "never" }, scriptPath, template }).text);
});

test("an absolute CODEX_HOME moves the file that is refreshed, and the account folder is left alone", async (t) => {
  const codexHome = tmpDir(t, "cfg-codex-home-");
  mkdirSync(join(codexHome, "rules"), { recursive: true });
  writeFileSync(join(codexHome, "rules", "calmer.rules"), STALE);
  const { ctx, file } = setup(t, { extra: { env: { CODEX_HOME: codexHome } } });
  await change(ctx, "global", "permissions.push", "never");
  assert.equal(readFileSync(join(codexHome, "rules", "calmer.rules"), "utf8"), rendered({ "permissions.push": "never" }));
  assert.equal(readFileSync(file, "utf8"), STALE);
});
