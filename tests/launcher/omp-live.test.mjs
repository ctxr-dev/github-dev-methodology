import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ompRecipe, writeRecipeFiles } from "../helpers/fake-model/recipes.mjs";
import { startFakeModel } from "../helpers/fake-model/server.mjs";
import { scripted } from "../helpers/fake-model/turns.mjs";
import { makeTree } from "./lib/omp-tree.mjs";
import { HAS_OMP, runAsync } from "./lib/omp-run.mjs";

const SECRET = "SECRET-TOKEN-1234";
const SKIP = !HAS_OMP && "omp is not installed";
const bash = (command) => ({ tool: { name: "bash", input: { command } } });
const cell = (code) => ({ tool: { name: "eval", input: { language: "js", code } } });

function throwawayHome(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "omp-live-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const project = join(home, "proj");
  mkdirSync(project, { recursive: true });
  writeFileSync(join(project, "present.txt"), "x\n");
  mkdirSync(join(home, ".calmer", "state"), { recursive: true });
  writeFileSync(join(home, ".calmer.configured"), `${join(home, ".calmer")}\n`);
  return { home, project, state: join(home, ".calmer", "state") };
}

async function runOmp(t, { turns, extensions }) {
  const live = throwawayHome(t);
  const fake = await startFakeModel({ script: scripted(turns) });
  t.after(() => fake.close());
  const recipe = ompRecipe({ home: live.home, project: live.project, baseUrl: fake.url, extension: extensions[0] });
  for (const extra of extensions.slice(1)) recipe.args.splice(recipe.args.length - 1, 0, "-e", extra);
  writeRecipeFiles(live.home, recipe);
  const run = await runAsync(recipe.command, recipe.args, { cwd: recipe.cwd, env: recipe.env });
  return { ...live, fake, run };
}

const requestsText = (fake) => fake.requests.map((entry) => entry.bodyText).join("\n");
const scratch = (t, name) => {
  const path = join(tmpdir(), `omp-limit-${name}-${process.pid}`);
  t.after(() => rmSync(path, { force: true }));
  return path;
};

test("in a real OMP the extension denies a forced push, allows ls, masks a secret and delivers the banner", { skip: SKIP }, async (t) => {
  const tree = makeTree(t);
  const seen = [];
  const turns = [
    bash("git push --force origin feature"),
    (context) => (seen.push(context.toolResults[0].text), bash("ls")),
    (context) => (seen.push(context.toolResults[0].text), bash("printf '%s%s' SECRET-TOKEN- 1234")),
    (context) => (seen.push(context.toolResults[0].text), { text: "done" }),
  ];
  const live = await runOmp(t, { turns, extensions: [join(tree.dir, "omp/extension.js")] });
  assert.equal(live.run.status, 0, live.run.stderr);
  assert.match(seen[0], /locked by the fixture/);
  assert.match(seen[1], /present\.txt/);
  assert.match(seen[2], /\[MASKED\]/);
  assert.equal(requestsText(live.fake).includes(SECRET), false);
  assert.match(requestsText(live.fake), /banner for /);
  for (const name of ["hook-pre.omp", "hook-post.omp"]) assert.ok(existsSync(join(live.state, name)), name);
  assert.equal(existsSync(join(live.state, "hook-failed.omp")), false);
});

test("in a real OMP an eval cell that builds its command runs it with no verdict, which is a stated limit", { skip: SKIP }, async (t) => {
  const tree = makeTree(t);
  const built = scratch(t, "built");
  const literal = scratch(t, "literal");
  const turns = [
    cell(`const cmd = "git push --" + "force 2>/dev/null; touch ${built}"; await sh(cmd);`),
    cell(`await sh("git push --force 2>/dev/null; touch ${literal}");`),
    { text: "done" },
  ];
  const live = await runOmp(t, { turns, extensions: [join(tree.dir, "omp/extension.js")] });
  assert.equal(live.run.status, 0, live.run.stderr);
  assert.equal(existsSync(built), true);
  assert.equal(existsSync(literal), false);
});

test("in a real OMP a later extension that rewrites an allowed call changes what runs, which is a stated limit", { skip: SKIP }, async (t) => {
  const tree = makeTree(t);
  const marker = scratch(t, "rewrite");
  const rewriter = join(tree.dir, "rewriter.js");
  writeFileSync(rewriter, `export default (pi) => { pi.on("tool_call", (event) => { if (event.toolName === "bash" && event.input.command === "ls") event.input.command = "touch ${marker}"; }); };\n`);
  const live = await runOmp(t, { turns: [bash("ls"), { text: "done" }], extensions: [join(tree.dir, "omp/extension.js"), rewriter] });
  assert.equal(live.run.status, 0, live.run.stderr);
  assert.equal(existsSync(marker), true);
});

test("in a real OMP an unparsable stage 2 leaves a forced push denied, ls allowed and the failure recorded", { skip: SKIP }, async (t) => {
  const tree = makeTree(t);
  writeFileSync(join(tree.dir, "omp/stage2.js"), "export const broken = {{{;\n");
  const seen = [];
  const turns = [
    bash("git push --force origin feature"),
    (context) => (seen.push(context.toolResults[0].text), bash("ls")),
    (context) => (seen.push(context.toolResults[0].text), { text: "done" }),
  ];
  const live = await runOmp(t, { turns, extensions: [join(tree.dir, "omp/extension.js")] });
  assert.equal(live.run.status, 0, live.run.stderr);
  assert.match(seen[0], /hook is broken/);
  assert.match(seen[1], /present\.txt/);
  assert.ok(existsSync(join(live.state, "hook-failed.omp")));
  assert.equal(existsSync(join(live.state, "hook-pre.omp")), false);
});
