import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { APPLY_EVERYWHERE_LINE, BEST_EFFORT_LINE, MERGE_RULES_LINE, PATH_UNKNOWN_LINE, PLACEHOLDER, PR_STEPS, RULES_FILE, TEMPLATE_PATH, checkRulesPath, codexRulesLines, hasMergeRules, pathDiffersLine, planCodexRules, refreshCodexRules, renderCodexRules, rulesPath, rulesPathOf, writeCodexRules } from "../../plugins/calmer/skills/calmer/scripts/core/init/codex-rules.mjs";
import { atomicFor, link, put, tmpDir } from "./lib/world.mjs";

const SCRIPT = "/opt/calmer/plugin/skills/calmer/scripts/calmer.mjs";
const render = (global, extra = {}) => renderCodexRules({ global, scriptPath: SCRIPT, ...extra });
const ids = (rendered) => rendered.rules.map((rule) => rule.id);
const decisions = (rendered) => Object.fromEntries(rendered.rules.map((rule) => [rule.id, rule.decision]));
const ALLOWLIST = ["secrets-allow", "secrets-allow-long"];
const CONTRIBUTE = ["contribute-send", "contribute-send-long"];
const ALWAYS = [...ALLOWLIST, ...CONTRIBUTE];
const ALWAYS_DECISIONS = Object.fromEntries(ALWAYS.map((id) => [id, "forbidden"]));
const MERGE = ["merge-gh", "merge-stack", "merge-calmer", "merge-calmer-long"];

test("no global entry gives the allowlist rule and the contribution send rule, each in its short and long forms, and nothing else", () => {
  for (const global of [undefined, null, {}]) {
    const rendered = render(global);
    assert.deepEqual(ids(rendered), ALWAYS);
    assert.equal(rendered.hasMergeRules, false);
    assert.deepEqual(decisions(rendered), ALWAYS_DECISIONS);
    assert.ok(!rendered.text.includes('"gh"'));
  }
});

test("a global merge or auto-merge entry of any value gives the merge rules and the prompt rule", () => {
  for (const key of ["permissions.merge", "permissions.auto_merge"]) {
    for (const value of ["scoped", "ask", "never", "autonomous"]) {
      const rendered = render({ [key]: value });
      assert.deepEqual(ids(rendered), [...ALWAYS, ...MERGE], `${key}=${value}`);
      assert.deepEqual(decisions(rendered), { ...ALWAYS_DECISIONS, "merge-gh": "forbidden", "merge-stack": "forbidden", "merge-calmer": "prompt", "merge-calmer-long": "prompt" });
      assert.equal(rendered.hasMergeRules, true);
    }
  }
  assert.deepEqual(ids(render({ "permissions.merge": null, "permissions.auto_merge": undefined })), ALWAYS);
});

test("a global push, pull request or commit of scoped or ask gives no rule", () => {
  for (const key of ["permissions.commit", "permissions.push", "permissions.pr"]) for (const value of ["scoped", "ask", "autonomous", "NEVER", "Never", ""]) assert.deepEqual(ids(render({ [key]: value })), ALWAYS, `${key}=${value}`);
});

test("a global never gives the forbidden rules for that action only", () => {
  assert.deepEqual(ids(render({ "permissions.commit": "never" })), [...ALWAYS, "commit-never"]);
  assert.deepEqual(ids(render({ "permissions.push": "never" })), [...ALWAYS, "push-never"]);
  const pr = render({ "permissions.pr": "never" });
  assert.equal(pr.rules.length, ALWAYS.length + 7);
  assert.deepEqual(pr.rules.slice(ALWAYS.length).map((rule) => rule.id), [...PR_STEPS.map((step) => `pr-${step}-never`), "pr-rerun-never"]);
  assert.ok(pr.rules.every((rule) => rule.decision === "forbidden"));
  assert.deepEqual(PR_STEPS, ["create", "ready", "comment", "review", "edit", "close"]);
  const everything = render({ "permissions.commit": "never", "permissions.push": "never", "permissions.pr": "never", "permissions.merge": "scoped" });
  assert.equal(everything.rules.length, 4 + 4 + 1 + 1 + 7);
});

test("a project never gives no rule, because only the global entries reach the file", () => {
  const layers = { global: {}, repo: { "permissions.commit": "never", "permissions.push": "never", "permissions.pr": "never", "permissions.merge": "never" } };
  assert.deepEqual(ids(render(layers.global)), ALWAYS);
  assert.ok(!render(layers.global).text.includes('"commit"'));
});

test("the rendered file holds one prefix_rule block per rule and fills the asset's placeholder exactly once", () => {
  const rendered = render({ "permissions.push": "never", "permissions.merge": "scoped" });
  assert.equal(rendered.text.split("prefix_rule(").length - 1, rendered.rules.length);
  assert.ok(!rendered.text.includes(PLACEHOLDER));
  assert.ok(rendered.text.endsWith("\n"));
  assert.ok(rendered.text.includes('pattern = ["calmer", "secrets", "allow"]'));
  assert.ok(rendered.text.includes(`pattern = ["node", "${SCRIPT}", "secrets", "allow"]`));
  assert.ok(rendered.text.includes('pattern = ["gh", "pr", "merge"]'));
  assert.ok(rendered.text.includes('pattern = ["git", "push"]'));
  assert.equal(readFileSync(TEMPLATE_PATH, "utf8").split(PLACEHOLDER).length, 2);
  assert.equal(RULES_FILE, "calmer.rules");
});

test("a path with spaces, quotes, dollar signs or backslashes is quoted exactly", () => {
  for (const scriptPath of ['/opt/my plugin/calmer.mjs', '/opt/my "plugin"/calmer.mjs', "/opt/we$&ird$1/calmer.mjs", "/opt/back\\slash/calmer.mjs"]) {
    const rendered = renderCodexRules({ global: {}, scriptPath });
    assert.equal(rulesPathOf(rendered.text), scriptPath);
  }
});

test("a relative path, a missing path or a control character in the path is refused", () => {
  for (const scriptPath of ["calmer.mjs", "./calmer.mjs", "", undefined, null, 5]) assert.throws(() => renderCodexRules({ global: {}, scriptPath }), RangeError, String(scriptPath));
  for (const scriptPath of ["/opt/a\nb/calmer.mjs", "/opt/a\u0000b/calmer.mjs", "/opt/a\u2028b/calmer.mjs", "/opt/a\tb/calmer.mjs"]) assert.throws(() => renderCodexRules({ global: {}, scriptPath }), RangeError);
});

test("the path in the file is the version-free path when the client offers one", () => {
  const rendered = renderCodexRules({ global: {}, scriptPath: "/cache/calmer/1.2.3/scripts/calmer.mjs", versionlessPath: "/cache/calmer/current/scripts/calmer.mjs" });
  assert.ok(rendered.text.includes("/cache/calmer/current/scripts/calmer.mjs"));
  assert.ok(!rendered.text.includes("1.2.3"));
});

test("the rules file is written only when the Codex folder exists and the user said yes", async (t) => {
  const account = tmpDir(t);
  const atomic = atomicFor();
  const planned = planCodexRules({ account, global: {}, scriptPath: SCRIPT });
  assert.equal(planned.path, join(account, ".codex/rules/calmer.rules"));
  assert.equal(planned.folderExists, false);
  assert.deepEqual(await writeCodexRules({ plan: planned, atomic, confirmed: true }), { status: "no-codex-folder", path: planned.path });
  assert.ok(!existsSync(join(account, ".codex")));
  put(join(account, ".codex/AGENTS.md"), "x");
  const plan = planCodexRules({ account, global: {}, scriptPath: SCRIPT });
  for (const confirmed of [false, undefined, "yes", 1, null]) assert.equal((await writeCodexRules({ plan, atomic, confirmed })).status, "not-confirmed", String(confirmed));
  assert.ok(!existsSync(plan.path));
  assert.equal((await writeCodexRules({ plan, atomic, confirmed: true })).status, "created");
  assert.equal(readFileSync(plan.path, "utf8"), plan.text);
  const again = planCodexRules({ account, global: {}, scriptPath: SCRIPT });
  assert.equal(again.action, "unchanged");
  assert.equal((await writeCodexRules({ plan: again, atomic, confirmed: true })).status, "unchanged");
});

test("a global change re-renders the file, and a file the user declined is never created", async (t) => {
  const account = tmpDir(t);
  const atomic = atomicFor();
  put(join(account, ".codex/AGENTS.md"), "x");
  const base = { account, scriptPath: SCRIPT, atomic };
  assert.deepEqual(await refreshCodexRules({ ...base, global: { "permissions.push": "never" } }), { status: "absent", path: join(account, ".codex/rules/calmer.rules") });
  assert.ok(!existsSync(join(account, ".codex/rules")));
  const plan = planCodexRules({ account, global: {}, scriptPath: SCRIPT });
  await writeCodexRules({ plan, atomic, confirmed: true });
  assert.ok(!readFileSync(plan.path, "utf8").includes('"git", "push"'));
  assert.equal((await refreshCodexRules({ ...base, global: { "permissions.push": "never" } })).status, "updated");
  assert.ok(readFileSync(plan.path, "utf8").includes('pattern = ["git", "push"]'));
  assert.equal((await refreshCodexRules({ ...base, global: { "permissions.push": "never" } })).status, "unchanged");
  assert.equal((await refreshCodexRules({ ...base, global: {} })).status, "updated");
  assert.ok(!readFileSync(plan.path, "utf8").includes('"git", "push"'));
});

test("a rules file that is a link is refused and its target is left alone", async (t) => {
  const account = tmpDir(t);
  const target = put(join(account, "target.txt"), "keep");
  link(target, join(account, ".codex/rules/calmer.rules"));
  await assert.rejects(refreshCodexRules({ account, scriptPath: SCRIPT, atomic: atomicFor(), global: { "permissions.push": "never" } }));
  assert.equal(readFileSync(target, "utf8"), "keep");
});

test("CODEX_HOME moves the file only when it is an absolute path", (t) => {
  const account = tmpDir(t);
  const custom = tmpDir(t);
  assert.equal(rulesPath({ account, env: { CODEX_HOME: custom } }), join(custom, "rules/calmer.rules"));
  for (const CODEX_HOME of ["relative/codex", "", undefined]) assert.equal(rulesPath({ account, env: { CODEX_HOME } }), join(account, ".codex/rules/calmer.rules"));
  assert.equal(planCodexRules({ account, env: { CODEX_HOME: custom }, scriptPath: SCRIPT }).folderExists, true);
});

test("the path in the file survives a plugin update when the client offers a version-free path, and is red otherwise", () => {
  const stable = "/cache/calmer/current/skills/calmer/scripts/calmer.mjs";
  const old = "/cache/calmer/1.0.0/skills/calmer/scripts/calmer.mjs";
  const fresh = "/cache/calmer/2.0.0/skills/calmer/scripts/calmer.mjs";
  const withStable = renderCodexRules({ global: {}, scriptPath: old, versionlessPath: stable }).text;
  assert.equal(checkRulesPath({ text: withStable, scriptPath: fresh, versionlessPath: stable }).state, "match");
  const plain = renderCodexRules({ global: {}, scriptPath: old }).text;
  assert.equal(checkRulesPath({ text: plain, scriptPath: old }).state, "match");
  assert.equal(checkRulesPath({ text: plain, scriptPath: fresh }).state, "differs");
  assert.equal(checkRulesPath({ text: plain, scriptPath: "/cache//calmer/./1.0.0/skills/calmer/scripts/calmer.mjs" }).state, "match");
  assert.equal(checkRulesPath({ text: "prefix_rule()", scriptPath: fresh }).state, "unknown");
  assert.equal(rulesPathOf("nothing here"), null);
  assert.equal(rulesPathOf('"node", "bad\\qescape"'), null);
});

test("doctor says the rules apply everywhere, adds the merge line only when merge rules exist, and is red on a path that differs", () => {
  const stable = "/cache/calmer/current/scripts/calmer.mjs";
  const withMerge = renderCodexRules({ global: { "permissions.merge": "scoped" }, scriptPath: SCRIPT, versionlessPath: stable }).text;
  const without = renderCodexRules({ global: {}, scriptPath: SCRIPT, versionlessPath: stable }).text;
  const messages = (lines) => lines.map((line) => line.message);
  const merged = codexRulesLines({ present: true, text: withMerge, scriptPath: "/cache/calmer/2.0.0/scripts/calmer.mjs", versionlessPath: stable });
  assert.ok(messages(merged).includes(APPLY_EVERYWHERE_LINE));
  assert.ok(messages(merged).includes(MERGE_RULES_LINE));
  assert.ok(merged.every((line) => line.level !== "fail"));
  assert.equal(APPLY_EVERYWHERE_LINE, "Codex rules apply in every project on this machine");
  assert.ok(!messages(codexRulesLines({ present: true, text: without, scriptPath: SCRIPT, versionlessPath: stable })).includes(MERGE_RULES_LINE));
  const red = codexRulesLines({ present: true, text: withMerge, scriptPath: "/elsewhere/calmer.mjs" });
  assert.deepEqual(red.filter((line) => line.level === "fail").map((line) => line.message), [pathDiffersLine(stable, "/elsewhere/calmer.mjs")]);
  const unknown = codexRulesLines({ present: true, text: "prefix_rule()", scriptPath: SCRIPT });
  assert.deepEqual(unknown.filter((line) => line.id === "codex-rules.path"), [{ id: "codex-rules.path", level: "warn", message: PATH_UNKNOWN_LINE }]);
  assert.ok(hasMergeRules(withMerge) && !hasMergeRules(without));
});

test("until the canary is green doctor labels the Codex locks best-effort, with or without a rules file", () => {
  for (const present of [true, false]) {
    const lines = codexRulesLines({ present, text: "", scriptPath: SCRIPT, canaryGreen: false });
    assert.ok(lines.some((line) => line.level === "warn" && /best[- ]effort/i.test(line.message) || line.message === BEST_EFFORT_LINE));
    assert.ok(lines.some((line) => line.message === BEST_EFFORT_LINE));
  }
  assert.deepEqual(codexRulesLines({ present: false, scriptPath: SCRIPT, canaryGreen: true }), []);
  assert.ok(!codexRulesLines({ present: true, text: "", scriptPath: SCRIPT, canaryGreen: true }).some((line) => line.message === BEST_EFFORT_LINE));
});

const codex = spawnSync("codex", ["--version"], { encoding: "utf8" });
const decide = (rules, home, argv) => {
  const run = spawnSync("codex", ["execpolicy", "check", "--rules", rules, ...argv], { encoding: "utf8", env: { ...process.env, CODEX_HOME: home } });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout).decision;
};

test("the real Codex parser loads the rendered file and applies every rule as the spec says", { skip: codex.status === 0 ? false : "the codex program is not installed" }, (t) => {
  const dir = tmpDir(t);
  const rules = join(dir, "calmer.rules");
  writeFileSync(rules, render({ "permissions.merge": "scoped", "permissions.commit": "never", "permissions.push": "never", "permissions.pr": "never" }).text);
  const cases = [
    [["gh", "pr", "merge", "5"], "forbidden"], [["gh", "stack", "merge"], "forbidden"], [["calmer", "merge", "5"], "prompt"], [["node", SCRIPT, "merge", "5"], "prompt"],
    [["calmer", "secrets", "allow", "7f3a"], "forbidden"], [["node", SCRIPT, "secrets", "allow", "7f3a"], "forbidden"],
    [["git", "commit", "wip"], "forbidden"], [["git", "push", "origin"], "forbidden"], [["gh", "run", "rerun", "9"], "forbidden"],
    ...PR_STEPS.map((step) => [["gh", "pr", step, "5"], "forbidden"]),
    [["git", "status"], undefined], [["gh", "pr", "view", "5"], undefined], [["calmer", "status"], undefined],
  ];
  for (const [argv, expected] of cases) assert.equal(decide(rules, dir, argv), expected, argv.join(" "));
});

test("the real Codex parser accepts the file for an install with no global entry and blocks only the allowlist command", { skip: codex.status === 0 ? false : "the codex program is not installed" }, (t) => {
  const dir = tmpDir(t);
  const rules = join(dir, "calmer.rules");
  writeFileSync(rules, render({}).text);
  assert.equal(decide(rules, dir, ["calmer", "secrets", "allow", "7f3a"]), "forbidden");
  for (const argv of [["gh", "pr", "merge", "5"], ["git", "push", "origin"], ["calmer", "merge", "5"]]) assert.equal(decide(rules, dir, argv), undefined, argv.join(" "));
});

test("the rules file holds a forbidden prefix rule for calmer contribute send --apply in its short and long forms", () => {
  const rendered = render({});
  const found = rendered.rules.filter((rule) => rule.id.startsWith("contribute-send"));
  assert.deepEqual(found.map((rule) => [rule.id, rule.decision]), [["contribute-send", "forbidden"], ["contribute-send-long", "forbidden"]]);
  assert.ok(rendered.text.includes('pattern = ["calmer", "contribute", "send", "--apply"]'));
  assert.ok(rendered.text.includes(`pattern = ["node", "${SCRIPT}", "contribute", "send", "--apply"]`));
});

test("no rule forbids the preview, the start or the issue-only forms of contribute", () => {
  const patterns = render({ "permissions.merge": "scoped", "permissions.commit": "never", "permissions.push": "never", "permissions.pr": "never" }).rules.filter((rule) => rule.id.startsWith("contribute")).map((rule) => rule.pattern.join(" "));
  assert.deepEqual(patterns, ["calmer contribute send --apply", `node ${SCRIPT} contribute send --apply`]);
});

const codexForContribute = spawnSync("codex", ["--version"], { encoding: "utf8" });

test("the real Codex parser forbids only contribute send --apply", { skip: codexForContribute.status === 0 ? false : "the codex program is not installed" }, (t) => {
  const dir = tmpDir(t);
  const rules = join(dir, "calmer.rules");
  writeFileSync(rules, render({}).text);
  const cases = [
    [["calmer", "contribute", "send", "--apply", "7f3a"], "forbidden"],
    [["node", SCRIPT, "contribute", "send", "--apply", "7f3a"], "forbidden"],
    [["calmer", "contribute", "send"], undefined],
    [["calmer", "contribute", "send", "--issue-only"], undefined],
    [["calmer", "contribute", "start"], undefined],
    [["calmer", "contribute"], undefined],
    [["node", SCRIPT, "contribute", "send"], undefined],
  ];
  for (const [argv, expected] of cases) assert.equal(decide(rules, dir, argv), expected, argv.join(" "));
});
