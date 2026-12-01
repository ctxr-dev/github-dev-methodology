import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { CORE_RULES, loadRules } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { SMALL } from "../secrets/core/helpers.mjs";
import { DATA_DIR, ROOT, v0Masker } from "../secrets/core/maskers.mjs";

const CORE_SOURCE = join(ROOT, "plugins", "calmer", "skills", "calmer", "scripts", "core", "secrets", "rules-core.mjs");

function dataFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => (item.isDirectory() ? dataFiles(join(dir, item.name)) : [join(dir, item.name)]));
}

test("loading the shipped dataset reads only files under assets/data/secrets", () => {
  const opened = [];
  const recording = (path) => {
    opened.push(path);
    return readFileSync(path);
  };
  const result = loadRules({ dir: DATA_DIR, read: recording, ...SMALL });
  assert.equal(result.ok, true, result.problems.join("\n"));
  assert.ok(opened.length >= 2);
  for (const path of opened) assert.ok(path.startsWith(`${DATA_DIR}${sep}`), `${path} is outside assets/data/secrets`);
});

test("the shipped dataset holds prefixes.json, shard files, the manifest, copy.json and notices of the documented names and nothing else", () => {
  const names = dataFiles(DATA_DIR).map((path) => relative(DATA_DIR, path).split(sep).join("/"));
  for (const name of names) assert.match(name, /^(?:prefixes\.json|manifest\.json|copy\.json|notices\/[A-Za-z0-9._-]+|shards\/(?:v0|[12]-\d{2})\.jsonl)$/, name);
  assert.ok(names.includes("prefixes.json"));
  assert.ok(names.some((name) => name.startsWith("shards/")));
});

test("every shard has at most 250 lines and no line is wider than a rule needs", () => {
  for (const path of dataFiles(join(DATA_DIR, "shards"))) {
    const lines = readFileSync(path, "utf8").split("\n").filter((line) => line !== "");
    assert.ok(lines.length <= 250, path);
    for (const line of lines) assert.ok(line.length < 2000, path);
  }
});

test("no committed dataset byte holds a contiguous secret in any profile", async (t) => {
  const masker = v0Masker(t);
  for (const path of dataFiles(DATA_DIR)) {
    const { hits, complete } = await masker.scan(readFileSync(path, "utf8"), { profile: "mask" });
    assert.equal(complete, true, path);
    assert.deepEqual(hits.map((hit) => `${hit.rule}:${hit.line}`), [], relative(ROOT, path));
  }
});

test("no example of a core rule stands contiguous in the core rule source", () => {
  const source = readFileSync(CORE_SOURCE, "utf8");
  for (const rule of CORE_RULES) for (const example of rule.examples) assert.equal(source.includes(example), false, rule.id);
});

test("every example is stored in two parts that only the loader joins", () => {
  const raw = readFileSync(join(DATA_DIR, "shards", "v0.jsonl"), "utf8").split("\n").filter((line) => line !== "");
  for (const line of raw) {
    const rule = JSON.parse(line);
    for (const example of rule.examples) assert.ok(Array.isArray(example) && example.length === 2, rule.id);
  }
});

test("the shipped v0 dataset digest and rule count are pinned by a fixture for the hand-off to secrets-controls", () => {
  const fixture = JSON.parse(readFileSync(join(ROOT, "tests", "fixtures", "secrets", "v0", "digest.json"), "utf8"));
  const result = loadRules({ dir: DATA_DIR, ...SMALL });
  assert.deepEqual({ ruleCount: result.ruleCount, digest: result.digest }, fixture);
});
