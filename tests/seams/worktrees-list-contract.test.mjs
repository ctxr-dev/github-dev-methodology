import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { CONTRACT_VALIDATORS } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/core-seams.mjs";
import { compileSchema } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { createOutput, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { listAll } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/list.mjs";
import { git, makeEnv } from "../worktrees/lib/env.mjs";
import { REPO_ROOT, SKILL_DIR, writeFiles } from "./lib/tmp.mjs";

afterEach(() => resetMasker());

const FOLDER = join(REPO_ROOT, "tests/fixtures/contracts");
const readJson = (...parts) => JSON.parse(readFileSync(join(FOLDER, ...parts), "utf8"));
const entry = readJson("index.json").payloads.find((payload) => payload.name === "worktrees-list");
const SKILL_SENTENCE = "Print the output of `status`, `worktrees list`, every preview and every `doctor` table exactly as Calmer printed it. Never sum it up or reword it.";
const SECTIONS = ["leased", "untracked", "remote", "foreign"];
const HEADINGS = ["leased worktrees:", "untracked worktrees:", "remote-only pull requests of mine:", "foreign worktrees:"];

function problemsOf(value) {
  const checks = [compileSchema(readJson("schemas", entry.schema)), ...(entry.validator === undefined ? [] : [CONTRACT_VALIDATORS[entry.validator]])];
  return checks.flatMap((check) => check(value));
}

function configured(t) {
  const env = makeEnv(t);
  env.account = join(env.base, "account");
  writeFiles(env.account, { ".calmer.configured": `${env.home}\n` });
  const saved = { GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM };
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" });
  t.after(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  return env;
}

async function dispatch(env, argv) {
  const out = [];
  const err = [];
  const output = createOutput({ out: (text) => out.push(text), err: (text) => err.push(text), masker: { mask: (text) => text } });
  const makeContext = (base) => ({ ...base, accountHome: env.account, cwd: env.repo, env: { CLAUDE_CODE_SESSION_ID: "sess-list-1" } });
  const code = await main(argv, { output, makeContext });
  return { code, out: out.join(""), err: err.join("") };
}

async function populated(t) {
  const env = configured(t);
  assert.equal((await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1"])).code, 0);
  git(env.repo, "worktree", "add", "-q", "-b", "loose", join(env.home, "worktrees/github.com/acme/widgets/loose"));
  mkdirSync(join(env.repo, ".claude/worktrees/stray"), { recursive: true });
  return env;
}

test("the worktrees-list payload has an index entry that names a schema and a golden file", () => {
  assert.ok(entry !== undefined, "worktrees-list is not in index.json");
  assert.equal(entry.schema, "worktrees-list.schema.json");
  assert.equal(entry.golden, "worktrees-list.json");
});

test("the worktrees-list golden validates and each section holds one row", () => {
  const golden = readJson(entry.golden);
  assert.deepEqual(problemsOf(golden), []);
  assert.deepEqual(Object.keys(golden.data), [...SECTIONS, "alerts"]);
  for (const section of SECTIONS) assert.equal(golden.data[section].length, 1, section);
});

test("a missing column, a column of another name and a wrong value are named", () => {
  const golden = readJson(entry.golden);
  const change = (path, make) => {
    const copy = structuredClone(golden);
    make(path.split(".").reduce((node, key) => node[key], copy));
    return problemsOf(copy);
  };
  assert.ok(change("data.leased.0", (row) => delete row.epoch).some((problem) => problem.includes("data.leased[0].epoch is missing")));
  assert.ok(change("data.leased.0", (row) => { row.colour = "blue"; }).some((problem) => problem.includes("data.leased[0].colour is not allowed")));
  assert.ok(change("data.leased.0", (row) => { row.state = "lost"; }).some((problem) => problem.includes("data.leased[0].state must be one of")));
  assert.ok(change("data.foreign.0", (row) => { row.size = "big"; }).some((problem) => problem.includes("data.foreign[0].size must be a number")));
  assert.ok(change("data", (data) => delete data.remote).some((problem) => problem.includes("data.remote is missing")));
});

test("the real worktrees list --json output validates and every section has the columns of the golden", async (t) => {
  const env = await populated(t);
  const listed = await dispatch(env, ["worktrees", "list", "--json"]);
  assert.deepEqual([listed.code, listed.err], [0, ""]);
  const real = JSON.parse(listed.out);
  assert.deepEqual(problemsOf(real), []);
  const golden = readJson(entry.golden);
  for (const section of ["leased", "untracked", "foreign"]) {
    assert.ok(real.data[section].length > 0, `${section} has no real row`);
    for (const row of real.data[section]) assert.deepEqual(Object.keys(row).sort(), Object.keys(golden.data[section][0]).sort(), section);
  }
});

test("the remote-only rows that the list reads from the host have the columns of the golden", async (t) => {
  const env = configured(t);
  const evidence = { openPullsOfMine: async () => [{ branch: "feat/elsewhere", number: 41, title: "Elsewhere" }] };
  const table = await listAll({ ...env.kit(), evidence });
  assert.deepEqual(problemsOf({ proto: 1, ok: true, data: table, warnings: [], errors: [] }), []);
  assert.deepEqual(Object.keys(table.remote[0]).sort(), Object.keys(readJson(entry.golden).data.remote[0]).sort());
});

test("the printed table keeps the four headings in order and the leased row in its fixed column order", async (t) => {
  const env = await populated(t);
  const printed = (await dispatch(env, ["worktrees", "list"])).out.split("\n");
  const at = HEADINGS.map((heading) => printed.indexOf(heading));
  assert.ok(at.every((index) => index >= 0), `a heading is missing: ${at}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  const path = join(env.home, "worktrees/github.com/acme/widgets/feat-abc-1");
  assert.equal(printed[at[0] + 1], `  ABC-1 held feat/abc-1 ${path} epoch 2`);
  assert.equal(printed[at[1] + 1], `  loose ${join(env.home, "worktrees/github.com/acme/widgets/loose")}`);
});

test("the skill sentence that says to print the list verbatim is in SKILL.md exactly once, as a line of its own list", () => {
  const lines = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8").split("\n").filter((line) => line.includes("`worktrees list`"));
  assert.equal(lines.length, 1);
  assert.ok(lines[0].startsWith("- "), lines[0]);
  assert.ok(lines[0].includes(SKILL_SENTENCE), lines[0]);
});
