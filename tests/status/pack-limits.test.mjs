import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCEPTANCE, issue, makeWorld, PERMISSIONS, text } from "./lib/pack-world.mjs";
import { load } from "./lib/paths.mjs";

const { createContextPack, PACK_MAX_CHARS } = await load("core/context/pack.mjs");

const HOSTILE = `${"x".repeat(5000)}\nforged: line\u001b[2J`;
const CONTROL = /[\u0000-\u001f\u007f]/;
const WRITER = { permission: "write", role_name: "write" };

const packOf = ({ workItems, readFile }) => createContextPack({
  config: (key) => ({ "tracker.kind": "github", "review.reviewers": {} })[key],
  workItems,
  permissionOf: async () => WRITER,
  readFile,
});

function assertSafe(lines) {
  assert.ok(text(lines).length <= PACK_MAX_CHARS, String(text(lines).length));
  for (const line of lines) assert.equal(CONTROL.test(line), false, JSON.stringify(line.slice(0, 120)));
}

test("a host error that is 5,000 characters long and holds a newline and an escape is one safe, cut line in the pack", async () => {
  const workItems = { get: async () => { throw new Error(HOSTILE); } };
  const lines = await packOf({ workItems })({ key: "12" });
  assert.equal(lines.length, 1);
  assertSafe(lines);
  assert.match(lines[0], /^context for 12: issue 12 could not be read: x+/);
});

test("the same error from the comments read is a safe note that stays in the pack", async () => {
  const workItems = { get: async () => issue(12, { body: ACCEPTANCE }), comments: async () => { throw new Error(HOSTILE); } };
  const lines = await packOf({ workItems })({ key: "12" });
  assertSafe(lines);
  assert.match(text(lines), /the comments of issue 12 could not be read: x+/);
});

test("the same error from the brief file is one safe, cut line", async () => {
  const lines = await packOf({ workItems: null, readFile: () => { throw new Error(HOSTILE); } })({ key: "12", briefFile: "/work/brief.md" });
  assert.equal(lines.length, 1);
  assertSafe(lines);
  assert.match(lines[0], /^context for 12: the brief file could not be read: x+/);
});

test("an ancestor that cannot be read is named with its reason, and an ancestor that was deleted is not", async () => {
  const child = issue(12, { body: ACCEPTANCE, parent: 7 });
  const broken = { get: async (number) => { if (number === 12) return child; throw new Error("the host answered 502\nbad gateway"); }, comments: async () => [] };
  const lines = await packOf({ workItems: broken })({ key: "12" });
  assertSafe(lines);
  assert.match(text(lines), /ancestor 7 could not be read: the host answered 502/);
  const deleted = { get: async (number) => (number === 12 ? child : null), comments: async () => [] };
  assert.doesNotMatch(text(await packOf({ workItems: deleted })({ key: "12" })), /ancestor 7/);
});

test("forty commenters with no write-capable association cost no permission read and are all left out", async () => {
  const strangers = Array.from({ length: 40 }, (_, index) => ({ who: `stranger${index}`, association: "NONE", text: `comment ${index}` }));
  const world = makeWorld({ issues: [issue(12, { body: ACCEPTANCE })], comments: { 12: strangers } });
  const lines = await world.pack({ key: "12" });
  assert.deepEqual(world.calls.permission, ["octo"]);
  assert.match(text(lines), /left out of this context: 40 comments/);
});

test("the permission reads of one pack stop at 30 people, and the rest are left out", async () => {
  const members = Array.from({ length: 40 }, (_, index) => ({ who: `member${index}`, association: "MEMBER", text: `comment ${index}` }));
  const permissions = Object.fromEntries([["octo", PERMISSIONS.octo], ...members.map((comment) => [comment.who, PERMISSIONS.writer])]);
  const world = makeWorld({ issues: [issue(12, { body: ACCEPTANCE })], comments: { 12: members }, permissions });
  const lines = await world.pack({ key: "12" });
  assert.equal(world.calls.permission.length, 30);
  assert.match(text(lines), /left out of this context: 11 comments/);
});

const STRANGER = { permission: "none", role_name: "none" };
const asReviewer = (entry) => ({ when: "always", rules: {}, ...entry });

async function keptComments({ reviewers, comment }) {
  const permissions = { octo: PERMISSIONS.octo, [comment.who]: STRANGER };
  const world = makeWorld({ issues: [issue(12, { body: ACCEPTANCE })], comments: { 12: [{ association: "NONE", text: "keep the header row", ...comment }] }, reviewers, permissions });
  return text(await world.pack({ key: "12" }));
}

test("a bot reviewer is matched by its node id and kind even when the host prints its login without [bot]", async () => {
  const reviewers = { copilot: asReviewer({ kind: "bot", who: "copilot-pull-request-reviewer[bot]", id: "BOT_1" }) };
  const joined = await keptComments({ reviewers, comment: { who: "copilot-pull-request-reviewer", kind: "bot", id: "BOT_1" } });
  assert.match(joined, /keep the header row/);
});

test("a reused login with another node id is not the configured reviewer", async () => {
  const reviewers = { dana: asReviewer({ kind: "human", who: "dana", id: "USER_2" }) };
  const joined = await keptComments({ reviewers, comment: { who: "dana", kind: "human", id: "USER_9" } });
  assert.equal(joined.includes("keep the header row"), false);
  assert.match(joined, /left out of this context: 1 comment/);
});

test("a reviewer entry with no id matches nobody, not even the person whose login it names", async () => {
  const reviewers = { dana: asReviewer({ kind: "human", who: "dana" }) };
  const joined = await keptComments({ reviewers, comment: { who: "dana", kind: "human", id: "USER_2" } });
  assert.equal(joined.includes("keep the header row"), false);
});

test("a human with the id of a bot reviewer is not that reviewer", async () => {
  const reviewers = { copilot: asReviewer({ kind: "bot", who: "copilot[bot]", id: "NODE_7" }) };
  const joined = await keptComments({ reviewers, comment: { who: "copilot", kind: "human", id: "NODE_7" } });
  assert.equal(joined.includes("keep the header row"), false);
});
