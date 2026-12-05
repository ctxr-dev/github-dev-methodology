import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewQueueNotice, waitingLimitOf } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/review-queue.mjs";

const DATA = { limits: { perPerson: 5, waiting: 5 } };
const reading = (value) => (key) => (key === "wip.review_queue" ? value : undefined);

test("the limit is the configured whole number, off is silent, and any other value is the shipped default", () => {
  assert.equal(waitingLimitOf(reading(7), DATA), 7);
  assert.equal(waitingLimitOf(reading("off"), DATA), null);
  for (const bad of [undefined, null, 0, -1, 2.5, "none", true]) assert.equal(waitingLimitOf(reading(bad), DATA), 5, String(bad));
});

test("the sixth waiting pull request gets one warning line that names the count, the limit and the key and asks once", () => {
  const line = reviewQueueNotice({ read: reading(5), waiting: 5, data: DATA });
  assert.equal(typeof line, "string");
  assert.equal(line.includes("\n"), false);
  assert.match(line, /waiting for you: 5\b/);
  assert.match(line, /limit is 5\b/);
  assert.match(line, /wip\.review_queue/);
  assert.equal(line.split("?").length - 1, 1);
  assert.match(line, /nothing is refused/);
});

test("below the limit, with the limit off and with a count that is no whole number there is no line", () => {
  assert.equal(reviewQueueNotice({ read: reading(5), waiting: 4, data: DATA }), null);
  assert.equal(reviewQueueNotice({ read: reading("off"), waiting: 50, data: DATA }), null);
  for (const waiting of [undefined, null, Number.NaN, -1, 5.5]) assert.equal(reviewQueueNotice({ read: reading(1), waiting, data: DATA }), null, String(waiting));
});

test("a limit above the shipped default moves the line with it", () => {
  assert.equal(reviewQueueNotice({ read: reading(9), waiting: 8, data: DATA }), null);
  assert.match(reviewQueueNotice({ read: reading(9), waiting: 9, data: DATA }), /limit is 9\b/);
});

test("an unset limit reads the shipped default of the data file", () => {
  assert.match(reviewQueueNotice({ read: reading(undefined), waiting: 5, data: DATA }), /limit is 5\b/);
  assert.equal(reviewQueueNotice({ read: reading(undefined), waiting: 4, data: DATA }), null);
});
