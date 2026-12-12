import assert from "node:assert/strict";
import { test } from "node:test";
import { childIndex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unit-tree.mjs";

const unit = (id, parent) => ({ id, parent });

test("the child index lists the children of each unit in order and skips a unit that names itself as parent", () => {
  const index = childIndex([unit(0, null), unit(1, 0), unit(2, 0), unit(3, 1), unit(4, 4), unit(5, 99)]);
  assert.deepEqual([...index.entries()], [[0, [1, 2]], [1, [3]], [2, []], [3, []], [4, []], [5, []]]);
});

test("the child index of tens of thousands of units is built in linear time", () => {
  const units = Array.from({ length: 40000 }, (_, id) => unit(id, id === 0 ? null : 0));
  const started = Date.now();
  const index = childIndex(units);
  assert.equal(index.get(0).length, 39999);
  assert.ok(Date.now() - started < 1000, `built in ${Date.now() - started} ms`);
});
