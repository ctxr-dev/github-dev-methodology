import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { checkPrivateStrings, normalize } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/private-strings.mjs";
import { put, world } from "./lib/checks-world.mjs";

const kinds = (ports, text) => checkPrivateStrings(ports, [{ place: "diff", text }]).hits.map((hit) => hit.kind);
const seedRepository = (home, owner, repo) => put(join(home, "repos", "github.com", owner, repo, "marker"), "");
const spell = (name, separator, replacement) => name.replaceAll(separator, replacement);
const at = (...points) => points.map((point) => String.fromCodePoint(point));

const DASHES = at(0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2015, 0x2212, 0xfe58, 0xfe63, 0xff0d, 0x058a, 0x05be, 0x1806, 0x2e3a, 0x301c, 0x30a0, 0xfe31, 0xfe32);
const LOW_LINES = at(0x203f, 0x2040, 0x2054, 0xfe33, 0xfe4d, 0xff3f);
const DOTS = at(0x3002, 0x2024, 0xff0e);
const SLASHES = at(0x2044, 0x2215, 0x29f8, 0xff0f);

test("a name that holds a hyphen is found when the text spells every hyphen as a dash or minus of another kind", (t) => {
  const w = world(t, { user: "patricia" });
  seedRepository(w.home, "acme-corp", "payroll-service");
  for (const dash of DASHES) {
    assert.deepEqual(kinds(w.ports, `see ${spell("payroll-service", "-", dash)}`), ["repository"], `U+${dash.codePointAt(0).toString(16)}`);
    assert.deepEqual(kinds(w.ports, `see ${spell("acme-corp", "-", dash)}`), ["owner"], `U+${dash.codePointAt(0).toString(16)}`);
  }
});

test("a name that holds an underscore, a dot or a slash is found when the text spells it as a look-alike", (t) => {
  const w = world(t);
  seedRepository(w.home, "acme-corp", "payroll_service");
  seedRepository(w.home, "acme-corp", "ledger.core");
  seedRepository(w.home, "acme", "core");
  for (const mark of LOW_LINES) assert.deepEqual(kinds(w.ports, `see ${spell("payroll_service", "_", mark)}`), ["repository"], `U+${mark.codePointAt(0).toString(16)}`);
  for (const mark of DOTS) assert.deepEqual(kinds(w.ports, `see ${spell("ledger.core", ".", mark)}`), ["repository"], `U+${mark.codePointAt(0).toString(16)}`);
  for (const mark of SLASHES) assert.deepEqual(kinds(w.ports, `see ${spell("acme/core", "/", mark)}`), ["repository"], `U+${mark.codePointAt(0).toString(16)}`);
});

test("a separator stays a separator: a name with no hyphen is not found in text that has one, and plain text with a dash stays clean", (t) => {
  const w = world(t, { user: "patricia" });
  seedRepository(w.home, "acme-corp", "payroll");
  seedRepository(w.home, "other-corp", "ledgerservice");
  assert.deepEqual(kinds(w.ports, `see ledger${DASHES[0]}service`), []);
  assert.deepEqual(kinds(w.ports, `a fix ${DASHES[1]} for the build ${DASHES[3]} done`), []);
});

test("the fold changes only separators: letters, digits, case and spaces fold as before", () => {
  assert.equal(normalize(`Payroll${DASHES[0]}Service 2${DASHES[6]}b`), "payroll-service 2-b");
  assert.equal(normalize("  A   b\u00a0c "), "a b c");
  assert.equal(normalize("ａｃｍｅ"), "acme");
});
