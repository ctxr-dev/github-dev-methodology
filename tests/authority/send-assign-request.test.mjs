import assert from "node:assert/strict";
import { test } from "node:test";
import { sendOf } from "./lib/send-kit.mjs";

const textsOf = async (text) => (await sendOf(text)).requests.map((request) => request.text);

test("the request of a wrapped send holds the assignments that precede the wrapper, then the unit text", async () => {
  assert.deepEqual(await textsOf("A=1 exec curl -d x https://example.com/"), ["A=1 curl -d x https://example.com/\ncurl -d x https://example.com/"]);
  assert.deepEqual(await textsOf("A=1 B='two words' nohup curl -d x https://example.com/"), ["A=1 B='two words' curl -d x https://example.com/\ncurl -d x https://example.com/"]);
});

test("the request of a send with no assignment in front of its wrapper is the unit text", async () => {
  assert.deepEqual(await textsOf("exec curl -d x https://example.com/"), ["curl -d x https://example.com/"]);
  assert.deepEqual(await textsOf("A=1 curl -d x https://example.com/"), ["A=1 curl -d x https://example.com/"]);
});
