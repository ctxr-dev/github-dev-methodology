import assert from "node:assert/strict";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { EXIT, main, readRulesets, rulesetFindings, tarballFindings } from "../tools/release/integrity.mjs";

const MAIN_RULES = ["pull_request", "non_fast_forward", "deletion"];

const mainRuleset = (overrides = {}) => ({
  id: 1,
  name: "main",
  target: "branch",
  enforcement: "active",
  bypass_actors: [],
  current_user_can_bypass: "never",
  conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
  rules: MAIN_RULES.map((type) => ({ type })),
  ...overrides,
});

const tagRuleset = (overrides = {}) => mainRuleset({
  id: 2,
  name: "tags",
  target: "tag",
  conditions: { ref_name: { include: ["refs/tags/v*"], exclude: [] } },
  rules: [{ type: "update" }, { type: "deletion" }],
  ...overrides,
});

const reply = (stdout, status = 0, stderr = "") => ({ status, stdout, stderr, error: null });

function fakeGh(rulesets, { listed = rulesets.map(({ id, name }) => ({ id, name })), failOn = null } = {}) {
  const calls = [];
  const run = (command, args) => {
    calls.push([command, ...args]);
    if (failOn && args.join(" ").includes(failOn)) return reply("", 1, "HTTP 403: Resource not accessible\nmore");
    const detail = rulesets.find(({ id }) => args[1].endsWith(`/rulesets/${id}`));
    return reply(JSON.stringify(detail ?? listed));
  };
  return { run, calls };
}

const runMain = async (argv, deps) => {
  const io = bufferIo({ cwd: process.cwd() });
  const code = await main(argv, io, deps);
  return { code, out: io.stdout(), err: io.stderr() };
};

test("two active rulesets with no bypass and the three main rules have no finding", () => {
  assert.deepEqual(rulesetFindings([mainRuleset(), tagRuleset()]), []);
});

test("M79: the main ruleset is refused when it asks for a required status check", () => {
  const withChecks = mainRuleset({ rules: [...MAIN_RULES, "required_status_checks"].map((type) => ({ type })) });
  assert.deepEqual(rulesetFindings([withChecks, tagRuleset()]), ["the main ruleset names a required status check, and nothing reports one on a pull request here"]);
});

test("M79: the main ruleset is refused with no pull-request rule, with a force-push through or with a deletion through", () => {
  const without = (type) => mainRuleset({ rules: MAIN_RULES.filter((rule) => rule !== type).map((rule) => ({ type: rule })) });
  assert.deepEqual(rulesetFindings([without("pull_request"), tagRuleset()]), ["the main ruleset has no pull-request rule"]);
  assert.deepEqual(rulesetFindings([without("non_fast_forward"), tagRuleset()]), ["the main ruleset lets a force-push through: it has no non_fast_forward rule"]);
  assert.deepEqual(rulesetFindings([without("deletion"), tagRuleset()]), ["the main ruleset lets a deletion through: it has no deletion rule"]);
});

test("rules of two rulesets that both target main add up", () => {
  const split = [mainRuleset({ rules: [{ type: "pull_request" }] }), mainRuleset({ id: 3, name: "more", rules: [{ type: "non_fast_forward" }, { type: "deletion" }] }), tagRuleset()];
  assert.deepEqual(rulesetFindings(split), []);
});

test("C184: a ruleset that is not active, lists a bypass actor or can be bypassed by the caller is named", () => {
  for (const [name, change, expected] of [
    ["disabled", { enforcement: "disabled" }, /enforcement is disabled, not active/],
    ["evaluate", { enforcement: "evaluate" }, /enforcement is evaluate, not active/],
    ["a bypass actor", { bypass_actors: [{ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }] }, /1 bypass actor\(s\) listed/],
    ["a caller that can bypass", { current_user_can_bypass: "always" }, /current_user_can_bypass is always, not never/],
    ["a caller that can bypass on a pull request", { current_user_can_bypass: "pull_requests_only" }, /not never/],
  ]) {
    assert.match(rulesetFindings([mainRuleset(change), tagRuleset()]).join("\n"), expected, `main with ${name}`);
    assert.match(rulesetFindings([mainRuleset(), tagRuleset(change)]).join("\n"), expected, `tags with ${name}`);
  }
});

test("C184: a missing main ruleset or tag ruleset stops the release, and a ruleset for other refs does not count", () => {
  assert.deepEqual(rulesetFindings([tagRuleset()]).slice(0, 1), ["no ruleset targets main"]);
  assert.deepEqual(rulesetFindings([mainRuleset()]), ["no ruleset targets the v* tags"]);
  const feature = mainRuleset({ conditions: { ref_name: { include: ["refs/heads/feat/*"], exclude: [] } } });
  assert.ok(rulesetFindings([feature, tagRuleset()]).includes("no ruleset targets main"));
  assert.deepEqual(rulesetFindings([]), ["no ruleset targets main", "no ruleset targets the v* tags"]);
});

test("a ruleset that includes the default branch but excludes main does not protect main", () => {
  const excluded = mainRuleset({ conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: ["refs/heads/main"] } } });
  assert.ok(rulesetFindings([excluded, tagRuleset()]).includes("no ruleset targets main"));
});

test("readRulesets lists the rulesets and reads each one in full", () => {
  const gh = fakeGh([mainRuleset(), tagRuleset()]);
  assert.deepEqual(readRulesets(gh.run).map(({ name }) => name), ["main", "tags"]);
  assert.deepEqual(gh.calls.map((call) => call.join(" ")), [
    "gh api repos/{owner}/{repo}/rulesets?per_page=100",
    "gh api repos/{owner}/{repo}/rulesets/1",
    "gh api repos/{owner}/{repo}/rulesets/2",
  ]);
});

test("a token that cannot read the rulesets makes the tool exit 3 and name the owner reading them", async () => {
  const blind = mainRuleset();
  delete blind.current_user_can_bypass;
  const noFields = await runMain(["--rulesets"], { run: fakeGh([blind, tagRuleset()]).run });
  assert.equal(noFields.code, EXIT.unreadable);
  assert.match(noFields.err, /cannot show that nobody can bypass it: the owner reads it in the browser/);
  const forbidden = await runMain(["--rulesets"], { run: fakeGh([mainRuleset()], { failOn: "rulesets" }).run });
  assert.equal(forbidden.code, EXIT.unreadable);
  assert.match(forbidden.err, /gh api repos\/\{owner\}\/\{repo\}\/rulesets\?per_page=100 failed with exit 1: HTTP 403/);
  assert.equal(forbidden.out, "");
});

test("a gh that cannot run, a reply that is not JSON and a reply that is not a list each exit 3", async () => {
  const missing = await runMain(["--rulesets"], { run: () => ({ status: null, stdout: "", stderr: "", error: new Error("spawn gh ENOENT") }) });
  assert.deepEqual([missing.code, /gh could not run: spawn gh ENOENT/.test(missing.err)], [EXIT.unreadable, true]);
  const text = await runMain(["--rulesets"], { run: () => reply("<html>") });
  assert.match(text.err, /the list of rulesets is not valid JSON/);
  const object = await runMain(["--rulesets"], { run: () => reply("{}") });
  assert.match(object.err, /the list of rulesets is not a JSON array/);
});

test("--rulesets exits 0 and says what it checked, or exits 1 and lists every finding on stderr", async () => {
  const good = await runMain(["--rulesets"], { run: fakeGh([mainRuleset(), tagRuleset()]).run });
  assert.deepEqual(good, { code: EXIT.ok, out: "ok: rulesets\n", err: "" });
  const bad = await runMain(["--rulesets"], { run: fakeGh([mainRuleset({ enforcement: "disabled" }), tagRuleset({ bypass_actors: [{ actor_id: 1 }] })]).run });
  assert.equal(bad.code, EXIT.findings);
  assert.equal(bad.out, "");
  assert.equal(bad.err.trim().split("\n").length, 2);
});

test("the package contents rule refuses tests, fixtures, evals and credential files", () => {
  const files = [
    "package.json", "plugins/calmer/skills/calmer/SKILL.md",
    "plugins/calmer/skills/calmer/assets/data/secrets/manifest.json", "plugins/calmer/skills/calmer/assets/data/secrets/NOTICE.md",
    "plugins/calmer/skills/calmer/assets/data/secrets/rules/aws.json",
  ];
  assert.deepEqual(tarballFindings(files), []);
  for (const [path, say] of [
    ["tests/seams/data.test.mjs", "tests"], ["plugins/calmer/x.test.mjs", "tests"],
    ["plugins/calmer/skills/calmer/scripts/tests/helper.mjs", "tests"], ["plugins/calmer/tests/helper.mjs", "tests"],
    ["plugins/calmer/fixtures/a.json", "fixtures"], ["evals/BARS.md", "the evals folder"], ["evals/raw/run.jsonl", "the evals folder"],
    ["plugins/calmer/evals/raw/run.jsonl", "the evals folder"], ["plugins/calmer/skills/calmer/references/evals/BARS.md", "the evals folder"],
    [".env", "credential files"], [".npmrc", "credential files"], ["deploy/id_ed25519", "credential files"], ["certs/server.pem", "credential files"], ["secrets.key", "credential files"],
  ]) {
    assert.deepEqual(tarballFindings([...files, path]), [`the tarball holds ${say}: ${path}`], path);
  }
  for (const path of ["plugins/calmer/references/evals-guide.md", "plugins/calmer/assets/latests/a.json", "plugins/calmer/attests/a.json", "plugins/calmer/skills/calmer/references/contests.md"]) {
    assert.deepEqual(tarballFindings([...files, path]), [], path);
  }
});

test("the package contents rule asks for the pattern data, its manifest and its notices", () => {
  const data = "plugins/calmer/skills/calmer/assets/data/secrets";
  assert.deepEqual(tarballFindings(["package.json"]), [
    "the tarball lacks the pattern data under assets/data/secrets",
    "the tarball lacks the manifest of the pattern data",
    "the tarball lacks the notices of the pattern data",
  ]);
  assert.deepEqual(tarballFindings([`${data}/manifest.json`, `${data}/rules/a.json`]), ["the tarball lacks the notices of the pattern data"]);
  assert.deepEqual(tarballFindings([`${data}/NOTICES.md`, `${data}/rules/a.json`]), ["the tarball lacks the manifest of the pattern data"]);
});

test("a long list of offending files is cut to three names and a count", () => {
  const many = Array.from({ length: 5 }, (_, index) => `tests/a${index}.mjs`);
  assert.match(tarballFindings(many)[0], /^the tarball holds tests: tests\/a0\.mjs, tests\/a1\.mjs, tests\/a2\.mjs and 2 more$/);
});

test("--tarball reads the dry-run file list of npm pack and applies the contents rule", async () => {
  const packed = (paths) => JSON.stringify([{ files: paths.map((path) => ({ path })) }]);
  const data = "plugins/calmer/skills/calmer/assets/data/secrets";
  const calls = [];
  const run = (paths) => (command, args) => (calls.push([command, ...args]), reply(packed(paths)));
  const good = await runMain(["--tarball"], { run: run(["package.json", `${data}/manifest.json`, `${data}/NOTICE`, `${data}/r.json`]) });
  assert.deepEqual(good, { code: EXIT.ok, out: "ok: tarball file list\n", err: "" });
  assert.deepEqual(calls[0], ["npm", "pack", "--ignore-scripts", "--dry-run", "--json"]);
  const bad = await runMain(["--tarball"], { run: run(["package.json", "tests/x.test.mjs"]) });
  assert.equal(bad.code, EXIT.findings);
  assert.match(bad.err, /the tarball holds tests: tests\/x\.test\.mjs/);
  const empty = await runMain(["--tarball"], { run: () => reply("[]") });
  assert.equal(empty.code, EXIT.unreadable);
  assert.match(empty.err, /holds no file list/);
});

test("an unknown flag, no flag, --write alone and --pack with no file print the usage and exit 2", async () => {
  for (const argv of [[], ["--nope"], ["--rulesets", "--nope"], ["--write"], ["--rulesets", "--write"], ["--pack"], ["--pack", "--rulesets"]]) {
    const result = await runMain(argv, { run: () => reply("[]") });
    assert.equal(result.code, EXIT.usage, argv.join(" "));
    assert.match(result.err, /^usage: node tests\/tools\/release\/integrity\.mjs /);
    assert.equal(result.out, "");
  }
});
