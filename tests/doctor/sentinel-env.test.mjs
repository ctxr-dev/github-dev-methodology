import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { guardOf, codexLines, launchLines, tokenLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/environment.mjs";
import { droppedEntries, pathDropLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/pathdrops.mjs";
import { legacySentinelText, sentinelLines, switchLines, vanishedText } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/sentinel.mjs";
import { NOT_FROM_CLIENT } from "../../plugins/calmer/skills/calmer/scripts/core/init/home.mjs";
import { BEST_EFFORT_LINE, MERGE_RULES_LINE, rulesPath } from "../../plugins/calmer/skills/calmer/scripts/core/init/codex-rules.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { HOUR, MINUTE, doctorWorld, levels } from "./lib/world.mjs";

const writeSentinel = (account, home) => writeFileSync(join(account, ".calmer.configured"), `${home}\n`);
const withSettings = (home) => { mkdirSync(home, { recursive: true }); writeFileSync(join(home, "config.json"), '{"v":2}\n'); };

test("settings without a sentinel are red, name calmer init and write no sentinel", (t) => {
  const { ports, account } = doctorWorld(t);
  withSettings(join(account, ".calmer"));
  const [line] = sentinelLines(ports);
  assert.equal(line.level, "fail");
  assert.equal(line.message, NOT_FROM_CLIENT);
  assert.match(line.message, /run calmer init in your own terminal/);
  assert.equal(existsSync(join(account, ".calmer.configured")), false);
});

test("a machine that was never set up is yellow, and a set up one names its home", (t) => {
  const { ports, account } = doctorWorld(t);
  assert.deepEqual(levels(sentinelLines(ports)), ["warn"]);
  withSettings(join(account, ".calmer"));
  writeSentinel(account, join(account, ".calmer"));
  const [line] = sentinelLines(ports);
  assert.equal(line.level, "ok");
  assert.equal(line.message, `Calmer keeps its settings in ${join(account, ".calmer")}.`);
});

test("R2-CI-4: a sentinel from an earlier release is only reported as old, and the settings it points past are not called lost", (t) => {
  const { ports, account } = doctorWorld(t);
  withSettings(join(account, ".calmer"));
  writeFileSync(join(account, ".calmer.configured"), "configured 2\n");
  const lines = sentinelLines(ports);
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["sentinel.legacy", "warn"]]);
  assert.equal(lines[0].message, legacySentinelText);
  assert.match(legacySentinelText, /from an earlier release/);
  assert.match(legacySentinelText, /calmer init in your own terminal/);
  assert.doesNotMatch(legacySentinelText, /missing|lost|vanished/);
  assert.equal(readFileSync(join(account, ".calmer.configured"), "utf8"), "configured 2\n");
});

test("a vanished state says what is missing and whether doctor ran in a terminal, as information only", (t) => {
  const { ports, account } = doctorWorld(t);
  writeSentinel(account, join(account, "elsewhere"));
  const inTerminal = sentinelLines({ ...ports, isTerminal: true })[0];
  const outside = sentinelLines({ ...ports, isTerminal: false })[0];
  assert.equal(inTerminal.level, "fail");
  assert.notEqual(inTerminal.message, outside.message);
  for (const text of [inTerminal.message, outside.message]) {
    assert.match(text, /^Calmer's settings are missing, so the locks and answers you had are lost\./);
    assert.match(text, /changed nothing/);
    assert.match(text, /information only, because a program can fake one/);
    assert.match(text, /calmer init/);
  }
  assert.match(inTerminal.message, /ran in a terminal/);
  assert.match(outside.message, /did not run in a terminal/);
  assert.equal(vanishedText(true), inTerminal.message);
});

test("an active switch shows its end time and a default install shows none", (t) => {
  const { ports, home } = doctorWorld(t);
  assert.deepEqual(switchLines(ports), []);
  const until = new Date(ports.now + HOUR).toISOString();
  writeFileSync(join(home, "state", "switch.json"), JSON.stringify({ v: 2, guard: { until }, secrets: { until: new Date(ports.now - MINUTE).toISOString() } }));
  const lines = switchLines(ports);
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["switch.guard", "warn"]]);
  assert.equal(lines[0].message, "Calmer's locks are switched off until 2026-12-01T13:00:00Z. Type calmer config guard on in your terminal to switch them on again.");
});

test("a hook switch, a git variable and XDG_CONFIG_HOME are named and HOME never is", (t) => {
  const { ports } = doctorWorld(t, { env: { HUSKY: "0", GIT_CONFIG_COUNT: "1", XDG_CONFIG_HOME: "/x", HOME: "/h", PATH: "/usr/bin", LEFTHOOK_EXCLUDE: "a" } });
  const names = launchLines(ports).map((line) => line.id.replace("launch-environment.", ""));
  assert.deepEqual(names.sort(), ["GIT_CONFIG_COUNT", "HUSKY", "LEFTHOOK_EXCLUDE", "XDG_CONFIG_HOME"]);
  assert.ok(launchLines(ports).every((line) => line.level === "warn"));
  assert.ok(guardOf(ports).hookSwitches.includes("OVERCOMMIT_DISABLE"));
});

test("a default environment has no launch line, and a client home that moves is named", (t) => {
  assert.deepEqual(launchLines(doctorWorld(t, { env: { PATH: "/usr/bin", HOME: "/h" } }).ports), []);
  const { ports, account } = doctorWorld(t, { env: { CODEX_HOME: "/elsewhere/codex" } });
  const [line] = launchLines(ports);
  assert.match(line.message, /^CODEX_HOME is set in your launch environment and moves the settings folder of your client to \/elsewhere\/codex\./);
  assert.equal(launchLines({ ...ports, env: { CODEX_HOME: join(account, ".codex") } }).length, 0);
});

const withToken = (output) => ({ run: () => ({ status: 0, stdout: `${output}\n`, stderr: "" }) });

test("a classic token warns with its class and the line never holds the token", (t) => {
  const token = "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const { ports } = doctorWorld(t, { ports: { exec: withToken(token) } });
  const [line] = tokenLines(ports);
  assert.equal(line.level, "warn");
  assert.match(line.message, /^Token: classic or login token/);
  assert.equal(JSON.stringify(line).includes("ABCDEFGHIJ"), false);
});

test("a fine-grained token is ok, and a gh that cannot answer reads class not known", (t) => {
  const fine = tokenLines(doctorWorld(t, { ports: { exec: withToken("github_pat_11AAAAAAA0123456789_zzzzzzzz") } }).ports)[0];
  assert.equal(fine.level, "ok");
  assert.match(fine.message, /^Token: fine-grained/);
  const broken = tokenLines(doctorWorld(t, { ports: { exec: { run: () => { throw new Error("no gh"); } } } }).ports)[0];
  assert.equal(broken.message, "Token: class not known.");
});

test("M119: a hook manager that only the data file names joins the default switches, and the launch lines name it", (t) => {
  const read = () => JSON.stringify({ hookManagers: [{ name: "NEWHOOK" }, { name: "HUSKY" }] });
  const { ports } = doctorWorld(t, { env: { NEWHOOK: "1", HUSKY: "1", SHELL: "/bin/zsh" }, ports: { read } });
  assert.deepEqual([...guardOf(ports).hookSwitches].sort(), ["HUSKY", "LEFTHOOK", "LEFTHOOK_EXCLUDE", "NEWHOOK", "OVERCOMMIT_DISABLE", "SKIP"]);
  assert.deepEqual(launchLines(ports).map((line) => line.id), ["launch-environment.HUSKY", "launch-environment.NEWHOOK"]);
});

function codexWorld(t, { rules, env = {}, stamp } = {}) {
  const world = doctorWorld(t, { env });
  if (rules !== undefined) {
    const path = rulesPath({ account: world.account, env });
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, rules);
  }
  if (stamp !== undefined) world.stamp("hook-pre", "codex", stamp);
  return world;
}
const rulesFor = (script, merge = true) => `prefix_rule(\n    pattern = ["node", ${JSON.stringify(script)}, "secrets"],\n)\n${merge ? 'prefix_rule(\n    pattern = ["gh", "pr", "merge"],\n)\n' : ""}`;

test("Codex rules that exist are stated as global, with the merge line when merge rules are there", (t) => {
  const scriptPath = codexWorld(t).ports.scriptPath;
  const withRules = codexWorld(t, { stamp: 2 * HOUR, rules: rulesFor(scriptPath) });
  const messages = codexLines(withRules.ports).map((line) => line.message);
  assert.ok(messages.includes("Codex rules apply in every project on this machine"));
  assert.ok(messages.includes(MERGE_RULES_LINE));
  assert.ok(messages.includes("the Codex rules name the plugin that is running"));
  const noMerge = codexWorld(t, { stamp: 2 * HOUR, rules: rulesFor(scriptPath, false) });
  assert.equal(codexLines(noMerge.ports).some((line) => line.message === MERGE_RULES_LINE), false);
});

test("a stale plugin path in the Codex rules is red and names both paths", (t) => {
  const old = "/old/plugin/skills/calmer/scripts/calmer.mjs";
  const { ports } = codexWorld(t, { stamp: 2 * HOUR, rules: rulesFor(old) });
  const line = codexLines(ports).find((entry) => entry.id === "codex-rules.path");
  assert.equal(line.level, "fail");
  assert.ok(line.message.includes(old));
  assert.ok(line.message.includes(ports.scriptPath));
});

test("Codex locks are labelled best-effort until a hook fired on this machine", (t) => {
  const bare = codexWorld(t);
  assert.ok(codexLines(bare.ports).some((line) => line.message === BEST_EFFORT_LINE));
  const fired = codexWorld(t, { stamp: 2 * HOUR });
  assert.equal(codexLines(fired.ports).some((line) => line.message === BEST_EFFORT_LINE), false);
  const stale = codexWorld(t, { stamp: 30 * HOUR });
  assert.ok(codexLines(stale.ports).some((line) => line.message === BEST_EFFORT_LINE));
  const inside = codexWorld(t, { stamp: 2 * HOUR });
  inside.ports.ancestor = "codex";
  assert.ok(codexLines(inside.ports).some((line) => line.message === BEST_EFFORT_LINE));
});

test("a PATH entry that is relative, below the repo or in the temp folder is reported as dropped", (t) => {
  const repo = tmpDir(t, "doctor-repo-");
  const { ports } = doctorWorld(t, { env: { PATH: ["/usr/bin", "bin", join(repo, "node_modules/.bin"), ""].join(":") }, ports: { repoRoot: repo, pathRoots: [repo] } });
  const [line] = pathDropLines(ports);
  assert.equal(line.level, "warn");
  for (const entry of ["bin", join(repo, "node_modules/.bin"), "(an empty entry)"]) assert.ok(line.message.includes(entry), entry);
  assert.equal(line.message.includes("/usr/bin"), false);
  assert.deepEqual(droppedEntries("/usr/bin:/bin", [repo]), []);
  assert.deepEqual(pathDropLines(doctorWorld(t, { env: { PATH: "/usr/bin:/bin" }, ports: { pathRoots: [repo] } }).ports), []);
});
