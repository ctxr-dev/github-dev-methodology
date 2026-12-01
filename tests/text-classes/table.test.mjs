import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PINNED_UNICODE, TABLE_PATH, deriveTable, generate, outputs, renderTable } from "../tools/gen/unicode-classes.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const tableText = readFileSync(join(REPO_ROOT, TABLE_PATH), "utf8");
const table = JSON.parse(tableText);
const samples = JSON.parse(readFileSync(join(REPO_ROOT, "tests/fixtures/text-classes/samples.json"), "utf8"));
const CATEGORIES = ["Cc", "Cf", "Cn", "Co", "Cs", "Ll", "Lm", "Lo", "Lt", "Lu", "Mc", "Me", "Mn", "Nd", "Nl", "No", "Pc", "Pd", "Pe", "Pf", "Pi", "Po", "Ps", "Sc", "Sk", "Sm", "So", "Zl", "Zp", "Zs"];

function categoryAt(code) {
  let low = 0;
  let high = table.runs.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (table.runs[middle][0] <= code) low = middle;
    else high = middle - 1;
  }
  return table.runs[low][1];
}

const codeOf = (label) => Number.parseInt(label.slice(2), 16);
const inRanges = (ranges, code) => ranges.some(([start, end]) => code >= start && code <= end);

test("the table lives in the owned data folder and the generator names it as its one output", () => {
  assert.equal(TABLE_PATH, "plugins/calmer/skills/calmer/assets/data/unicode/unicode-classes.json");
  assert.deepEqual(outputs, [TABLE_PATH]);
});

test("the table, the generator and the sample fixture name the same pinned Unicode version", () => {
  assert.equal(table.v, 1);
  assert.equal(table.unicode, PINNED_UNICODE);
  assert.equal(samples.unicodeVersion, PINNED_UNICODE);
});

test("the table equals the pinned fixture of class samples on every Node leg", () => {
  let checked = 0;
  for (const [category, labels] of Object.entries(samples.classes)) {
    for (const label of labels) {
      assert.equal(categoryAt(codeOf(label)), category, `${label} is ${category}`);
      checked += 1;
    }
  }
  assert.ok(checked > 100);
  for (const label of samples.pictographic) assert.equal(inRanges(table.pictographic, codeOf(label)), true, label);
  for (const label of samples.notPictographic) assert.equal(inRanges(table.pictographic, codeOf(label)), false, label);
});

test("the sample fixture holds the code points the spec names", () => {
  const listed = Object.values(samples.classes).flat();
  for (const label of ["U+0000", "U+200B", "U+2028", "U+2029", "U+E000", "U+0378", "U+00A0", "U+0301", "U+0041", "U+1F600"]) assert.ok(listed.includes(label), label);
});

test("the runs start at zero, rise strictly, stay inside Unicode and merge equal neighbours", () => {
  assert.equal(table.runs[0][0], 0);
  for (let index = 1; index < table.runs.length; index += 1) {
    assert.ok(table.runs[index][0] > table.runs[index - 1][0], `run ${index} rises`);
    assert.notEqual(table.runs[index][1], table.runs[index - 1][1], `run ${index} differs from its neighbour`);
  }
  assert.ok(table.runs.at(-1)[0] <= 0x10ffff);
  for (const [, category] of table.runs) assert.ok(CATEGORIES.includes(category), category);
});

test("the surrogate block and the ends of the planes hold the expected classes", () => {
  assert.equal(categoryAt(0xd7a3), "Lo");
  assert.equal(categoryAt(0xd7ff), "Cn");
  assert.equal(categoryAt(0xd800), "Cs");
  assert.equal(categoryAt(0xdfff), "Cs");
  assert.equal(categoryAt(0xe000), "Co");
  assert.equal(categoryAt(0xfffe), "Cn");
  assert.equal(categoryAt(0x10ffff), "Cn");
});

test("the pictographic ranges are sorted, disjoint and not adjacent", () => {
  let previousEnd = -2;
  for (const [start, end] of table.pictographic) {
    assert.ok(start <= end);
    assert.ok(start > previousEnd + 1, `${start} follows ${previousEnd}`);
    previousEnd = end;
  }
  assert.ok(previousEnd <= 0x10ffff);
});

test("rendering the parsed table gives back the committed bytes", () => {
  assert.equal(renderTable(table), tableText);
});

test("the generator returns the table as its only file", async () => {
  const files = await generate(REPO_ROOT);
  assert.deepEqual([...files.keys()], [TABLE_PATH]);
  assert.equal(typeof files.get(TABLE_PATH), "string");
});

const stale = process.versions.unicode === PINNED_UNICODE ? false : `this leg has Unicode ${process.versions.unicode}; the staleness test runs only where it is ${PINNED_UNICODE}`;

test(`staleness: Unicode ${PINNED_UNICODE} regenerated on this leg equals the committed table`, { skip: stale }, () => {
  assert.equal(process.versions.unicode, PINNED_UNICODE);
  assert.deepEqual(deriveTable(), table);
  assert.equal(renderTable(deriveTable()), tableText);
});

test("on a leg with another Unicode version the generator still returns the committed bytes", async () => {
  const files = await generate(REPO_ROOT);
  assert.equal(files.get(TABLE_PATH), tableText);
});
