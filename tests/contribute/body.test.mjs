import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { lintContribution, loadTemplates, renderIssue, renderPull, versionsLine } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/body.mjs";
import { collectFacts, parseVersion } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/facts.mjs";
import { TEXT_KEYS, missingKeys, readText } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/text.mjs";
import { ROOT } from "../canary/harness.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), "../../plugins/calmer/skills/calmer/assets/contribute");
const TREE = "f".repeat(64);
const BUNDLE = Object.freeze({
  v: 2, calmer: { version: "1.0.1", commit: "a34eead" }, client: { name: "claude", version: "2.1.3" }, os: { platform: "darwin", release: "27.2.0", arch: "arm64" },
  node: "22.22.3", gh: "2.104.0", git: "2.50.1",
  drift: { what: "Calmer asked gh which version it is.", affects: "An old gh may not run.", changelog: "https://github.com/cli/cli/releases" },
  failing: { command: "gh --version", output: "gh version 2.110.0\nunexpected output" },
});
const PROOF = Object.freeze({ ok: true, verdict: "proven", tests: ["tests/gh.test.mjs"], command: "node --test tests/gh.test.mjs", red: { line: "failed: 1 of 1 tests (exit 1)" }, green: { line: "passed: 1 of 1 tests (exit 0)" } });
const PULL_TEXT = Object.freeze({ area: "gh", summary: "accept the new version line", wrong: "The check read the gh version with a pattern that the new output no longer matches.", changed: "The pattern now accepts both forms. A test with the new output is added." });
const ISSUE_TEXT = Object.freeze({ summary: "gh version check fails on 2.110.0", happened: "The version check printed an error.", expected: "It should read the version.", steps: "1. Install gh 2.110.0.\n2. Run the check." });
const COMPLETE = { found: true, complete: true, treeId: TREE, steps: [], notRun: [], problems: [] };
const PARTIAL = { found: true, complete: false, treeId: TREE, steps: [], notRun: [{ name: "plugin", reason: "claude was not found" }], problems: [] };
const recordBlockOf = () => `tree id: ${TREE}\nunit: 10 run, 0 failed, 0 skipped`;

const templates = () => loadTemplates(ASSETS);

test("the templates load from the contribute assets", () => {
  const loaded = templates();
  assert.match(loaded.pr, /## Not run here/);
  assert.match(loaded.issue, /## How to repeat it/);
  assert.equal(loaded.titles.pull, "fix({area}): {summary}");
});

test("the versions line comes from the bundle and holds no path", () => {
  assert.equal(versionsLine(BUNDLE), "Calmer 1.0.1, claude 2.1.3, darwin 27.2.0 arm64, Node 22.22.3, gh 2.104.0, git 2.50.1");
});

test("a pull request body has every section, the proof lines, the record and the AI line", () => {
  const made = renderPull({ templates: templates(), text: PULL_TEXT, bundle: BUNDLE, proof: PROOF, record: { ...COMPLETE, block: recordBlockOf() } });
  assert.equal(made.title, "fix(gh): accept the new version line");
  for (const heading of ["What was wrong", "What I changed", "Red before and green after", "What I ran", "Not run here", "Versions", "Help from AI"]) assert.match(made.body, new RegExp(`## ${heading}`));
  assert.match(made.body, /node --test tests\/gh\.test\.mjs/);
  assert.match(made.body, /failed: 1 of 1 tests \(exit 1\)/);
  assert.match(made.body, new RegExp(`tree id: ${TREE}`));
  assert.match(made.body, /^Written with AI assistance\.$/m);
  assert.match(made.body, /Assisted by claude\./);
  assert.equal(made.draft, false);
});

const KIND_LABELS = Object.freeze(["- Anyone can verify:", "- Run by me, for information only:", "- Run by the maintainer:"]);

const inOrder = (text, needles) => {
  const places = needles.map((needle) => text.indexOf(needle));
  return places.every((place, index) => place >= 0 && (index === 0 || place > places[index - 1]));
};

test("the body labels the three kinds of evidence in order, and the repository template mirrors the labels", () => {
  const made = renderPull({ templates: templates(), text: PULL_TEXT, bundle: BUNDLE, proof: PROOF, record: { ...COMPLETE, block: recordBlockOf() } });
  assert.ok(inOrder(made.body, [...KIND_LABELS, `tree id: ${TREE}`]), made.body);
  const mirror = readFileSync(join(ROOT, ".github/PULL_REQUEST_TEMPLATE.md"), "utf8");
  assert.ok(inOrder(mirror, KIND_LABELS), mirror);
});

test("a partial record names the steps that were not run and makes a draft", () => {
  const made = renderPull({ templates: templates(), text: PULL_TEXT, bundle: BUNDLE, proof: PROOF, record: { ...PARTIAL, block: recordBlockOf() } });
  assert.match(made.body, /plugin: claude was not found/);
  assert.equal(made.draft, true);
});

test("no record at all is a draft that says the check was not run", () => {
  const none = { found: false, complete: false, treeId: TREE, steps: [], notRun: [{ name: "check", reason: "no record covers this tree" }], problems: [] };
  const made = renderPull({ templates: templates(), text: PULL_TEXT, bundle: BUNDLE, proof: PROOF, record: { ...none, block: `tree id: ${TREE}\ncheck: not run (no record covers this tree)` } });
  assert.equal(made.draft, true);
  assert.match(made.body, /check: no record covers this tree/);
});

test("a docs-only fix states that no test was needed", () => {
  const made = renderPull({ templates: templates(), text: PULL_TEXT, bundle: BUNDLE, proof: { ok: true, verdict: "docs-only", tests: [], command: null }, record: { ...COMPLETE, block: recordBlockOf() } });
  assert.match(made.body, /documentation change/);
});

test("the assistant name can be set by the text and is never empty", () => {
  const named = renderPull({ templates: templates(), text: { ...PULL_TEXT, assistant: "claude-code:model-x" }, bundle: BUNDLE, proof: PROOF, record: { ...COMPLETE, block: recordBlockOf() } });
  assert.match(named.body, /Assisted by claude-code:model-x\./);
  const unknown = renderPull({ templates: templates(), text: PULL_TEXT, bundle: { ...BUNDLE, client: { name: "unknown", version: null } }, proof: PROOF, record: { ...COMPLETE, block: recordBlockOf() } });
  assert.match(unknown.body, /Assisted by an AI assistant\./);
  for (const assistant of ["", "   "]) {
    const blank = renderPull({ templates: templates(), text: { ...PULL_TEXT, assistant }, bundle: BUNDLE, proof: PROOF, record: { ...COMPLETE, block: recordBlockOf() } });
    assert.match(blank.body, /Assisted by claude\./);
  }
});

test("an issue body has the sections, the tool output of at most twenty lines and the AI line", () => {
  const long = { ...BUNDLE, failing: { command: "gh --version", output: Array.from({ length: 40 }, (_, index) => `line ${index}`).join("\n") } };
  const made = renderIssue({ templates: templates(), text: ISSUE_TEXT, bundle: long });
  assert.equal(made.title, "gh version check fails on 2.110.0");
  assert.match(made.body, /## How to repeat it/);
  assert.equal(made.body.includes("line 19"), true);
  assert.equal(made.body.includes("line 20"), false);
  assert.match(made.body, /^Written with AI assistance\.$/m);
});

test("the lint of the contribution rule set accepts a good body and refuses a second fenced block", async () => {
  const good = renderPull({ templates: templates(), text: PULL_TEXT, bundle: BUNDLE, proof: PROOF, record: { ...COMPLETE, block: recordBlockOf() } });
  const lint = (text, changelog) => lintContribution({ text, changelog, assertSendable: async () => {} });
  assert.deepEqual(await lint(good.body, BUNDLE.drift.changelog), { ok: true, problems: [], text: good.body });
  const bad = await lint(`${good.body}\n\`\`\`text\nmore\n\`\`\`\n`, BUNDLE.drift.changelog);
  assert.equal(bad.ok, false);
  assert.match(bad.problems.join(" "), /fenced blocks/);
});

test("a link outside the upstream and the changelog is refused and a body without the AI line is refused", async () => {
  const lint = (text, changelog) => lintContribution({ text, changelog, assertSendable: async () => {} });
  const outside = await lint("Written with AI assistance.\nSee https://example.com/x for more.", null);
  assert.match(outside.problems.join(" "), /outside the allowed places/);
  const noLine = await lint("Plain text only.", null);
  assert.match(noLine.problems.join(" "), /required line is missing/);
});

function writeText(t, value) {
  const dir = tmpDir(t, "ct-text-");
  const path = join(dir, "text.json");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
  return path;
}

test("a text file with the allowed keys is read", (t) => {
  const read = readText(writeText(t, PULL_TEXT));
  assert.equal(read.ok, true);
  assert.deepEqual(read.text, PULL_TEXT);
  assert.deepEqual(missingKeys(read.text, "pull"), []);
  assert.deepEqual(missingKeys(read.text, "issue"), ["happened", "expected", "steps"]);
});

test("a text file with an unknown key, a wrong type, a long line or broken json is refused", (t) => {
  assert.match(readText(writeText(t, { ...PULL_TEXT, repo: "acme/x" })).problems.join(" "), /repo/);
  assert.match(readText(writeText(t, { ...PULL_TEXT, error: "boom" })).problems.join(" "), /error is not a key of the text file/);
  assert.match(readText(writeText(t, { ...PULL_TEXT, area: 5 })).problems.join(" "), /area/);
  assert.match(readText(writeText(t, { ...PULL_TEXT, summary: "a\nb" })).problems.join(" "), /summary/);
  assert.match(readText(writeText(t, { ...PULL_TEXT, wrong: "x".repeat(2000) })).problems.join(" "), /wrong/);
  assert.equal(readText(writeText(t, "{ nope")).ok, false);
  assert.equal(readText(writeText(t, "[1]")).ok, false);
  assert.equal(readText("/nowhere/text.json").ok, false);
  assert.equal(TEXT_KEYS.includes("output"), true);
});

test("a blank required value counts as missing", () => {
  assert.deepEqual(missingKeys({ ...PULL_TEXT, wrong: "   " }, "pull"), ["wrong"]);
});

test("the tool versions are read from the version lines and a missing tool gives null", () => {
  assert.equal(parseVersion("gh version 2.104.0 (2026-01-01)"), "2.104.0");
  assert.equal(parseVersion("git version 2.50.1"), "2.50.1");
  assert.equal(parseVersion("nothing here"), null);
  const exec = { run: (tool) => (tool === "gh" ? { status: 0, stdout: "gh version 2.104.0\n" } : { status: 127, stdout: "" }) };
  const manifest = JSON.parse(readFileSync(join(ASSETS, "..", "..", "..", "..", ".claude-plugin", "plugin.json"), "utf8"));
  const facts = collectFacts({ exec, manifestPath: join(ASSETS, "..", "..", "..", "..", ".claude-plugin", "plugin.json"), client: { id: "claude" }, system: { platform: "darwin", release: "27.2.0", arch: "arm64", node: "22.22.3" } });
  assert.deepEqual({ gh: facts.gh, git: facts.git, node: facts.node, name: facts.client.name, version: facts.calmer.version }, { gh: "2.104.0", git: null, node: "22.22.3", name: "claude", version: manifest.version });
});
