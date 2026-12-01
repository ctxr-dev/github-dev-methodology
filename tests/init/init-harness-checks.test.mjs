import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/init-harness.mjs";
import { initHarnessChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/init-harness.mjs";
import { loadTopics } from "../../plugins/calmer/skills/calmer/scripts/core/harness-scan/topics.mjs";
import { renderCodexRules } from "../../plugins/calmer/skills/calmer/scripts/core/init/codex-rules.mjs";
import { TOKEN_CLASS_LINES } from "../../plugins/calmer/skills/calmer/scripts/core/init/token-line.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";
import { put, tmpDir } from "./lib/world.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const byName = (name) => checks.find((check) => check.name === name);

function copyOfRepo(t) {
  const root = tmpDir(t, "init-checks-");
  for (const path of [`${SKILL}/assets/data`, `${SKILL}/assets/codex`, `${SKILL}/assets/sinks`, `${SKILL}/assets/registry`, `${SKILL}/assets/guard`, "tests/fixtures/copy/approved.md"]) {
    try {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      cpSync(join(REPO_ROOT, path), join(root, path), { recursive: true });
    } catch {
      rmSync(join(root, path), { recursive: true, force: true });
    }
  }
  return root;
}

const edit = (root, path, change) => writeFileSync(join(root, path), change(readFileSync(join(root, path), "utf8")));

test("every init-harness release check passes on this repository", async () => {
  assert.deepEqual(checks.map((check) => check.name), ["init overlap topics", "init codex rules asset", "init copy lines", "init guard data"]);
  for (const check of checks) assert.deepEqual(await check.run(REPO_ROOT), [], check.name);
});

test("a damaged overlap data file, a changed registry yield or a wrong category fails the topics check", (t) => {
  const file = `${SKILL}/assets/data/overlap-topics.json`;
  const cases = [
    [(root) => edit(root, file, (text) => text.replace('"\\\\bworktrees?\\\\b"', '"\\\\bworktrees?\\\\b", "extra"')), "12 line patterns"],
    [(root) => edit(root, file, (text) => text.replace('"category": "review"', '"category": "reviews"')), "init does not have"],
    [(root) => edit(root, `${SKILL}/assets/registry/naming.json`, (text) => text.replace('"mode": "own"', '"mode": "mine"')), "yields"],
    [(root) => rmSync(join(root, file)), "is missing"],
  ];
  for (const [damage, expected] of cases) {
    const root = copyOfRepo(t);
    damage(root);
    const problems = byName("init overlap topics").run(root);
    assert.ok(problems.some((problem) => problem.includes(expected)), `${expected}: ${problems.join("; ")}`);
  }
});

test("a Codex asset without its placeholder, or a missing codex-rules sink, fails the asset check", (t) => {
  const asset = `${SKILL}/assets/codex/calmer.rules`;
  const noPlaceholder = copyOfRepo(t);
  edit(noPlaceholder, asset, (text) => text.replace("{{rules}}", ""));
  assert.ok(byName("init codex rules asset").run(noPlaceholder).some((problem) => problem.includes("placeholder")));
  const twice = copyOfRepo(t);
  edit(twice, asset, (text) => `${text}\n{{rules}}\n`);
  assert.ok(byName("init codex rules asset").run(twice).some((problem) => problem.includes("exactly once")));
  const noSink = copyOfRepo(t);
  edit(noSink, `${SKILL}/assets/sinks/init-harness.json`, (text) => text.replace('"codex-rules"', '"codex-rulez"'));
  assert.ok(byName("init codex rules asset").run(noSink).some((problem) => problem.includes("codex-rules")));
  const gone = copyOfRepo(t);
  rmSync(join(gone, asset));
  assert.ok(byName("init codex rules asset").run(gone).some((problem) => problem.includes("is missing")));
});

test("a sentence that the approved copy does not hold fails the copy check", (t) => {
  const approved = "tests/fixtures/copy/approved.md";
  const root = copyOfRepo(t);
  edit(root, approved, (text) => text.replace("We strongly recommend a separate token for your agent", "We suggest a separate token for your agent"));
  const problems = byName("init copy lines").run(root);
  assert.ok(problems.some((problem) => problem.includes("We strongly recommend a separate token")));
  const missing = copyOfRepo(t);
  rmSync(join(missing, approved));
  assert.ok(byName("init copy lines").run(missing).some((problem) => problem.includes("is missing")));
});

test("a hook switch that the data names and the banner does not fails the guard check", (t) => {
  const root = copyOfRepo(t);
  const path = `${SKILL}/assets/guard/hook-switches.json`;
  put(join(root, path), JSON.stringify({ v: 1, hookManagers: [{ name: "HUSKY" }, { name: "NEWMANAGER_OFF" }] }));
  assert.ok(byName("init guard data").run(root).some((problem) => problem.includes("NEWMANAGER_OFF")));
});

test("the doctor lines of this slice carry the scan, the Codex rules, the launch variables and the token class", (t) => {
  const account = tmpDir(t);
  const repoRoot = tmpDir(t);
  const script = "/opt/calmer/skills/calmer/scripts/calmer.mjs";
  put(join(repoRoot, "AGENTS.md"), "Branch names use type/KEY.\n");
  const text = renderCodexRules({ global: { "permissions.merge": "scoped" }, scriptPath: script }).text;
  const lines = initHarnessChecks({ scan: { files: [join(repoRoot, "AGENTS.md")], skipped: [], hits: [{ topic: "branch-names", path: join(repoRoot, "AGENTS.md"), line: 1, quote: "Branch names use type/KEY." }], exclusions: [] }, topics: loadTopics(), roots: { account, repoRoot }, codexRules: { present: true, text, scriptPath: script }, env: { HUSKY: "0", PATH: "/bin" }, account, tokenPrefix: "github_pat_SECRET" });
  const ids = lines.map((line) => line.id);
  assert.ok(ids.includes("harness-scan.branch-names"));
  assert.ok(ids.includes("codex-rules") && ids.includes("codex-rules.merge") && ids.includes("codex-rules.best-effort"));
  assert.deepEqual(lines.filter((line) => line.id === "launch-environment").map((line) => line.level), ["warn"]);
  assert.deepEqual(lines.filter((line) => line.id === "token").map((line) => line.message), [TOKEN_CLASS_LINES.fine]);
  assert.ok(!JSON.stringify(lines).includes("SECRET"));
  assert.deepEqual(initHarnessChecks({}), []);
});
