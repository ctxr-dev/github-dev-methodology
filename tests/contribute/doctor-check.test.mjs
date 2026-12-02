import assert from "node:assert/strict";
import { test } from "node:test";
import { discoverNames } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/discover.mjs";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/contribute-fix-back.mjs";
import { avoidedTerms } from "../init/lib/copy-lint.mjs";
import { doctorWorld } from "../doctor/lib/world.mjs";

const CLASSIC = "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const FINE = "github_pat_11AAAAAAA0123456789_zzzzzzzz";
const ID = "contribute-fix-back.credentials";

function answering(status, stdout) {
  const calls = [];
  return { calls, run: (tool, args) => (calls.push([tool, ...args]), { status, stdout, stderr: "" }) };
}

const linesFor = async (t, exec) => doctorChecks(doctorWorld(t, { ports: { exec } }).ports);

test("the check is found by its file name in the checks folder", () => {
  assert.ok(discoverNames().includes("contribute-fix-back"));
});

test("a gh with no login says that nobody can contribute yet and how to log in, as a warning", async (t) => {
  const exec = answering(1, "");
  const [line, ...rest] = await linesFor(t, exec);
  assert.deepEqual(rest, []);
  assert.deepEqual([line.id, line.level], [ID, "warn"]);
  assert.match(line.message, /cannot send a fix or an issue to the Calmer project/);
  assert.match(line.message, /gh auth login/);
  assert.deepEqual(exec.calls, [["gh", "auth", "token"]]);
});

test("a gh that cannot run and a login that prints nothing read as no login", async (t) => {
  const broken = await linesFor(t, { run: () => { throw new Error("no gh"); } });
  const silent = await linesFor(t, answering(0, "\n"));
  for (const [line] of [broken, silent]) assert.deepEqual([line.id, line.level, /gh auth login/.test(line.message)], [ID, "warn", true]);
});

test("a classic login is ready, names the slash that starts the flow and never holds the token", async (t) => {
  const [line] = await linesFor(t, answering(0, `${CLASSIC}\n`));
  assert.deepEqual([line.id, line.level], [ID, "ok"]);
  assert.match(line.message, /You can send a fix or an issue to the Calmer project/);
  assert.match(line.message, /\/calmer:contribute/);
  assert.equal(JSON.stringify(line).includes("ABCDEFGHIJ"), false);
  assert.equal(JSON.stringify(line).includes(CLASSIC.slice(0, 8)), false);
});

test("a fine-grained login is ready for an issue and says that a fix goes through the browser", async (t) => {
  const [line] = await linesFor(t, answering(0, `${FINE}\n`));
  assert.deepEqual([line.id, line.level], [ID, "ok"]);
  assert.match(line.message, /link to open in your browser/);
  assert.match(line.message, /\/calmer:contribute/);
  assert.equal(JSON.stringify(line).includes("11AAAAAAA"), false);
});

test("a login of a class that Calmer does not know is treated as ready", async (t) => {
  const [line] = await linesFor(t, answering(0, "abcdefghijklmnop\n"));
  assert.deepEqual([line.id, line.level], [ID, "ok"]);
});

test("every line avoids the banned words of the approved copy", async (t) => {
  const terms = avoidedTerms().filter((term) => /^[A-Za-z][A-Za-z -]*$/.test(term));
  const lines = [...(await linesFor(t, answering(1, ""))), ...(await linesFor(t, answering(0, CLASSIC))), ...(await linesFor(t, answering(0, FINE)))];
  for (const { message } of lines) assert.deepEqual(terms.filter((term) => new RegExp(`(?<![A-Za-z])${term}(?![A-Za-z])`, "i").test(message)), []);
});
