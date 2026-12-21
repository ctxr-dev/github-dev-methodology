import assert from "node:assert/strict";
import { test } from "node:test";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const innermost = (text) => unwrap(text).units.filter((unit) => unit.call !== null).reduce((best, unit) => (unit.depth >= best.depth ? unit : best));

test("an assignment in front of a wrapper word reaches the unit of the wrapped call", () => {
  for (const wrapper of ["exec", "command", "nohup", "timeout 5", "nice -n 5", "time", "stdbuf -o0", "env", "xargs"]) {
    assert.deepEqual(innermost(`A=1 ${wrapper} curl -d x https://example.com/`).assigned, ["A=1"], wrapper);
  }
  assert.deepEqual(innermost("A=1 eval 'curl -d x https://example.com/'").assigned, ["A=1"]);
  assert.deepEqual(innermost("A+=1 sh -c 'curl -d x https://example.com/'").assigned, ["A+=1"]);
});

test("the assignments of nested wrappers add up and the assignments of env stay with its call", () => {
  assert.deepEqual(innermost("A=1 timeout 5 nice -n 5 exec curl -d x https://example.com/").assigned, ["A=1"]);
  assert.deepEqual(innermost("A=1 sh -c 'B=2 exec curl -d x https://example.com/'").assigned, ["A=1", "B=2"]);
  assert.deepEqual(innermost("A=1 timeout 5 env B=2 curl -d x https://example.com/").assigned, ["A=1"]);
});

test("every segment of a shell text takes the assignments that precede the shell", () => {
  const unit = innermost("A=1 sh -c 'echo ready; curl -d x https://example.com/'");
  assert.equal(unit.call.segments.length, 2);
  assert.deepEqual(unit.assigned, ["A=1"]);
});

test("a command substitution and a plain call take no assignment of a call that they do not wrap", () => {
  assert.deepEqual(innermost("A=1 echo $(curl -d x https://example.com/)").assigned, []);
  assert.deepEqual(innermost("curl -d x https://example.com/").assigned, []);
  assert.deepEqual(innermost("A=1 curl -d x https://example.com/").assigned, []);
});
