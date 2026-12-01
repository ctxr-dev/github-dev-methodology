import assert from "node:assert/strict";
import { test } from "node:test";
import { inheritWrites, setWrite } from "../../plugins/calmer/skills/calmer/scripts/core/init/entry-writes.mjs";

const KEY = "review.mode";
const binding = { keys: [KEY] };
const botQuestion = { entry: "bot" };
const plainQuestion = {};
const stateWith = (own) => ({
  scope: "repo",
  layers: [{ scope: "global", set: { [KEY]: { bot: "gate" } } }, ...(own === undefined ? [] : [{ scope: "repo", set: { [KEY]: own } }])],
});

test("an entry is written beside the entries that this layer holds and never takes one from a layer above", () => {
  assert.deepEqual(setWrite(stateWith({ human: "advisory" }), botQuestion, binding, "approvals_count"), { op: "set", key: KEY, value: { human: "advisory", bot: "approvals_count" } });
  assert.deepEqual(setWrite(stateWith(undefined), botQuestion, binding, "advisory"), { op: "set", key: KEY, value: { bot: "advisory" } });
});

test("an entry that the layer already holds is replaced and keeps its place", () => {
  assert.deepEqual(setWrite(stateWith({ bot: "gate", human: "advisory" }), botQuestion, binding, "advisory").value, { bot: "advisory", human: "advisory" });
});

test("a question with no entry writes the whole value", () => {
  assert.deepEqual(setWrite(stateWith({ human: "advisory" }), plainQuestion, binding, { bot: "gate" }), { op: "set", key: KEY, value: { bot: "gate" } });
});

test("inherit removes only the entry, and removes the key when nothing else is left", () => {
  assert.deepEqual(inheritWrites(stateWith({ bot: "gate", human: "advisory" }), botQuestion, binding), [{ op: "set", key: KEY, value: { human: "advisory" } }]);
  assert.deepEqual(inheritWrites(stateWith({ bot: "gate" }), botQuestion, binding), [{ op: "unset", key: KEY }]);
  assert.deepEqual(inheritWrites(stateWith(undefined), botQuestion, binding), [{ op: "unset", key: KEY }]);
});

test("inherit of an entry that the layer does not hold leaves the other entries as they are", () => {
  assert.deepEqual(inheritWrites(stateWith({ human: "advisory" }), botQuestion, binding), [{ op: "set", key: KEY, value: { human: "advisory" } }]);
});

test("inherit of a question with no entry unsets every key of its binding", () => {
  assert.deepEqual(inheritWrites(stateWith({ bot: "gate" }), plainQuestion, { keys: ["a", "b"] }), [{ op: "unset", key: "a" }, { op: "unset", key: "b" }]);
});

test("the state is not changed by a write", () => {
  const state = stateWith({ human: "advisory" });
  const before = JSON.stringify(state);
  setWrite(state, botQuestion, binding, "gate");
  inheritWrites(state, botQuestion, binding);
  assert.equal(JSON.stringify(state), before);
});
