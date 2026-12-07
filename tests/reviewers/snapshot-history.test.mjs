import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { checkSnapshot } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { textDigest } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/round-apply.mjs";
import { SNAPSHOT_QUERY, buildSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { HEAD, comment, contextOf, rawOf, threadOf } from "./lib/raw.mjs";

const build = (raw) => buildSnapshot(raw, contextOf());
const oid = (letter) => letter.repeat(40);
const forcePush = (beforeCommit, at = "2026-12-01T09:00:00Z") => ({ __typename: "HeadRefForcePushedEvent", createdAt: at, afterCommit: { oid: HEAD }, beforeCommit });
const replaced = (letter, state) => forcePush({ oid: oid(letter), statusCheckRollup: state === null ? null : { state } });
const withEvents = (...nodes) => rawOf({ timelineItems: { nodes } });
const withThread = (...bodies) => rawOf({ reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [threadOf(bodies.map((body) => comment("octo", { body })))] } });
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

test("OA-5: the query reads the commit that a force push replaced, with its rollup state", () => {
  assert.match(SNAPSHOT_QUERY, /HeadRefForcePushedEvent \{ createdAt afterCommit \{ oid \} beforeCommit \{ oid statusCheckRollup \{ state contexts\(first: 100\)/);
});

test("OA-5: a red head that a force push replaced stays counted, a green or unreadable one does not", () => {
  const snapshot = build(withEvents(replaced("e", "FAILURE"), replaced("f", "SUCCESS"), replaced("1", null)));
  assert.deepEqual(snapshot.history.ciRedHeads, [oid("e")]);
});

test("OA-5: a replaced red head that is also among the recent commits counts once, and a replaced commit the host no longer has is skipped", () => {
  const recent = { nodes: [{ commit: { oid: oid("b"), statusCheckRollup: { state: "FAILURE" } } }] };
  const raw = rawOf({ recent, timelineItems: { nodes: [replaced("b", "ERROR"), forcePush(null), forcePush(undefined)] } });
  assert.deepEqual(build(raw).history.ciRedHeads, [oid("b")]);
});

test("OA-5: the head under watch is never listed as a replaced red head, so the round count adds it once", () => {
  const snapshot = build(withEvents(forcePush({ oid: HEAD, statusCheckRollup: { state: "FAILURE" } })));
  assert.deepEqual(snapshot.history.ciRedHeads, []);
});

test("OA-5: replaced red heads still satisfy the frozen snapshot contract", () => {
  assert.deepEqual(checkSnapshot(build(withEvents(replaced("e", "FAILURE")))), []);
});

test("a thread carries the sha256 of the NFC text of its last comment", () => {
  const [thread] = build(withThread("first", "cafe\u0301")).threads;
  assert.equal(thread.lastDigest, sha256("caf\u00e9"));
  assert.equal(thread.lastDigest, textDigest("cafe\u0301"));
});

test("an edit to the last comment changes the digest, and an earlier comment does not count", () => {
  const before = build(withThread("one", "two")).threads[0].lastDigest;
  assert.notEqual(before, build(withThread("one", "two, edited")).threads[0].lastDigest);
  assert.equal(before, build(withThread("another first", "two")).threads[0].lastDigest);
});

test("a thread with no comment carries no digest, and a snapshot with digests still satisfies the frozen contract", () => {
  assert.equal("lastDigest" in build(rawOf({ reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [threadOf([])] } })).threads[0], false);
  assert.deepEqual(checkSnapshot(build(withThread("one", "two"))), []);
});
