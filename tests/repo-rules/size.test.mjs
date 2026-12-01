import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sourceFiles } from "./lib/files.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const CAP = 300;
const exempt = JSON.parse(readFileSync(join(REPO_ROOT, "tests/repo-rules/cap-exempt.json"), "utf8")).exempt;
const lineCount = (text) => (text === "" ? 0 : text.replace(/\n$/, "").split("\n").length);
const measured = () => sourceFiles(REPO_ROOT).map((path) => [path, lineCount(readFileSync(join(REPO_ROOT, path), "utf8"))]);

test("no source file is longer than 300 lines unless it is listed with a reason", () => {
  const listed = new Set(exempt.map((entry) => entry.path));
  const over = measured().filter(([path, lines]) => lines > CAP && !listed.has(path)).map(([path, lines]) => `${path} has ${lines} lines`);
  assert.deepEqual(over, []);
});

test("an exemption names an existing file that is over the cap and gives a reason", () => {
  const sizes = new Map(measured());
  for (const entry of exempt) {
    assert.ok(typeof entry.reason === "string" && entry.reason.length >= 10, `${entry.path} needs a reason`);
    assert.ok(sizes.has(entry.path), `${entry.path} is not a source file`);
    assert.ok(sizes.get(entry.path) > CAP, `${entry.path} is within the cap, so its exemption is stale`);
  }
});

test("the counter treats 300 lines as within the cap and 301 as over", () => {
  assert.equal(lineCount("x\n".repeat(300)) > CAP, false);
  assert.equal(lineCount("x\n".repeat(301)) > CAP, true);
  assert.equal(lineCount(""), 0);
});
