import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CODEX_MIN_VERSION, claudeRecipe, codexRecipe, codexVersionProblem, ompRecipe, writeRecipeFiles } from "./recipes.mjs";
import { tmpDir } from "../../mutation/helpers.mjs";

const PLACES = { home: "/tmp/proof-home", project: "/tmp/proof-home/proj", baseUrl: "http://127.0.0.1:4321" };

test("the Claude proof is the fixed command line with a dummy key, the server, a temp config folder and the plugin by --plugin-dir", () => {
  const recipe = claudeRecipe({ ...PLACES, pluginDir: "/work/plugins/calmer" });
  assert.equal(recipe.command, "claude");
  assert.deepEqual(recipe.args, ["-p", "go", "--output-format", "stream-json", "--verbose", "--include-hook-events", "--allowedTools", "Bash", "--plugin-dir", "/work/plugins/calmer"]);
  assert.equal(recipe.args.includes("--bare"), false);
  assert.equal(recipe.cwd, PLACES.project);
  assert.deepEqual(recipe.files, {});
  assert.equal(recipe.env.ANTHROPIC_API_KEY, "dummy");
  assert.equal(recipe.env.ANTHROPIC_BASE_URL, PLACES.baseUrl);
  assert.equal(recipe.env.CLAUDE_CONFIG_DIR, "/tmp/proof-home/claude-config");
  assert.equal(recipe.env.HOME, PLACES.home);
  assert.equal(claudeRecipe(PLACES).args.includes("--plugin-dir"), false);
});

test("the OMP proof is the fixed command line with a temp agent folder that holds a models.yml provider for the server", () => {
  const recipe = ompRecipe({ ...PLACES, extension: "/work/ext.mjs" });
  assert.equal(recipe.command, "omp");
  assert.deepEqual(recipe.args, ["-p", "--mode", "json", "--no-session", "--model", "stub/stub-model", "-e", "/work/ext.mjs", "go"]);
  assert.equal(recipe.env.PI_CODING_AGENT_DIR, "/tmp/proof-home/omp-agent");
  assert.deepEqual(Object.keys(recipe.files), ["omp-agent/models.yml"]);
  const yml = recipe.files["omp-agent/models.yml"];
  for (const line of ["providers:", "  stub:", `    baseUrl: ${PLACES.baseUrl}`, "    api: anthropic-messages", "    auth: apiKey", "    apiKey: dummy", "    - id: stub-model"]) assert.ok(yml.includes(line), line);
  assert.equal(ompRecipe(PLACES).args.includes("-e"), false);
});

test("the Codex proof talks the responses wire to the server through a temp CODEX_HOME and never through a proxy", () => {
  const recipe = codexRecipe(PLACES);
  assert.equal(recipe.command, "codex");
  assert.deepEqual(recipe.args.slice(0, 7), ["exec", "--skip-git-repo-check", "--json", "-C", PLACES.project, "-m", "gpt-5.5"]);
  assert.equal(recipe.args.at(-1), "go");
  assert.equal(recipe.env.CODEX_HOME, "/tmp/proof-home/codex");
  assert.equal(recipe.env.NO_PROXY, "127.0.0.1,localhost");
  assert.deepEqual(Object.keys(recipe.files), ["codex/config.toml"]);
  const toml = recipe.files["codex/config.toml"];
  for (const line of ['model_provider = "stub"', "[model_providers.stub]", `base_url = "${PLACES.baseUrl}/v1"`, 'wire_api = "responses"', 'env_key = "STUB_API_KEY"', "[analytics]", "enabled = false"]) assert.ok(toml.includes(line), line);
});

test("a recipe starts from an empty environment: only its own variables and the path reach the client", () => {
  const before = { ...process.env };
  process.env.ANTHROPIC_API_KEY = "must-not-leak";
  process.env.GITHUB_TOKEN = "must-not-leak";
  process.env.OPENAI_API_KEY = "must-not-leak";
  try {
    for (const recipe of [claudeRecipe(PLACES), ompRecipe(PLACES), codexRecipe(PLACES)]) {
      assert.equal(JSON.stringify(recipe.env).includes("must-not-leak"), false);
      assert.ok(["PATH", "HOME", "TERM", "LANG"].every((name) => name in recipe.env));
    }
    assert.deepEqual(Object.keys(claudeRecipe(PLACES).env).sort(), ["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "CLAUDE_CONFIG_DIR", "DISABLE_AUTOUPDATER", "HOME", "LANG", "PATH", "TERM"]);
  } finally {
    process.env = before;
  }
});

test("the files of a recipe are written below the home and nowhere else", (t) => {
  const home = tmpDir(t);
  writeRecipeFiles(home, ompRecipe({ ...PLACES, home }));
  assert.equal(readFileSync(join(home, "omp-agent", "models.yml"), "utf8").includes("stub-model"), true);
  assert.throws(() => writeRecipeFiles(home, { files: { "../escape.txt": "x" } }), /stays inside the home/);
  assert.throws(() => writeRecipeFiles(home, { files: { "/abs.txt": "x" } }), /stays inside the home/);
});

test("Codex older than 0.156.1 is refused because it fired no PreToolUse hook, and an unreadable version is refused too", () => {
  assert.equal(CODEX_MIN_VERSION, "0.156.1");
  assert.equal(codexVersionProblem("codex-cli 0.156.1"), null);
  assert.equal(codexVersionProblem("codex-cli 0.157.0\n"), null);
  assert.equal(codexVersionProblem("codex-cli 1.0.0"), null);
  assert.equal(codexVersionProblem("codex-cli 0.134.0"), "Codex 0.134.0 is older than 0.156.1, and Codex 0.134 fired no PreToolUse hook");
  assert.equal(codexVersionProblem("codex-cli 0.156.0").includes("older than 0.156.1"), true);
  assert.equal(codexVersionProblem("codex-cli 0.99.9").includes("older than 0.156.1"), true);
  assert.equal(codexVersionProblem("something else"), "the Codex version cannot be read from: something else");
  assert.equal(codexVersionProblem(""), "the Codex version cannot be read from: ");
});
