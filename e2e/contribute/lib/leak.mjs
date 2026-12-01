import assert from "node:assert/strict";
import { USER_NAMES, USER_SLUG } from "./world.mjs";

export const userNames = (c) => [
  USER_SLUG,
  USER_SLUG.split("/")[1],
  c.user.dir,
  USER_NAMES.file,
  USER_NAMES.subject,
  USER_NAMES.branch,
  c.world.sandbox.dirs.home,
  c.world.home,
];

export const holding = (texts, names) => names.filter((name) => texts.some((text) => text.toLowerCase().includes(name.toLowerCase())));

export function assertNoLeak(texts, names, what = "the posted text") {
  assert.ok(texts.length > 0, `${what} is empty, so the leak check proves nothing`);
  assert.deepEqual(holding(texts, names), [], `${what} holds names of the user repository`);
}

export function proveDetectorCanFail(names) {
  assert.deepEqual(holding([names.join(" | ")], names), names, "the leak detector does not see a name that is present");
}
