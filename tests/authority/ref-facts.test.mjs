import assert from "node:assert/strict";
import { test } from "node:test";
import { gitRefFacts } from "../../plugins/calmer/skills/calmer/scripts/core/authority/ref-facts.mjs";

const TIP = "1".repeat(40);

function factsOf(answer, dirs = [], cwd = "/work") {
  const calls = [];
  const git = (args, where) => (calls.push({ args, cwd: where }), answer(args));
  return { calls, facts: gitRefFacts({ git, cwd })(dirs) };
}

test("a status of 1 means no answer, whatever git printed", () => {
  const { facts } = factsOf(() => ({ status: 1, stdout: `${TIP}\n` }));
  assert.equal(facts.tip("refs/heads/b"), null);
  assert.equal(facts.resolve("abc"), null);
  assert.equal(facts.exists("refs/heads/b"), false);
  assert.equal(facts.unpushed("b"), false);
});

test("a status other than 0 or 1 is a fact that cannot be read", () => {
  for (const status of [null, 2, 128, 129]) {
    const { facts } = factsOf(() => ({ status, stdout: "" }));
    assert.throws(() => facts.tip("refs/heads/b"), /ended with status/, String(status));
    assert.throws(() => facts.pins(), /ended with status/, String(status));
  }
});

test("a listing that ends with status 1 is not a list", () => {
  const { facts } = factsOf(() => ({ status: 1, stdout: "" }));
  assert.throws(() => facts.pins(), /ended with status 1/);
  assert.throws(() => facts.branches(), /ended with status 1/);
});

test("a name that looks like an option never reaches git", () => {
  const { facts, calls } = factsOf(() => ({ status: 0, stdout: `${TIP}\n` }));
  assert.equal(facts.resolve("--output=/tmp/x"), null);
  assert.equal(facts.tip("-x"), null);
  assert.deepEqual(calls, []);
  assert.equal(facts.resolve("main"), TIP);
  assert.equal(calls.length, 1);
});

test("the -C directories chain from the working folder of the call", () => {
  const { facts, calls } = factsOf(() => ({ status: 0, stdout: `${TIP}\n` }), ["sub", "/abs", "../up"], "/work");
  facts.tip("refs/heads/b");
  assert.equal(calls[0].cwd, "/up");
});
