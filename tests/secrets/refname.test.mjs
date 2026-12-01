import assert from "node:assert/strict";
import { test } from "node:test";
import { printRef } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/refname.mjs";
import { SEED, seededMasker } from "../seams/lib/masker.mjs";

test("an ordinary ref prints as kind and name", async () => {
  const masker = seededMasker();
  assert.equal(await printRef("refs/heads/feature/login", masker), "heads/feature/login");
  assert.equal(await printRef("refs/tags/v1", masker), "tags/v1");
});

test("a long name is cut at 40 characters and ended with three dots", async () => {
  assert.equal(await printRef(`refs/heads/${"a".repeat(100)}`, seededMasker()), `heads/${"a".repeat(40)}...`);
  assert.equal(await printRef(`refs/heads/${"a".repeat(40)}`, seededMasker()), `heads/${"a".repeat(40)}`);
});

test("a token-shaped branch prints as <ref> although its first 40 characters hold no whole token", async () => {
  const ref = `refs/heads/${"a".repeat(30)}${SEED}${"z".repeat(30)}`;
  assert.ok(!ref.slice(0, 11 + 40).includes(SEED));
  const printed = await printRef(ref, seededMasker());
  assert.equal(printed, "<ref>");
  assert.ok(!printed.includes("ghp_"));
});

test("characters that text-classes refuses are printed as \\u escapes", async () => {
  assert.equal(await printRef("refs/heads/a\u202eb", seededMasker()), "heads/a\\u202eb");
});
