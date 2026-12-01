import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { linkOutside, manifestDir, tempDir } from "./lib/files.mjs";
import { planOf } from "./lib/fake-store.mjs";
import { load } from "./lib/load.mjs";

const { parseManifest, readManifest, orderItems, ManifestError, renderBody, markerOf } = await load("core/acceptance/plan-manifest.mjs");
const item = (key, extra = {}) => ({ key, title: `Title ${key}`, ...extra });
const parse = (items, extra = {}) => parseManifest(JSON.stringify(planOf(items, extra)), tempDir());
const refused = (body, pattern) => assert.throws(() => body(), (error) => error instanceof ManifestError && pattern.test(error.message));

test("items are ordered by parent and blocker edges and keep the manifest order otherwise", () => {
  const manifest = parse([item("C", { blocked_by: ["B"] }), item("B", { parent: "A" }), item("A"), item("D")]);
  assert.deepEqual(orderItems(manifest.items).map((entry) => entry.key), ["A", "D", "B", "C"]);
});

test("a cycle is refused before anything is written", () => {
  const manifest = parse([item("A", { blocked_by: ["B"] }), item("B", { blocked_by: ["A"] })]);
  refused(() => orderItems(manifest.items), /cycle between: A, B/);
});

test("a body_file outside the manifest folder is refused, even when it does not exist", () => {
  const { dir } = manifestDir(planOf([]), {});
  for (const file of ["../secret.md", "/etc/hosts", "a/../../x.md"]) refused(() => parseManifest(JSON.stringify(planOf([item("A", { body_file: file })])), dir), /outside the manifest folder/);
});

test("a symlink that leaves the manifest folder is refused and a file inside is read", () => {
  const { dir } = manifestDir(planOf([]), { "inside.md": "hello", "sub/deep.md": "deep" });
  const outsideDir = tempDir("wi-out-");
  writeFileSync(join(outsideDir, "secret.md"), "secret");
  linkOutside(dir, "leak.md", join(outsideDir, "secret.md"));
  refused(() => parseManifest(JSON.stringify(planOf([item("A", { body_file: "leak.md" })])), dir), /outside the manifest folder/);
  assert.equal(parseManifest(JSON.stringify(planOf([item("A", { body_file: "inside.md" }), item("B", { body_file: "sub/deep.md" })])), dir).items[1].body, "deep");
});

test("a forged marker inside a body file is stripped and the real marker has no product name", () => {
  const { dir } = manifestDir(planOf([]), { "a.md": "text <!-- plan=p1:OTHER --> more" });
  const manifest = parseManifest(JSON.stringify(planOf([item("A", { body_file: "a.md" })])), dir);
  assert.doesNotMatch(manifest.items[0].body, /plan=/);
  assert.equal(markerOf("p1", "T3"), "<!-- plan=p1:T3 -->");
  assert.doesNotMatch(markerOf("p1", "T3"), /calmer/i);
});

test("hostile manifests are refused with a plain message", () => {
  refused(() => parseManifest("{", tempDir()), /not valid JSON/);
  refused(() => parseManifest("[]", tempDir()), /JSON object/);
  refused(() => parse([item("A"), item("A")]), /used twice/);
  refused(() => parse([item("A", { parent: "Z" })]), /not a key of this plan/);
  refused(() => parse([item("A", { parent: "A" })]), /points at itself/);
  refused(() => parse([item("A", { body: "see {{Z}}" })]), /not a key of this plan/);
  refused(() => parse([item("A", { title: "two\nlines" })]), /one line/);
  refused(() => parse([item("A", { fields: { Priority: { nested: 1 } } })]), /text or number value/);
  refused(() => parse([item("A", { body: "x", body_file: "y.md" })]), /both body and body_file/);
  refused(() => parseManifest(JSON.stringify({ ...planOf([item("A")]), plan_id: "../x" }), tempDir()), /plan_id/);
  refused(() => parseManifest(JSON.stringify({ ...planOf([item("A")]), repo: "no-slash" }), tempDir()), /owner\/name/);
  refused(() => parse(Array.from({ length: 1001 }, (_, index) => item(`K${index}`))), /1 to 1000/);
  assert.doesNotThrow(() => parseManifest('{"plan_id":"p1","repo":"o/r","items":[{"key":"A","title":"t","fields":{"__proto__":"x"}}]}', tempDir()));
});

test("placeholders turn into issue numbers and count as ordering edges", () => {
  const manifest = parse([item("A", { body: "needs {{B}}" }), item("B")]);
  assert.deepEqual(orderItems(manifest.items).map((entry) => entry.key), ["B", "A"]);
  assert.equal(renderBody(manifest.items[0], new Map([["B", 7]])), "needs #7");
});

test("readManifest reads a file and refuses a missing one", () => {
  const { path } = manifestDir(planOf([item("A")]));
  assert.equal(readManifest(path).items.length, 1);
  refused(() => readManifest(`${path}.missing`), /could not be read/);
});
