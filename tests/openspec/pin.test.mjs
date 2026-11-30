import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import { check } from "../tools/openspec/guards/pin.mjs";
import { readPin, regen, sha256 } from "../tools/openspec/regen.mjs";
import { makeFakeOpenspec, profileText, tempDir } from "./fake-bins.mjs";

const SKILL = ".claude/skills/openspec-explore/SKILL.md";
const ARCHIVE = ".claude/skills/openspec-archive-change/SKILL.md";
let bin;

before(() => {
  bin = makeFakeOpenspec();
});

function pinnedRoot() {
  const root = tempDir("pin");
  mkdirSync(join(root, "openspec"), { recursive: true });
  writeFileSync(join(root, "openspec", "profile.json"), profileText());
  regen({ root, bin });
  return root;
}

function rewrite(root, path, edit) {
  const full = join(root, path);
  writeFileSync(full, edit(readFileSync(full, "utf8")));
}

function rewritePin(root, edit) {
  const pin = readPin(root);
  edit(pin);
  writeFileSync(join(root, "openspec", "pin.json"), `${JSON.stringify(pin, null, 2)}\n`);
}

function refreshDigest(root, path) {
  rewritePin(root, (pin) => {
    pin.files[path] = sha256(readFileSync(join(root, path), "utf8"));
  });
}

test("a freshly regenerated tree passes", async () => {
  assert.deepEqual(await check({ root: pinnedRoot(), openspecBin: bin }), []);
});

test("a binary of another version fails", async () => {
  const root = pinnedRoot();
  rewritePin(root, (pin) => {
    pin.openspec = "1.14.0";
  });
  const failures = await check({ root, openspecBin: bin });
  assert.ok(failures.some((f) => f.includes("--version is 1.14.1, pin.json says 1.14.0")), failures.join("\n"));
});

test("a missing binary fails and does not throw", async () => {
  const failures = await check({ root: pinnedRoot(), openspecBin: "/nonexistent/openspec" });
  assert.ok(failures.some((f) => f.includes("missing or not runnable")));
});

test("a SKILL.md with another generatedBy fails", async () => {
  const root = pinnedRoot();
  rewrite(root, SKILL, (t) => t.replace('generatedBy: "1.14.1"', 'generatedBy: "1.13.0"'));
  const failures = await check({ root, openspecBin: bin });
  assert.ok(failures.some((f) => f.includes(`generatedBy of ${SKILL} is 1.13.0, pin.json says 1.14.1`)));
});

test("a hand edit of a generated file fails on its digest", async () => {
  const root = pinnedRoot();
  rewrite(root, SKILL, (t) => `${t}\nHand edit.\n`);
  const failures = await check({ root, openspecBin: bin });
  assert.ok(failures.some((f) => f.includes(`sha256 of ${SKILL} differs from pin.json`)));
});

test("a pinned file that is missing on disk fails", async () => {
  const root = pinnedRoot();
  rewritePin(root, (pin) => {
    pin.files["extra/file.md"] = "0".repeat(64);
  });
  const failures = await check({ root, openspecBin: bin });
  assert.ok(failures.some((f) => f.includes("extra/file.md is listed in pin.json and missing")));
});

test("a SKILL.md without internal: true fails even when its digest is pinned", async () => {
  const root = pinnedRoot();
  rewrite(root, SKILL, (t) => t.replace("  internal: true\n", ""));
  refreshDigest(root, SKILL);
  const failures = await check({ root, openspecBin: bin });
  assert.ok(failures.some((f) => f.includes(`${SKILL} has no internal: true`)));
});

test("openspec update dropping the archive patch fails the fresh regen comparison", async () => {
  const root = pinnedRoot();
  rewrite(root, ARCHIVE, (t) => t.replace("node tests/tools/openspec/cli.mjs archive", "openspec archive"));
  refreshDigest(root, ARCHIVE);
  const failures = await check({ root, openspecBin: bin });
  assert.deepEqual(failures, [`regen differs from the committed file: ${ARCHIVE}`]);
});

test("a pinned file that regen no longer produces fails", async () => {
  const root = pinnedRoot();
  writeFileSync(join(root, "openspec", "profile.json"), profileText(["propose"]));
  const failures = await check({ root, openspecBin: bin });
  assert.ok(failures.some((f) => f.includes(`pin.json lists ${ARCHIVE} but regen no longer produces it`)));
});

test("a file that regen produces and pin.json does not list fails", async () => {
  const root = pinnedRoot();
  rewritePin(root, (pin) => {
    delete pin.files[SKILL];
  });
  const failures = await check({ root, openspecBin: bin });
  assert.ok(failures.some((f) => f.includes(`regen produces ${SKILL} but pin.json does not list it`)));
});

test("a missing pin.json fails and does not throw", async () => {
  const failures = await check({ root: tempDir("nopin"), openspecBin: bin });
  assert.deepEqual(failures, ["openspec/pin.json is missing"]);
});
