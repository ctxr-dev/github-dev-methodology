import assert from "node:assert/strict";
import { test } from "node:test";
import { accessOf, pushedAt, requiredRows, severityOf, threadSeverity } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/facts.mjs";

const MAP = { nit: "lower", "potential issue": "top", minor: "lower", critical: "top" };
const isWrite = (words) => words.includes("write");

test("an owner has write access with no read, and a contributor never has it, even when a permission is given", () => {
  assert.deepEqual(accessOf({ association: "owner", isWrite }), { writeAccess: true, unreadable: false });
  assert.deepEqual(accessOf({ association: "contributor", permission: ["write"], isWrite }), { writeAccess: false, unreadable: false });
  assert.deepEqual(accessOf({ association: "none", isWrite }), { writeAccess: false, unreadable: false });
});

test("a member or collaborator is read once: write counts, read does not, a missing or failed read is unreadable", () => {
  assert.equal(accessOf({ association: "member", permission: ["write"], isWrite }).writeAccess, true);
  assert.equal(accessOf({ association: "collaborator", permission: ["read"], isWrite }).writeAccess, false);
  for (const permission of [null, undefined]) assert.deepEqual(accessOf({ association: "member", permission, isWrite }), { writeAccess: false, unreadable: true });
});

test("the label is read from the first line only, whole words only, and top wins over lower", () => {
  assert.equal(severityOf("Nit: rename this", MAP), "lower");
  assert.equal(severityOf("_Minor_ | style", MAP), "lower");
  assert.equal(severityOf("**Potential issue** | minor", MAP), "top");
  assert.equal(severityOf("Looks fine\nnit: hidden in a later line", MAP), "top");
  assert.equal(severityOf("a nitpick is not the word nit", { nit: "lower" }), "lower");
  assert.equal(severityOf("unitary tests", { nit: "lower" }), "top");
  assert.equal(severityOf("no label at all", MAP), "top");
  assert.equal(severityOf("", MAP), "top");
  assert.equal(severityOf(null, MAP), "top");
  assert.equal(severityOf("nit", { nit: 5, "": "lower" }), "top");
});

test("a bot comment edited by another actor, or whose edit cannot be read, is top; the bot editing itself keeps the label", () => {
  const first = { body: "nit: x", author: { login: "bot[bot]" }, editor: null, lastEditedAt: null };
  const read = (firstComment, authorKind = "bot") => threadSeverity({ firstComment, authorKind, severityMap: MAP });
  assert.equal(read(first), "lower");
  assert.equal(read({ ...first, lastEditedAt: "2026-12-01T09:00:00Z", editor: { login: "mallory" } }), "top");
  assert.equal(read({ ...first, lastEditedAt: "2026-12-01T09:00:00Z", editor: null }), "top");
  assert.equal(read({ ...first, lastEditedAt: "2026-12-01T09:00:00Z", editor: { login: "bot[bot]" } }), "lower");
  const { editor, ...noEditor } = first;
  assert.equal(read(noEditor), "top");
  assert.equal(read(undefined), "top");
  assert.equal(read(first, "human"), "top");
});

test("a required name that never reported gets a missing row, and a reported one does not", () => {
  const rows = requiredRows({ reported: ["test"], required: ["test", "lint"] });
  assert.deepEqual(rows, [{ name: "lint", required: true, state: "missing", result: null, attempt: null, failureClass: null }]);
  assert.deepEqual(requiredRows({ reported: [], required: [] }), []);
});

test("C145: the push time is the force-push of this head, else the first time the head was seen and never a later poll", () => {
  const seen = new Map();
  assert.equal(pushedAt({ forcePushes: [{ oid: "other", at: "2026-12-01T08:00:00Z" }, { oid: "h", at: "2026-12-01T08:30:00Z" }], headSha: "h", seen, nowIso: "2026-12-01T09:00:00Z" }), "2026-12-01T08:30:00Z");
  assert.equal(pushedAt({ forcePushes: [], headSha: "h2", seen, nowIso: "2026-12-01T09:00:00Z" }), "2026-12-01T09:00:00Z");
  assert.equal(pushedAt({ forcePushes: [], headSha: "h2", seen, nowIso: "2026-12-01T09:30:00Z" }), "2026-12-01T09:00:00Z");
});
