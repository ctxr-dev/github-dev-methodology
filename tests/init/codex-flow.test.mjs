import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import { test } from "node:test";
import { SCRIPT_PATH } from "../../plugins/calmer/skills/calmer/scripts/core/init/codex-inputs.mjs";
import { renderCodexRules } from "../../plugins/calmer/skills/calmer/scripts/core/init/codex-rules.mjs";
import { calmer } from "./lib/dispatch.mjs";
import { NOW, REPO, fullRegistry, world } from "./lib/flow.mjs";
import { tmpDir } from "./lib/world.mjs";

const rendered = (global = {}, extra = {}) => renderCodexRules({ global, scriptPath: SCRIPT_PATH, ...extra }).text;
const rulesFile = (w) => join(w.account, ".codex", "rules", "calmer.rules");
const yes = (w, option = "add") => w.answer(["Q5.6", option]);
const text = (result) => result.lines.join("\n");

function codexWorld(t, options = {}) {
  const w = world(t, { identity: REPO, registry: fullRegistry(), ...options });
  mkdirSync(join(w.account, ".codex"), { recursive: true });
  return w;
}

async function writeRules(w, answers = yes(w), more = {}) {
  const preview = await w.run(["--answers", answers, ...(more.layer ? ["--layer", more.layer] : [])]);
  assert.equal(preview.exit, 4);
  const applied = await w.run(["--apply", preview.data.preview.id]);
  assert.equal(applied.exit, 0);
  return applied;
}

test("Q5.6 is asked only when the Codex folder exists and offers add, leave and the default", async (t) => {
  const w = world(t, { identity: REPO, registry: fullRegistry() });
  const asked = async () => (await w.run(["--categories", "permissions", "--questions"])).data.questions.find((item) => item.id === "Q5.6");
  assert.equal(await asked(), undefined);
  mkdirSync(join(w.account, ".codex"));
  const question = await asked();
  assert.deepEqual(question.options.map((option) => [option.id, option.default === true]), [["inherit", false], ["add", true], ["leave", false]]);
  assert.equal(question.overridden, false);
});

test("an answer to Q5.6 without a Codex folder is refused and nothing is created", async (t) => {
  const w = world(t, { identity: REPO, registry: fullRegistry() });
  const refused = await w.run(["--answers", yes(w)]);
  assert.equal(refused.exit, 2);
  assert.match(text(refused), /Q5\.6 is not asked here/);
  assert.equal(existsSync(join(w.account, ".codex")), false);
  assert.equal(w.layer("repo"), undefined);
});

test("the yes at Q5.6 shows a preview with the path and writes nothing until --apply", async (t) => {
  const w = codexWorld(t);
  const preview = await w.run(["--answers", yes(w)]);
  assert.equal(preview.exit, 4);
  assert.ok(text(preview).includes(`the Codex rules file ${rulesFile(w)}`));
  assert.match(text(preview), /calmer init --apply [0-9a-f]{16}/);
  assert.deepEqual(preview.data.preview.touches, [{ type: "path", ref: rulesFile(w) }]);
  assert.equal(preview.data.preview.codexRules.action, "create");
  assert.deepEqual(preview.data.preview.codexRules.rules.map((rule) => rule.decision), ["forbidden", "forbidden", "forbidden", "forbidden"]);
  assert.equal(existsSync(rulesFile(w)), false);
  assert.equal(existsSync(join(w.account, ".codex", "rules")), false);
  assert.equal(w.layer("repo"), undefined);
  const applied = await w.run(["--apply", preview.data.preview.id]);
  assert.equal(applied.exit, 0);
  assert.equal(readFileSync(rulesFile(w), "utf8"), rendered());
  assert.ok(text(applied).includes(`Wrote the Codex rules file ${rulesFile(w)}`));
  assert.deepEqual(applied.data.codexRules, { status: "created", path: rulesFile(w) });
  assert.equal(w.layer("repo").active, true);
  assert.deepEqual(w.layer("repo").set, {});
  assert.equal((await w.run(["--apply", preview.data.preview.id])).exit, 1);
});

test("Calmer's default, the first option, is a yes as well", async (t) => {
  const w = codexWorld(t);
  const preview = await w.run(["--answers", yes(w, "inherit")]);
  assert.equal(preview.exit, 4);
  await w.run(["--apply", preview.data.preview.id]);
  assert.equal(readFileSync(rulesFile(w), "utf8"), rendered());
});

test("the no at Q5.6 writes no file, shows no preview and saves no setting", async (t) => {
  const w = codexWorld(t);
  const result = await w.run(["--answers", yes(w, "leave")]);
  assert.equal(result.exit, 0);
  assert.equal(result.data.preview, undefined);
  assert.equal(existsSync(join(w.account, ".codex", "rules")), false);
  assert.deepEqual(w.layer("repo").set, {});
});

test("only a global entry reaches the file: a project never stays out, a global never and merge entry go in", async (t) => {
  const w = codexWorld(t);
  await writeRules(w, w.answer(["Q5.0", "own-mix"], ["Q5.2", "never"], ["Q5.6", "add"]));
  assert.equal(w.layer("repo").set["permissions.push"], "never");
  assert.equal(readFileSync(rulesFile(w), "utf8"), rendered());
  const global = await w.run(["--layer", "global", "--answers", w.answer(["Q5.0", "own-mix"], ["Q5.2", "never"], ["Q5.3", "scoped"], ["Q5.6", "add"])]);
  assert.equal(global.exit, 4);
  assert.equal(global.data.preview.codexRules.action, "update");
  assert.deepEqual(global.data.preview.touches.map((touch) => touch.ref), ["permissions.push", "permissions.merge", rulesFile(w)]);
  assert.equal(readFileSync(rulesFile(w), "utf8"), rendered());
  assert.equal((await w.run(["--apply", global.data.preview.id])).exit, 0);
  assert.equal(readFileSync(rulesFile(w), "utf8"), rendered({ "permissions.push": "never", "permissions.merge": "scoped" }));
});

test("the file is derived from the settings the answers leave behind, so an unset global entry drops its rule", async (t) => {
  const w = codexWorld(t);
  await writeRules(w, w.answer(["Q5.0", "own-mix"], ["Q5.2", "never"], ["Q5.6", "add"]), { layer: "global" });
  assert.equal(readFileSync(rulesFile(w), "utf8"), rendered({ "permissions.push": "never" }));
  await writeRules(w, w.answer(["Q5.0", "own-mix"], ["Q5.2", "inherit"], ["Q5.6", "add"]), { layer: "global" });
  assert.equal(readFileSync(rulesFile(w), "utf8"), rendered());
});

test("a file that already holds the derived text needs no preview and is left as it is", async (t) => {
  const w = codexWorld(t);
  await writeRules(w);
  const before = readFileSync(rulesFile(w), "utf8");
  const again = await w.run(["--answers", yes(w)]);
  assert.equal(again.exit, 0);
  assert.ok(text(again).includes(`The Codex rules file ${rulesFile(w)} is already up to date.`));
  assert.equal(readFileSync(rulesFile(w), "utf8"), before);
});

test("an absolute CODEX_HOME replaces the account's .codex folder for the question and the file", async (t) => {
  const codexHome = tmpDir(t, "codex-home-");
  const w = world(t, { identity: REPO, registry: fullRegistry(), extra: { env: { CODEX_HOME: codexHome } } });
  assert.equal(existsSync(join(w.account, ".codex")), false);
  await writeRules(w);
  assert.equal(readFileSync(join(codexHome, "rules", "calmer.rules"), "utf8"), rendered());
  assert.equal(existsSync(join(w.account, ".codex")), false);
});

test("a script path and a template given in the context are the ones the file is rendered with", async (t) => {
  const scriptPath = "/opt/plugin/skills/calmer/scripts/calmer.mjs";
  const template = "# custom header\n{{rules}}\n";
  const w = codexWorld(t, { extra: { scriptPath, template } });
  await writeRules(w);
  const written = readFileSync(rulesFile(w), "utf8");
  assert.equal(written, renderCodexRules({ global: {}, scriptPath, template }).text);
  assert.ok(written.startsWith("# custom header\n"));
  assert.ok(written.includes(JSON.stringify(scriptPath)));
});

test("by default the file names the calmer.mjs that is running, by its absolute path", () => {
  assert.equal(isAbsolute(SCRIPT_PATH), true);
  assert.equal(basename(SCRIPT_PATH), "calmer.mjs");
  assert.equal(existsSync(SCRIPT_PATH), true);
});

test("an expired preview and a preview of another repository write no file", async (t) => {
  const w = codexWorld(t);
  const { data } = await w.run(["--answers", yes(w)]);
  const late = await w.run(["--apply", data.preview.id], { now: NOW + 31 * 60 * 1000 });
  assert.equal(late.exit, 1);
  const foreign = await w.run(["--apply", data.preview.id], { identity: { host: "github.com", owner: "acme", repo: "gadgets" } });
  assert.equal(foreign.exit, 1);
  assert.equal(existsSync(rulesFile(w)), false);
});

test("a Codex folder that vanishes before --apply leaves no file and says so", async (t) => {
  const w = codexWorld(t);
  const { data } = await w.run(["--answers", yes(w)]);
  rmSync(join(w.account, ".codex"), { recursive: true });
  const applied = await w.run(["--apply", data.preview.id]);
  assert.equal(applied.exit, 0);
  assert.deepEqual(applied.data.codexRules, { status: "no-codex-folder", path: rulesFile(w) });
  assert.match(text(applied), /found no Codex folder/);
  assert.equal(existsSync(join(w.account, ".codex")), false);
});

test("calmer init writes the Codex rules through the dispatcher into the temporary account folder only", async (t) => {
  const w = codexWorld(t);
  const preview = await calmer(w, ["init", "--answers", yes(w), "--json"]);
  assert.equal(preview.exit, 4);
  const { id } = JSON.parse(preview.out).data.preview;
  const applied = await calmer(w, ["init", "--apply", id, "--json"]);
  assert.equal(applied.exit, 0);
  const { codexRules } = JSON.parse(applied.out).data;
  assert.deepEqual(codexRules, { status: "created", path: rulesFile(w) });
  assert.ok(codexRules.path.startsWith(`${w.account}/`));
  assert.equal(readFileSync(rulesFile(w), "utf8"), rendered());
});
