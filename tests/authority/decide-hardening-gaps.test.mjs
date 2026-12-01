import assert from "node:assert/strict";
import { test } from "node:test";
import { AUTHORITIES, asFiles, holdsFinding, judge, mismatches, portsOf } from "./lib/judge-kit.mjs";

const ONLY = (authority) => ({ authorities: [authority] });
const NEVER = ONLY("never");
const ASK = ONLY("ask");

test("C91: env -P, which moves the lookup path of git, is denied in front of a git call on every client under every authority value", async () => {
  assert.deepEqual(await mismatches(["env -P /tmp/bin git status", "env -P /tmp/bin git commit -m x", "env -P /tmp/bin git push origin feature"], "deny"), []);
});

test("C91: env options that take no path and a plain env word in front of a call that is not git stay as they were", async () => {
  assert.deepEqual(await mismatches(["env TZ=UTC git status", "env -P /tmp/bin ls", "env -P /tmp/bin echo hi"], "pass"), []);
});

const INTERPRETER_CALLS = ["node t.js", "python t.py"];
const MERGE_TEXT = { "t.js": "gh pr merge 5", "t.py": "gh pr merge 5", "clean.js": "console.log(1)" };
const FORCED_TEXT = { "t.js": "git push --force origin feature", "t.py": "git push --force origin feature" };

test("C160: an interpreter script file that holds a lock command asks under every authority value", async () => {
  assert.deepEqual(await mismatches(INTERPRETER_CALLS, "ask", { ports: portsOf(asFiles(MERGE_TEXT)) }), []);
});

test("C160: an interpreter script file that holds a forced push is denied under every authority value", async () => {
  assert.deepEqual(await mismatches(INTERPRETER_CALLS, "deny", { ports: portsOf(asFiles(FORCED_TEXT)) }), []);
});

test("C160: an interpreter script file with no hit passes, and the interpreter text of -e still asks and never denies", async () => {
  assert.deepEqual(await mismatches(["node clean.js"], "pass", { ports: portsOf(asFiles(MERGE_TEXT)) }), []);
  assert.deepEqual(await mismatches(["node -e 'require(\"child_process\").execSync(\"git push --force\")'"], "ask", { ports: portsOf({}) }), []);
});

test("C160: the denial of a forced push in an interpreter file has the reason of the force-push row and names no part of the file", async () => {
  const marker = "markerbranch7f3a";
  const result = await judge("node t.js", { ports: portsOf(asFiles({ "t.js": `git push --force origin ${marker}` })) });
  assert.equal(result.decision, "deny");
  assert.ok(!result.reason.includes(marker) && !result.reason.includes("t.js"), result.reason);
  assert.ok(result.findings.some((entry) => entry.rule === "force-push" && entry.decision === "deny"));
});

test("C160: a shell script file keeps its row decisions, and an unreadable interpreter file is the unresolved-carrier result", async () => {
  const shell = portsOf(asFiles({ "run.sh": "gh pr merge 5" }));
  assert.deepEqual(await mismatches(["bash run.sh"], "ask", { ...ASK, ports: shell }), []);
  assert.deepEqual(await mismatches(["bash run.sh"], "deny", { ...NEVER, ports: shell }), []);
  assert.deepEqual(await mismatches(["node gone.js"], "ask", { ports: portsOf({}) }), []);
  assert.equal(await holdsFinding("node gone.js", "unresolved-carrier", "ask", { ports: portsOf({}) }), true);
});

test("C194: a built word inside a review is denied on every client under every authority value", async () => {
  assert.deepEqual(await mismatches(["gh pr review 5 --appro$@ve"], "deny"), []);
});

test("C211: a double-quoted variable on a review takes the decision of the review row", async () => {
  assert.deepEqual(await mismatches(['gh pr review 5 "$F"'], "deny", NEVER), []);
  assert.deepEqual(await mismatches(['gh pr review 5 "$F"'], "ask", ASK), []);
});

test("C211: a double-quoted variable in the verb position of gh pr is an unreadable verb that may be a merge", async () => {
  assert.deepEqual(await mismatches(['gh pr "$M" 5'], "deny", NEVER), []);
  assert.deepEqual(await mismatches(['gh pr "$M" 5'], "ask", ASK), []);
});

const QUOTED_ROWS = ['git push "$FL" origin main', 'git push origin "$B"', 'git commit "$O" -m x'];

test("C211: a double-quoted variable on push and commit takes the decision of the row of its verb", async () => {
  assert.deepEqual(await mismatches(QUOTED_ROWS, "deny", NEVER), []);
  assert.deepEqual(await mismatches(QUOTED_ROWS, "ask", ASK), []);
  assert.equal(await holdsFinding('git push "$FL" origin main', "lock-push", "deny", { authority: "never" }), true);
  assert.equal(await holdsFinding('git commit "$O" -m x', "lock-commit", "deny", { authority: "never" }), true);
});

test("C211: a double-quoted variable on a verb with no locked row passes under every authority value", async () => {
  assert.deepEqual(await mismatches(['gh pr view "$N"', 'git status "$D"', 'git log "$R"', "git status $HOME", "git log --format=%h"], "pass"), []);
  assert.equal(AUTHORITIES.length, 3);
});
