import assert from "node:assert/strict";
import { test } from "node:test";
import { TAG_CHAIN_CAP, tagObjects } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushrange.mjs";

const id = (n) => String(n).padStart(40, "0");
const body = (target, type) => `object ${id(target)}\ntype ${type}\ntag t\ntagger t <t@example.test> 1 +0000\n\nmessage\n`;
const BATCH = "--batch-check=%(objecttype) %(objectname)";

function fakeRead({ checked, objects = {}, status = 0 }) {
  const calls = [];
  const read = (args, extra) => {
    calls.push({ args, extra });
    if (args[1] === BATCH) return { status, stdout: checked };
    const text = objects[args[2]];
    return text === undefined ? { status: 128, stdout: "" } : { status: 0, stdout: text };
  };
  return { read, calls };
}

function chainOf(length) {
  const objects = {};
  for (let level = 1; level <= length; level += 1) objects[id(level)] = body(level + 1, level === length ? "commit" : "tag");
  return objects;
}

test("no pushed ref means no read at all", () => {
  const { read, calls } = fakeRead({ checked: "" });
  assert.deepEqual(tagObjects(read, []), []);
  assert.equal(calls.length, 0);
});

test("refs that hold commits give no tag object, and the names go in one per line", () => {
  const { read, calls } = fakeRead({ checked: `commit ${id(1)}\ncommit ${id(2)}\n` });
  assert.deepEqual(tagObjects(read, ["HEAD", "refs/heads/x"]), []);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].extra.input, "HEAD\nrefs/heads/x\n");
});

test("a tag gives its own object and every tag object it points through, sorted and once", () => {
  const objects = { [id(2)]: body(3, "tag"), [id(3)]: body(4, "commit"), [id(1)]: body(3, "tag") };
  const { read } = fakeRead({ checked: `tag ${id(2)}\ntag ${id(1)}\ncommit ${id(9)}\n`, objects });
  assert.deepEqual(tagObjects(read, ["a", "b", "c"]), [id(1), id(2), id(3)]);
});

test("a chain of exactly the cap is read and a chain one deeper is refused", () => {
  const exact = fakeRead({ checked: `tag ${id(1)}\n`, objects: chainOf(TAG_CHAIN_CAP) });
  assert.equal(tagObjects(exact.read, ["a"]).length, TAG_CHAIN_CAP);
  const deeper = fakeRead({ checked: `tag ${id(1)}\n`, objects: chainOf(TAG_CHAIN_CAP + 1) });
  assert.equal(tagObjects(deeper.read, ["a"]), null);
});

test("a failed check, a missing object, a short answer and a tag that cannot be read all fail closed", () => {
  assert.equal(tagObjects(fakeRead({ checked: `commit ${id(1)}\n`, status: 128 }).read, ["a"]), null);
  assert.equal(tagObjects(fakeRead({ checked: "a missing\n" }).read, ["a"]), null);
  assert.equal(tagObjects(fakeRead({ checked: `commit ${id(1)}\n` }).read, ["a", "b"]), null);
  assert.equal(tagObjects(fakeRead({ checked: `tag ${id(1)}\n` }).read, ["a"]), null);
  assert.equal(tagObjects(fakeRead({ checked: `tag ${id(1)}\n`, objects: { [id(1)]: "not a tag object\n" } }).read, ["a"]), null);
});
