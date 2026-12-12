import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { COMBINED } from "./lib/bodies.mjs";
import { createFakeStore, planOf } from "./lib/fake-store.mjs";
import { manifestDir, tempDir } from "./lib/files.mjs";
import { children, issue } from "./lib/issues.mjs";
import { SKILL, load } from "./lib/load.mjs";

const plan = await load("commands/plan.mjs");
const validate = await load("commands/validate.mjs");
const { createFsAtomic, loadSinks } = await load("core/fs-atomic.mjs");
const { withTools } = await load("providers/github/work-items.mjs");
const identity = { host: "github.com", owner: "o", repo: "r" };
const atomic = () => createFsAtomic({ sinks: loadSinks(join(SKILL, "assets", "sinks")), masker: { mask: async (text) => text } });
const ctxFor = (store, home = tempDir("wi-home-"), extra = {}) => ({ workItems: withTools(store), identity, runtime: { home, atomic: atomic() }, ...extra });
const entry = (key, extra = {}) => ({ key, title: `Title ${key}`, ...extra });
const items = () => [entry("EPIC", { type: "Epic" }), entry("A", { parent: "EPIC" })];

function listStore(list, extra = {}) {
  return withTools({ list: async ({ states }) => list.filter((row) => states.includes(row.state)), preflight: async () => ({ types: new Map([["Epic", "T"]]) }), labels: async () => [], ...extra });
}

test("plan sync needs the GitHub tracker and reads no manifest without it", async () => {
  const result = await plan.run(["sync", "/nonexistent.json"], { workItems: null, identity });
  assert.equal(result.exit, 2);
  assert.match(result.lines[0], /runs only on the GitHub tracker/);
});

test("plan sync usage errors exit 2", async () => {
  for (const args of [[], ["sync"], ["sync", "a", "b"], ["sync", "a", "--bogus"], ["other", "a"]]) assert.equal((await plan.run(args, ctxFor(createFakeStore()))).exit, 2, args.join(" "));
});

test("a dry run writes no issue and no ledger file", async () => {
  const { path } = manifestDir(planOf(items()));
  const home = tempDir("wi-home-");
  const store = createFakeStore();
  const result = await plan.run(["sync", path, "--dry-run"], ctxFor(store, home));
  assert.equal(result.exit, 0);
  assert.equal(store.calls.includes("create"), false);
  assert.deepEqual(readdirSync(home), []);
  assert.match(result.lines.join("\n"), /would create EPIC/);
});

test("a sync writes the ledger in the plan-ledger folder of the repository layer, the only thing it adds to the home", async () => {
  const { path } = manifestDir(planOf(items()));
  const home = tempDir("wi-home-");
  const store = createFakeStore();
  const first = await plan.run(["sync", path], ctxFor(store, home));
  assert.equal(first.exit, 0);
  const file = join(home, "repos", "github.com", "o", "r", "plan-ledger", "p1.json");
  assert.ok(existsSync(file));
  assert.deepEqual(readdirSync(home), ["repos"]);
  const before = readFileSync(file, "utf8");
  const second = await plan.run(["sync", path], ctxFor(store, home));
  assert.match(second.lines.at(-1), /0 created, 0 adopted, 2 unchanged/);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal(store.issues.length, 2);
});

test("a manifest for another repository or with an escaping body_file creates nothing", async () => {
  const store = createFakeStore();
  const other = manifestDir(planOf(items(), { repo: "x/y" }));
  assert.equal((await plan.run(["sync", other.path], ctxFor(store))).exit, 2);
  const escaping = manifestDir(planOf([entry("A", { body_file: "../secret.md" })]));
  const result = await plan.run(["sync", escaping.path], ctxFor(store));
  assert.equal(result.exit, 1);
  assert.match(result.lines[0], /outside the manifest folder/);
  assert.deepEqual(store.calls, []);
});

test("a manifest names its repository in any case", async () => {
  const { path } = manifestDir(planOf(items(), { repo: "O/R" }));
  const result = await plan.run(["sync", path, "--dry-run"], ctxFor(createFakeStore()));
  assert.equal(result.exit, 0, result.lines.join("\n"));
});

test("validate usage and a missing tracker exit 2", async () => {
  for (const args of [[], ["bogus"], ["issues", "--state", "some"], ["issues", "--touched", "a,b"], ["issues", "--since", "soon"], ["tree"], ["tree", "abc"], ["issues", "--nope"]]) {
    assert.equal((await validate.run(args, { workItems: listStore([]) })).exit, 2, args.join(" "));
  }
  assert.equal((await validate.run(["issues"], { workItems: null })).exit, 2);
});

test("validate issues prints the success line only on exit 0 and names each failing issue", async () => {
  const good = await validate.run(["issues"], { workItems: listStore([issue(1)]) });
  assert.equal(good.exit, 0);
  assert.equal(good.lines.at(-1), "validate issues: ok");
  const bad = await validate.run(["issues"], { workItems: listStore([issue(1), issue(2, { body: "## Why\nx" })]) });
  assert.equal(bad.exit, 1);
  assert.match(bad.lines.join("\n"), /#2 AC001 fail/);
  assert.equal(bad.lines.at(-1), "validate issues: 1 failing");
  assert.ok(bad.lines.every((text) => !/ok$/.test(text) || text.startsWith("#")));
});

test("validate issues takes the form from the config and reads closed issues only with --state all", async () => {
  const closed = issue(3, { state: "CLOSED", body: "## Why\nx" });
  const store = listStore([issue(1), closed]);
  assert.equal((await validate.run(["issues"], { workItems: store })).exit, 0);
  assert.equal((await validate.run(["issues", "--state", "all"], { workItems: store })).exit, 1);
  const commands = issue(4, { body: "## Acceptance\n- [ ] `npm test` -> exit 0\n- [ ] UNCHANGED: `npm test` -> green on base\n", kind: "chore" });
  assert.equal((await validate.run(["issues"], { workItems: listStore([commands]), config: (key) => (key === "acceptance.form" ? "commands" : undefined) })).exit, 0);
});

const { loadProfiles } = await load("core/registry/profiles.mjs");
const profiles = loadProfiles(join(SKILL, "assets", "profiles"));
const profiled = (id) => ({ profile: id, profiles });
const chain = (length) => Array.from({ length }, (_, index) => issue(index + 1, { parent: index === 0 ? null : index }));

test("validate tree reports sizes, levels and the up chain", async () => {
  const store = listStore([issue(1), ...children(1, 90)]);
  const failed = await validate.run(["tree", "1"], { workItems: store, ...profiled("flow") });
  assert.equal(failed.exit, 1);
  assert.match(failed.lines.join("\n"), /TR002 fail[\s\S]*link a successor epic with Relates-to/);
  const ok = await validate.run(["tree", "https://github.com/o/r/issues/1"], { workItems: listStore([issue(1), issue(2, { parent: 1 })]), ...profiled("flow") });
  assert.equal(ok.exit, 0);
  const up = await validate.run(["tree", "2", "--up"], { workItems: listStore([issue(1), issue(2, { parent: 1, blockers: [{ number: 9, state: "OPEN" }] })]) });
  assert.deepEqual(up.lines, ["#2 <- #1", "#2 is blocked by open #9"]);
  assert.equal((await validate.run(["tree", "77"], { workItems: listStore([issue(1)]), ...profiled("flow") })).exit, 1);
});

test("validate tree reads the depth cap of the active profile: three levels without Initiative, four with it", async () => {
  const store = listStore(chain(4));
  for (const id of ["scrum", "solo", "oss-tracking", "flow"]) {
    const result = await validate.run(["tree", "1"], { workItems: store, ...profiled(id) });
    assert.equal(result.exit, 1, id);
    assert.match(result.lines.join("\n"), new RegExp(`TR003 fail[^\\n]*the ${id} profile allows at most 3`), id);
  }
  const roadmap = await validate.run(["tree", "1"], { workItems: store, ...profiled("initiative-roadmap") });
  assert.equal(roadmap.exit, 0);
});

test("validate tree at the fail size only reads: it calls the store to list and nothing else", async () => {
  const calls = [];
  const base = listStore([issue(1), ...children(1, 90)]);
  const store = new Proxy({}, { get: (_, name) => (typeof base[name] === "function" ? (...args) => (calls.push(name), base[name](...args)) : base[name]) });
  const result = await validate.run(["tree", "1"], { workItems: store, ...profiled("flow") });
  assert.equal(result.exit, 1);
  assert.deepEqual([...new Set(calls)].filter((name) => name !== "validateTree"), ["list"]);
});

test("validate tree reads a profile that has no tree sizes as not using the tracker", async () => {
  const result = await validate.run(["tree", "1"], { workItems: listStore([issue(1)]), ...profiled("branches-only") }).catch((error) => ({ exit: "threw", lines: [error.message] }));
  assert.equal(result.exit, 2);
  assert.match(result.lines[0], /does not use it/);
});

test("validate labels reports drift and --fix creates the locked labels and re-checks", async () => {
  const labels = [];
  const store = listStore([], { labels: async () => labels.map((label) => ({ ...label })), createLabel: async (label) => { labels.push(label); }, archiveLabel: async () => {} });
  const drift = await validate.run(["labels"], { workItems: store });
  assert.equal(drift.exit, 1);
  assert.match(drift.lines.join("\n"), /LB001 fail: the locked label needs-triage is missing/);
  const fixed = await validate.run(["labels", "--fix"], { workItems: store });
  assert.equal(fixed.exit, 0);
  assert.equal(labels.length, 11);
  assert.equal(fixed.lines.at(-1), "validate labels: ok");
});

test("a failed repair under --fix exits 1", async () => {
  const store = listStore([], { labels: async () => [], createLabel: async () => { throw new Error("HTTP 403"); }, archiveLabel: async () => {} });
  const result = await validate.run(["labels", "--fix"], { workItems: store });
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /create needs-triage failed: HTTP 403/);
});

test("the three commands leave the working tree clean and each reports only its own subject", async () => {
  const dir = tempDir("wi-git-");
  execFileSync("git", ["init", "-q"], { cwd: dir });
  const before = process.cwd();
  process.chdir(dir);
  try {
    const store = listStore([issue(1)], { labels: async () => [] });
    const issues = await validate.run(["issues"], { workItems: store });
    const tree = await validate.run(["tree", "1"], { workItems: store, ...profiled("flow") });
    const labels = await validate.run(["labels"], { workItems: store });
    assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: dir, encoding: "utf8" }), "");
    assert.ok(issues.lines.every((text) => !/\b(?:LB|TR)\d/.test(text)));
    assert.ok(tree.lines.every((text) => !/\b(?:LB|AC|R)\d/.test(text)));
    assert.ok(labels.lines.every((text) => !/\b(?:TR|AC|R)\d/.test(text)));
  } finally {
    process.chdir(before);
  }
  assert.ok(COMBINED.length > 0);
});
