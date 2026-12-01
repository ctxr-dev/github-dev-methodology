import assert from "node:assert/strict";
import { test } from "node:test";
import { checkBody, describeFailures, evaluate, onlyTooOld, onlyUntested, readPath } from "../../plugins/calmer/skills/calmer/scripts/core/drift/evaluate.mjs";

const result = (extra = {}) => ({ exit: 0, stdout: "", stderr: "", ...extra });

test("a result that meets every expectation has no failure", () => {
  const expect = { exit: 0, has: ["--include"], hasNot: ["Unknown"], version: { parse: "v (\\d+\\.\\d+\\.\\d+)", min: "2.0.0" } };
  assert.deepEqual(evaluate(expect, result({ stdout: "v 2.1.0 --include" })), []);
});

test("a wrong exit code, a missing word and a forbidden word are each a failure", () => {
  assert.deepEqual(evaluate({ exit: 0 }, result({ exit: 2 })), [{ code: "exit", text: "exit 2, expected 0" }]);
  assert.deepEqual(evaluate({ has: ["--ref"] }, result({ stdout: "nothing" })), [{ code: "missing", text: 'missing "--ref"' }]);
  assert.deepEqual(evaluate({ hasNot: ["Invalid key"] }, result({ stderr: "Invalid key hooks" })), [{ code: "found", text: 'found "Invalid key"' }]);
});

test("words are searched in standard output and in standard error together", () => {
  assert.deepEqual(evaluate({ has: ["a", "b"] }, result({ stdout: "a", stderr: "b" })), []);
});

test("a version below its floor is a floor failure and nothing else", () => {
  const expect = { version: { parse: "v (\\d+\\.\\d+\\.\\d+)", min: "2.1.145" } };
  const failures = evaluate(expect, result({ stdout: "v 2.1.144" }));
  assert.deepEqual(failures, [{ code: "floor", text: "version 2.1.144 is below 2.1.145" }]);
  assert.equal(onlyTooOld(failures), true);
  assert.deepEqual(evaluate(expect, result({ stdout: "v 2.1.145" })), []);
});

test("a version text that does not parse is a format failure, not a floor failure", () => {
  const failures = evaluate({ version: { parse: "v (\\d+)\\.", min: "1" } }, result({ stdout: "hello" }));
  assert.deepEqual(failures.map((failure) => failure.code), ["format"]);
  assert.equal(onlyTooOld(failures), false);
});

test("a version row without a floor only needs the text to parse", () => {
  assert.deepEqual(evaluate({ version: { parse: "v (\\d+\\.\\d+)" } }, result({ stdout: "v 1.2" })), []);
});

test("only-too-old needs at least one failure and every failure to be a floor failure", () => {
  assert.equal(onlyTooOld([]), false);
  assert.equal(onlyTooOld([{ code: "floor", text: "x" }, { code: "exit", text: "y" }]), false);
});

test("json expectations check equality, presence, absence and listed items", () => {
  const body = { decision: "forbidden", a: { b: 2 }, list: ["x", "y"] };
  assert.deepEqual(checkBody({ json: { decision: "forbidden", "a.b": 2, "a": "*" } }, body), []);
  assert.deepEqual(checkBody({ json: { decision: "allow" } }, body).map((failure) => failure.text), ["decision differs"]);
  assert.deepEqual(checkBody({ json: { gone: "*" } }, body).map((failure) => failure.text), ["gone differs"]);
  assert.deepEqual(checkBody({ absent: ["decision"] }, body).map((failure) => failure.text), ["decision still present"]);
  assert.deepEqual(checkBody({ absent: ["other"] }, body), []);
  assert.deepEqual(checkBody({ includes: ["z"] }, ["x", "y"]).map((failure) => failure.text), ["z not listed"]);
  assert.deepEqual(checkBody({ includes: ["x"] }, ["x", "y"]), []);
  assert.deepEqual(checkBody({ includes: ["x"] }, { x: 1 }).map((failure) => failure.text), ["x not listed"]);
});

test("standard output that is not json fails a json expectation by name", () => {
  const failures = evaluate({ json: { decision: "forbidden" } }, result({ stdout: "plain text" }));
  assert.deepEqual(failures, [{ code: "shape", text: "output is not JSON" }]);
  assert.deepEqual(evaluate({ json: { decision: "forbidden" } }, result({ stdout: '{"decision":"forbidden"}' })), []);
});

test("a path is read through objects and a missing step is undefined", () => {
  assert.equal(readPath({ a: { b: { c: 1 } } }, "a.b.c"), 1);
  assert.equal(readPath({ a: null }, "a.b"), undefined);
  assert.equal(readPath(undefined, "a"), undefined);
  assert.equal(readPath({ a: 0 }, "a"), 0);
});

test("failures are joined into one line of text", () => {
  assert.equal(describeFailures([{ code: "exit", text: "exit 1, expected 0" }, { code: "missing", text: 'missing "x"' }]), 'exit 1, expected 0; missing "x"');
  assert.equal(describeFailures([]), "");
});

test("a version above the newest tested one is an untested failure and nothing else", () => {
  const expect = { version: { parse: "v (\\d+\\.\\d+\\.\\d+)", max: "2.1.145" } };
  assert.deepEqual(evaluate(expect, result({ stdout: "v 2.1.145" })), []);
  const failures = evaluate(expect, result({ stdout: "v 2.1.146" }));
  assert.deepEqual(failures, [{ code: "untested", text: "version 2.1.146 is newer than 2.1.145" }]);
  assert.equal(onlyUntested(failures), true);
  assert.equal(onlyTooOld(failures), false);
  assert.equal(onlyUntested([]), false);
  assert.equal(onlyUntested([{ code: "untested", text: "x" }, { code: "exit", text: "y" }]), false);
});
