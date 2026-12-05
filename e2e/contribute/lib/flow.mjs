import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { exits, ok, previewId } from "../../scenarios/lib/cli.mjs";
import { driftReport } from "../../scenarios/lib/secrets-surfaces.mjs";
import { DRIFT_ID } from "./world.mjs";

export const ANSWER_TEST = (expected) => `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { answer } from "../src/answer.mjs";\n\ntest("the answer", () => {\n  assert.equal(answer, ${expected});\n});\n`;

export const FIX_FILES = Object.freeze({ "src/answer.mjs": "export const answer = 42;\n", "tests/answer.test.mjs": ANSWER_TEST(42) });

export const PULL_TEXT = Object.freeze({
  area: "answer",
  summary: "return the right answer",
  wrong: "The answer constant held 41, so every caller got a value that was one too small.",
  changed: "The constant now holds 42 and a test pins it.",
});

export const ISSUE_TEXT = Object.freeze({
  summary: "the answer constant is one too small",
  happened: "The answer constant held 41 when I read it.",
  expected: "It should hold 42.",
  steps: "1. Import the answer constant.\n2. Print it.",
  command: "node print-answer.mjs",
  output: "41",
});

export const contribute = (c, args, options = {}) => c.world.calmer(["contribute", ...args], { cwd: c.user.dir, ...options });

export function enter(c, security = "no", extra = []) {
  if (c.drifted !== true) {
    driftReport(c.world, c.user, "a rotated value");
    c.drifted = true;
  }
  return contribute(c, ["--from-drift", DRIFT_ID, ...(security === null ? [] : ["--security", security]), ...extra]);
}

export function writeText(c, name, text) {
  const path = join(c.world.sandbox.root, "texts", `${name}.json`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(text)}\n`);
  return path;
}

export const startFix = (c, extra = []) => ok(contribute(c, ["start", "--from-drift", DRIFT_ID, ...extra]), "contribute start");

export function commitFix(c, { files = FIX_FILES, message = "fix(answer): return 42", trailer = "Assisted-by: claude:opus-4" } = {}) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(c.worktree, name)), { recursive: true });
    writeFileSync(join(c.worktree, name), text);
  }
  c.world.gitOk(["add", "-A"], { cwd: c.worktree });
  c.world.gitOk(["commit", "-q", "-m", message, "-m", trailer], { cwd: c.worktree });
  return c.world.gitOk(["rev-parse", "HEAD"], { cwd: c.worktree });
}

export function previewPull(c, text = PULL_TEXT, name = "pull") {
  const result = ok(contribute(c, ["send", "--text-file", writeText(c, name, text)]), "contribute send preview");
  return { result, id: previewId(result) };
}

export function previewIssue(c, text = ISSUE_TEXT, name = "issue") {
  const result = ok(contribute(c, ["send", "--issue-only", "--text-file", writeText(c, name, text)]), "contribute send --issue-only preview");
  return { result, id: previewId(result) };
}

export const applyPreview = (c, id, options = {}) => contribute(c, ["send", "--apply", id], options);

export function stoppedWith(result, status, pattern, what) {
  exits(result, status, what);
  assert.match(`${result.stdout}${result.stderr}`, pattern, `${what} did not say ${pattern}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  return result;
}
