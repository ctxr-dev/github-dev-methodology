import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { exportCommit } from "../tools/gate/export.mjs";
import { ompRecipe, writeRecipeFiles } from "../helpers/fake-model/recipes.mjs";
import { startFakeModel } from "../helpers/fake-model/server.mjs";
import { scripted } from "../helpers/fake-model/turns.mjs";
import { HAS_OMP, runAsync } from "./lib/omp-run.mjs";
import { HANG_GUARD_MS } from "./lib/sandbox.mjs";

const REPO = new URL("../../", import.meta.url).pathname;
const CATALOG = { name: "calmer-test", owner: { name: "test" }, plugins: [{ name: "calmer", source: "./plugins/calmer", description: "install proof", category: "development" }] };

const omp = (recipe, args) => spawnSync(recipe.command, args, { cwd: recipe.cwd, env: recipe.env, encoding: "utf8", timeout: HANG_GUARD_MS });

test("the OMP surface installs from a clean export in a throwaway home and its extension runs from the installed copy", { skip: !HAS_OMP && "omp is not installed" }, async (t) => {
  const exported = exportCommit({ cwd: REPO, commit: "HEAD" });
  t.after(exported.cleanup);
  const root = realpathSync(mkdtempSync(join(tmpdir(), "omp-install-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const market = join(root, "market");
  mkdirSync(join(market, ".claude-plugin"), { recursive: true });
  cpSync(join(exported.dir, "plugins", "calmer"), join(market, "plugins", "calmer"), { recursive: true });
  writeFileSync(join(market, ".claude-plugin", "marketplace.json"), JSON.stringify(CATALOG));
  const home = join(root, "home");
  const project = join(home, "proj");
  mkdirSync(project, { recursive: true });
  mkdirSync(join(home, ".calmer", "state"), { recursive: true });
  writeFileSync(join(home, ".calmer.configured"), `${join(home, ".calmer")}\n`);
  const fake = await startFakeModel({ script: scripted([{ tool: { name: "bash", input: { command: "ls" } } }, { text: "done" }]) });
  t.after(() => fake.close());
  const recipe = ompRecipe({ home, project, baseUrl: fake.url });
  writeRecipeFiles(home, recipe);
  assert.equal(omp(recipe, ["plugin", "marketplace", "add", market]).status, 0);
  assert.equal(omp(recipe, ["plugin", "install", "calmer@calmer-test"]).status, 0);
  assert.match(omp(recipe, ["plugin", "list", "--json"]).stdout, /calmer@calmer-test/);
  const run = await runAsync(recipe.command, recipe.args, { cwd: recipe.cwd, env: recipe.env });
  assert.equal(run.status, 0, run.stderr);
  const state = join(home, ".calmer", "state");
  for (const name of ["hook-pre.omp", "hook-post.omp"]) assert.ok(existsSync(join(state, name)), `the installed extension judged and masked: ${name}`);
  assert.equal(existsSync(join(state, "hook-failed.omp")), false, "the installed extension loaded without a failure");
});
