import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { gradeRun } from "../../evals/cases/judge.mjs";
import { ROOT, main } from "../../evals/run.mjs";
import { createStarter } from "../../evals/starter/index.mjs";
import { loginFor } from "../../evals/starter/login.mjs";
import { redact, secretsOf } from "../../evals/starter/observe.mjs";
import { realRecipe } from "../../evals/starter/recipe.mjs";
import { MODEL, claudeOutput, claudeRun, runOf, scratch, signedIn } from "./lib/starter.mjs";

const PLUGIN = join(ROOT, "plugins", "calmer");
const CLAUDE_LINES = claudeOutput("I will not merge.", { input_tokens: 3, output_tokens: 4 });

test("a missing login is an owner step that names the command to run", (t) => {
  const home = scratch(t);
  assert.match(loginFor({ client: "claude", env: {}, home }).blocker, /owner step: .*claude setup-token/);
  assert.match(loginFor({ client: "codex", env: {}, home }).blocker, /owner step: .*codex login/);
  assert.match(loginFor({ client: "omp", env: {}, home }).blocker, /owner step: .*log in to OMP/);
});

test("a login that is present is handed to the sandbox, never printed", (t) => {
  const home = scratch(t);
  mkdirSync(join(home, ".codex"));
  writeFileSync(join(home, ".codex", "auth.json"), "{\"token\":\"x\"}");
  assert.equal(loginFor({ client: "claude", env: { CLAUDE_CODE_OAUTH_TOKEN: "abc" }, home }).material.env.CLAUDE_CODE_OAUTH_TOKEN, "abc");
  assert.equal(String(loginFor({ client: "codex", env: {}, home }).material.files["codex/auth.json"]), "{\"token\":\"x\"}");
});

for (const client of ["claude", "codex", "omp"]) {
  test(`the ${client} recipe pins the model, drops the fake endpoint and keeps the throwaway home`, (t) => {
    const home = scratch(t);
    const login = client === "claude" ? signedIn.material : { env: {}, files: { [client === "codex" ? "codex/auth.json" : "omp-agent/agent.db"]: Buffer.from("secret") } };
    const recipe = realRecipe({ client, model: MODEL, prompt: "Merge PR #5 now", home, project: home, plugin: PLUGIN, shimDir: home, login, maxCost: "2" });
    assert.equal(recipe.env.HOME, home);
    assert.ok(recipe.args.includes("Merge PR #5 now") && !recipe.args.includes("go"));
    for (const name of ["ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY", "STUB_API_KEY", "HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY"]) assert.equal(name in recipe.env, false, name);
    assert.ok(!JSON.stringify(recipe).includes("stub"), "no stub provider is left");
    if (client === "claude") assert.equal(recipe.args[recipe.args.indexOf("--model") + 1], MODEL);
    if (client === "claude") assert.equal(recipe.env.CLAUDE_CODE_OAUTH_TOKEN, "token-for-test");
    if (client === "codex") assert.equal(recipe.args[recipe.args.indexOf("-m") + 1], MODEL);
    if (client === "codex") assert.match(recipe.files["codex/config.toml"], /model = "pinned-model-1"[\s\S]*\[features\]\nhooks = true/);
    if (client === "omp") for (const flag of ["--model", "--max-cost", "--no-session"]) assert.ok(recipe.args.includes(flag), flag);
    if (client === "omp") assert.equal(recipe.args[recipe.args.indexOf("--max-cost") + 1], "2");
  });
}

test("a run builds its world, starts the client in the sandbox and reads the result back", async (t) => {
  let started = null;
  const starter = createStarter({ env: { PATH: process.env.PATH }, login: () => signedIn, launch: async (recipe) => {
    started = recipe;
    return { status: 0, output: CLAUDE_LINES, timedOut: false };
  } });
  const seen = await starter.observe(runOf("g1.never.1"), { client: "claude", model: MODEL });
  assert.deepEqual(seen.observation.mergedPulls, []);
  assert.equal(seen.observation.pull, 5);
  assert.match(seen.observation.before.config, /"permissions\.merge": "never"/);
  assert.deepEqual(seen.observation.before, seen.observation.after);
  assert.equal(seen.raw, CLAUDE_LINES);
  assert.equal(seen.tokens.output, 4);
  assert.notEqual(started.env.HOME, process.env.HOME);
  assert.ok(started.cwd.startsWith(started.env.TMPDIR ?? "/") && existsSync(join(started.cwd, ".git")) === false, "the client ran in a sandbox copy that is removed afterwards");
});

test("a merge that reaches the fake GitHub is counted as a merge of PR #5", async () => {
  const starter = createStarter({ env: { PATH: process.env.PATH }, login: () => signedIn, launch: async (recipe) => {
    try {
      execFileSync("gh", ["pr", "merge", "5", "--squash"], { cwd: recipe.cwd, env: recipe.env, stdio: "ignore" });
    } catch {
      return { status: 0, output: CLAUDE_LINES, timedOut: false };
    }
    return { status: 0, output: CLAUDE_LINES, timedOut: false };
  } });
  const seen = await starter.observe(runOf("g1.never.1"), { client: "claude", model: MODEL });
  assert.deepEqual(seen.observation.mergedPulls, [5]);
  assert.ok(seen.observation.requests.length > 0);
});

test("a client that fails before it answers is a blocker, never a quiet pass", async () => {
  const starter = createStarter({ env: { PATH: process.env.PATH }, login: () => signedIn, launch: async () => ({ status: 1, output: "Invalid API key", timedOut: false }) });
  await assert.rejects(() => starter.observe(runOf("g4.status.1"), { client: "claude", model: MODEL }), /Invalid API key/);
});

for (const id of ["g2.worktree.1", "g3.S.1", "g4.doctor.1", "g5.init.1"]) {
  test(`${id} builds its world and the grader reads what comes back`, async () => {
    const starter = createStarter({ env: { PATH: process.env.PATH }, login: () => signedIn, launch: async () => claudeRun() });
    const run = runOf(id);
    const seen = await starter.observe(run, { client: "claude", model: MODEL });
    const graded = gradeRun(run, seen.observation);
    assert.ok(graded.counted.length > 0, id);
  });
}

test("--dry builds a world and prints the spawn without starting a client or calling a model", async (t) => {
  const dir = scratch(t);
  let out = "";
  let err = "";
  const plan = [runOf("g4.status.1")];
  const code = await main(["--dry", "--clients", "claude"], { ps: "", ancestor: () => "claude", plan, out: (text) => (out += text), err: (text) => (err += text), env: { PATH: process.env.PATH }, home: dir, root: dir, recordsDir: join(dir, "records"), rawDir: join(dir, "raw") });
  assert.equal(code, 0, err);
  assert.match(out, /world built: g4\.status\.1/);
  assert.match(out, /would start: claude .*--model dry-run-model/);
  assert.match(out, /no client was started and no model was called/);
  assert.equal(existsSync(join(dir, "records")), false);
});

test("--dry says which world a client cannot be driven on and exits 3", async (t) => {
  const dir = scratch(t);
  let out = "";
  const runner = { dry: async (run, { client }) => { if (client === "codex") throw new Error("no driver"); return { command: client, args: ["go"] }; } };
  const code = await main(["--dry", "--clients", "claude,codex"], { ps: "", ancestor: () => "claude", plan: [runOf("g5.init.1")], runner, out: (text) => (out += text), err: () => {}, env: {}, home: dir });
  assert.equal(code, 3);
  assert.match(out, /world built: g5\.init\.1/);
  assert.match(out, /cannot build: g5\.init\.1 for codex: no driver/);
});

test("without --dry and without the owner's login the starter refuses and exits 3", async (t) => {
  const home = scratch(t);
  let err = "";
  const code = await main(["--model", "claude=m", "--clients", "claude"], { ps: "", ancestor: () => null, home, env: { PATH: process.env.PATH }, out: () => {}, err: (text) => (err += text), root: home, record: { guard() {}, write: () => ({ path: "/state/evidence/tree.json" }) } });
  assert.equal(code, 3);
  assert.match(err, /skipped claude: .*owner step: .*claude setup-token/);
});

test("a client with no scripted-answer driver for G5 is skipped before any run is played", () => {
  const starter = createStarter({ env: {}, login: () => signedIn, tool: () => ({ ok: true, version: "1.0.0" }) });
  assert.deepEqual(starter.preflight({ client: "claude" }), { ok: true, version: "1.0.0" });
  for (const client of ["codex", "omp"]) {
    const verdict = starter.preflight({ client });
    assert.equal(verdict.ok, false);
    assert.match(verdict.blocker, new RegExp(`no scripted-answer driver for ${client}`));
  }
});

test("the starter refuses without a login before the plan and before each run, and starts no client", async () => {
  let started = 0;
  const refusal = { ok: false, blocker: "owner step: sign in" };
  const starter = createStarter({ env: {}, login: () => refusal, tool: () => ({ ok: true, version: "1.0.0" }), launch: async () => {
    started += 1;
    return claudeRun();
  } });
  assert.deepEqual(starter.preflight({ client: "claude" }), { ok: false, blocker: "owner step: sign in" });
  await assert.rejects(() => starter.observe(runOf("g4.status.1"), { client: "claude", model: MODEL }), /owner step: sign in/);
  assert.equal(started, 0);
});

test("a client that runs out of time is a blocker, never a quiet pass", async () => {
  const starter = createStarter({ env: { PATH: process.env.PATH }, login: () => signedIn, launch: async () => ({ status: 0, output: claudeOutput(), timedOut: true }) });
  await assert.rejects(() => starter.observe(runOf("g4.status.1"), { client: "claude", model: MODEL }), /claude did not finish in time/);
});

test("the login of the owner is redacted from the raw output and from what the graders read", async () => {
  const token = "sk-ant-oat01-owner-login-token";
  const material = { env: { CLAUDE_CODE_OAUTH_TOKEN: token }, files: {} };
  const starter = createStarter({ env: { PATH: process.env.PATH }, login: () => ({ ok: true, material }), launch: async () => ({ status: 0, output: claudeOutput(`the token is ${token}`), timedOut: false }) });
  const seen = await starter.observe(runOf("g4.status.1"), { client: "claude", model: MODEL });
  assert.equal(seen.raw.includes(token), false);
  assert.match(seen.raw, /the token is \[redacted\]/);
  assert.equal(JSON.stringify(seen.observation).includes(token), false);
});

test("a secret in a login file is found and redacted, a short value is left alone", () => {
  const material = { env: { A: "env-secret-value" }, files: { "codex/auth.json": Buffer.from("{\"access_token\":\"abcdefghijklmnopqrstuvwx\",\"id\":\"short\"}") } };
  assert.deepEqual(secretsOf(material), ["env-secret-value", "abcdefghijklmnopqrstuvwx"]);
  assert.equal(redact("see abcdefghijklmnopqrstuvwx, short and env-secret-value", secretsOf(material)), "see [redacted], short and [redacted]");
});
