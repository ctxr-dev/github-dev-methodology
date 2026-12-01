import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const FIXTURE = resolve(import.meta.dirname, "..", "fixtures", "copy", "approved.md");
const HEADING = /^## (\S+) - (\S.*)$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;
const FENCE_OPEN = /^(`{3,})\s*$/;
const TOKEN_SHAPES = [/gh[pousr]_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/];
const FRAME_IDS = ["FRAME-ASK", "FRAME-CODEX", "FRAME-DENY"];
const CONTRIBUTE_IDS = ["CT-CLOSED", "CT-DUPLICATE", "CT-FIX-OR-ISSUE", "CT-OWN-COPY", "CT-REPORT", "CT-SEND"];
const MASKING_IDS = ["SM-ASK", "SM-CANNOT-CHECK", "SM-CODEX", "SM-DENY", "SM-YES"];

const markdown = () => readFileSync(FIXTURE, "utf8");

function parseItems(source) {
  const items = [];
  let current;
  let fence;
  for (const line of source.split("\n")) {
    if (fence) {
      if (line === fence) fence = undefined;
      else current.lines.push(line);
      continue;
    }
    if (line.startsWith("## ")) {
      const match = HEADING.exec(line);
      assert.ok(match, `a heading has no id and title: ${line}`);
      current = { id: match[1], title: match[2], lines: [], fences: 0, stray: [] };
      items.push(current);
      continue;
    }
    const opener = FENCE_OPEN.exec(line);
    if (opener) {
      assert.ok(current, "a fenced text stands before the first heading");
      fence = opener[1];
      current.fences += 1;
      continue;
    }
    if (current && line.trim() !== "") current.stray.push(line);
  }
  assert.equal(fence, undefined, "a fenced text is never closed");
  return items.map((item) => ({ ...item, text: item.lines.join("\n") }));
}

const idsWithPrefix = (items, prefix) => items.filter((item) => item.id.startsWith(prefix)).map((item) => item.id).sort();

test("the approved copy fixture exists", () => {
  assert.ok(existsSync(FIXTURE), FIXTURE);
});

test("every heading has an id, a title and one non-empty fenced text", () => {
  const items = parseItems(markdown());
  assert.ok(items.length > 0, "the fixture holds no item");
  for (const item of items) {
    assert.match(item.id, ID, `bad id: ${item.id}`);
    assert.equal(item.fences, 1, `${item.id} must hold exactly one fenced text`);
    assert.deepEqual(item.stray, [], `${item.id} has text outside its fence`);
    assert.notEqual(item.text.trim(), "", `${item.id} has an empty text`);
  }
});

test("item ids are unique", () => {
  const ids = parseItems(markdown()).map((item) => item.id);
  const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual(repeated, []);
});

test("the fixture holds exactly six contribute items and three frames", () => {
  const items = parseItems(markdown());
  assert.deepEqual(idsWithPrefix(items, "CT-"), CONTRIBUTE_IDS);
  assert.deepEqual(idsWithPrefix(items, "FRAME-"), FRAME_IDS);
});

test("the item set names the secret-masking texts", () => {
  const ids = new Set(parseItems(markdown()).map((item) => item.id));
  for (const id of MASKING_IDS) assert.ok(ids.has(id), `missing masking text ${id}`);
});

test("no text holds a token-shaped string", () => {
  const source = markdown();
  for (const shape of TOKEN_SHAPES) assert.doesNotMatch(source, shape);
});
