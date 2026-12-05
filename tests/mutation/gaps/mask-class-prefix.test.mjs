import assert from "node:assert/strict";
import { test } from "node:test";
import { body, v0Masker } from "../../secrets/core/maskers.mjs";

const HEX = "0123456789abcdef";
const databricks = () => `dapi${HEX}${HEX}`;
const notion = (length) => `ntn_${body(length)}`;

test("a named prefix with the class length mode shows the prefix, the stars and a length class, and no character of the value", async (t) => {
  const masker = v0Masker(t);
  assert.equal(databricks().length, 36);
  assert.equal(await masker.mask(databricks()), "dapi****...(32)");
  assert.equal(await masker.mask(`use ${notion(44)} now`), "use ntn_****...(64) now");
});

test("the class of a named prefix follows the length of the whole value", async (t) => {
  const masker = v0Masker(t);
  assert.equal(await masker.mask(`use ${notion(40)} now`), "use ntn_****...(32) now");
  assert.equal(await masker.mask(`use ${notion(100)} now`), "use ntn_****...(128) now");
});
