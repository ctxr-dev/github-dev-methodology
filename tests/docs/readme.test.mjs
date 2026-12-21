import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { README, readText } from "./lib/files.mjs";
import { driftLimitProblems, falseClaimProblems, limitProblems } from "./lib/limits.mjs";
import { contributeProblems, ompProblems, pageRules, readmeProblems, tableProblems, uninstallProblems } from "./lib/readme.mjs";
import { sectionOf } from "./lib/text.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const readme = readText(ROOT, README);
const rules = pageRules(ROOT);

function without(text, find) {
  assert.ok(text.includes(find), `the README no longer holds: ${find.slice(0, 60)}`);
  return text.replaceAll(find, "");
}

const LIMIT_LINES = [
  ["hung-node", "hung node"],
  ["codex-untrusted-hook", "skips a hook that has no trust record until you trust it in /hooks"],
  ["unmasked-copy-on-disk", "unmasked copy of a large result"],
  ["omp-eval-and-later-extension", "`eval` cell"],
  ["timing-budgets", "timing budgets hold on a quiet machine"],
  ["push-scan-trust", "trusts the local remote-tracking refs and the cleared records"],
  ["typed-push-and-data-age", "A push that you type yourself is not scanned"],
  ["codex-locks-best-effort", "best-effort until a hook fires"],
  ["masker-unreachable-traffic", "Model-provider traffic outside tool results"],
  ["powershell-wrappers-read-and-cmdlets-outside", "Calmer reads the commands inside pwsh and powershell"],
];

test("the README raises no problem", () => {
  assert.deepEqual(readmeProblems(readme, ROOT), []);
});

for (const [id, phrase] of LIMIT_LINES) {
  test(`a README without the limit ${id} fails and names it`, () => {
    const problems = limitProblems(without(readme, phrase), ROOT);
    assert.ok(problems.some((problem) => problem.includes(`the limit ${id}`)), problems.join("\n"));
  });
}

test("a README that says Codex masks shell output fails", () => {
  assert.equal(falseClaimProblems(`${readme}\nCodex masks the output of every shell call.\n`, ROOT).length, 1);
  assert.deepEqual(falseClaimProblems(`${readme}\nCodex hooks mask no result.\n`, ROOT), []);
});

test("R2-SU-1: a README that says cleanup removes the leases and the pins fails, and one that says it never removes the pins passes", () => {
  const claim = "Run `calmer cleanup` first. It removes the locked worktrees, the leases and the pins under `refs/calmer/pruned` that Calmer made in your repositories.";
  assert.equal(falseClaimProblems(claim, ROOT).length, 1);
  assert.deepEqual(falseClaimProblems(readme, ROOT), []);
});

test("R2-SU-6: a README that says the terminal run asks short questions fails", () => {
  assert.equal(falseClaimProblems("It asks short questions and saves your answers in three places.", ROOT).length, 1);
});

test("a README without the stated limit of the drift checks fails", () => {
  assert.equal(driftLimitProblems(without(readme, "invisible to probes"), ROOT).length, 1);
});

test("a README table that drifted from the generated one fails", () => {
  const drifted = readme.replace("`refs/calmer/pruned/*`", "`refs/calmer/old/*`");
  assert.ok(tableProblems(drifted, rules).some((problem) => problem.includes("differs from the one that the footprint test generates")));
});

test("a contribute paragraph that drifted from the approved text fails", () => {
  const section = sectionOf(readme, rules.readme.contributeHeading);
  const problems = contributeProblems(section.replace("Nothing is sent until you have read it and said yes.", "Everything is sent at once."), ROOT);
  assert.ok(problems.some((problem) => problem.includes("CT-REPORT")), problems.join("\n"));
});

test("an OMP section that installs before it adds the marketplace fails", () => {
  const wrong = `omp plugin install calmer@calmer\nomp plugin marketplace add somewhere\n${rules.omp.fallback}`;
  assert.ok(ompProblems(wrong, rules, "omp").some((problem) => problem.includes("wrong order")));
});

test("an OMP section without the npm fallback line fails", () => {
  const right = "omp plugin marketplace add somewhere\nomp plugin install calmer@calmer\n";
  assert.equal(ompProblems(right, rules, "omp").length, 1);
});

test("a Codex update that removes the marketplace after re-adding it fails", () => {
  const wrong = readme.replace(
    "codex plugin marketplace remove calmer\ncodex plugin marketplace add ctxr-dev/calmer --ref <new-tag>",
    "codex plugin marketplace add ctxr-dev/calmer --ref <new-tag>\ncodex plugin marketplace remove calmer",
  );
  assert.ok(readmeProblems(wrong, ROOT).some((problem) => problem.includes("wrong order")), readmeProblems(wrong, ROOT).join("\n"));
});

test("a README that does not tell the user to run cleanup first fails", () => {
  const silent = readme.replace(/run `calmer cleanup` first/gi, "run something");
  assert.ok(uninstallProblems(silent, rules, "the README").length > 0);
});

test("a README with another title fails", () => {
  assert.ok(readmeProblems(readme.replace("# Calmer — makes", "# Calmer: makes"), ROOT).some((problem) => problem.includes("title")));
});

test("R3-SU-3 and D852: the README offer names the folder for working copies and not only ~/.calmer, and the old offer text fails", () => {
  const section = sectionOf(readme, rules.readme.contributeHeading);
  assert.ok(section.includes("in the folder for your working copies, and I write nothing else outside ~/.calmer"), "the README offer does not carry RV-951");
  const old = "I would work in a separate copy under ~/.calmer, so your own projects stay untouched.";
  const current = "I would work in a separate copy in the folder for your working copies, and I write nothing else outside ~/.calmer, so your own projects stay untouched.";
  const problems = contributeProblems(section.replace(current, old), ROOT);
  assert.ok(problems.some((problem) => problem.includes("CT-REPORT")), problems.join("\n"));
});
