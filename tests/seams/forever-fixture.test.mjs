import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadFolder } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { ON_DISK_VERSION, createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { readSentinel } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { previewDigest, readStoredPreview } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { readSwitches } from "../../plugins/calmer/skills/calmer/scripts/core/switch.mjs";
import { seededMasker } from "./lib/masker.mjs";
import { REPO_ROOT, SKILL_DIR } from "./lib/tmp.mjs";

const FIXTURE = join(REPO_ROOT, "tests/fixtures/state/v2");
const ACCOUNT = join(FIXTURE, "account");
const HOME = join(FIXTURE, "home");
const atomic = () => createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });

test("the sentinel is one plain line and names the home", () => {
  const text = readFileSync(join(ACCOUNT, ".calmer.configured"), "utf8");
  assert.equal(text.split("\n").filter((line) => line !== "").length, 1);
  assert.deepEqual(readSentinel(ACCOUNT), { state: "ok", path: join(ACCOUNT, ".calmer.configured"), home: "/home/fixture/.calmer" });
});

test("every json file of the complete v2 home carries the on-disk version", () => {
  const { entries } = loadFolder(HOME);
  assert.ok(entries.length >= 2);
  for (const entry of entries) assert.equal(entry.value.v, ON_DISK_VERSION, entry.file);
  const recorded = JSON.parse(readFileSync(join(HOME, "state/tool-paths"), "utf8"));
  assert.equal(recorded.v, ON_DISK_VERSION);
  for (const tool of ["git", "gh", "ps"]) assert.match(recorded[tool], /^\//);
});

test("the switch file loads with the current reader", () => {
  const now = Date.parse("2030-01-01T09:30:00.000Z");
  assert.deepEqual(readSwitches({ home: HOME, now }), {
    guard: { active: true, until: "2030-01-01T10:00:00.000Z" },
    secrets: { active: true, until: "2030-01-01T10:30:00.000Z" },
  });
  assert.equal(readSwitches({ home: HOME, now: Date.parse("2030-01-01T11:00:00.000Z") }).guard.active, false);
});

test("the stored preview loads through its sink kind and its digest still matches", () => {
  const [name] = readdirSync(join(HOME, "previews"));
  const id = name.replace(/\.json$/, "");
  const stored = readStoredPreview({ atomic: atomic(), home: HOME, id });
  assert.ok(stored);
  assert.equal(stored.id, id);
  assert.equal(stored.digest, previewDigest(stored));
});
