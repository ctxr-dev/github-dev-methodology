import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { schemaOf } from "../../plugins/calmer/skills/calmer/scripts/core/registry/rows.mjs";
import { CARD_OPTIONS, MODES, OPTION_IDS, answerFor, optionOf } from "../../plugins/calmer/skills/calmer/scripts/core/naming/modes.mjs";
import { KINDS } from "../../plugins/calmer/skills/calmer/scripts/core/naming/tokens.mjs";
import { DEFAULT_KEY_PATTERN } from "../../plugins/calmer/skills/calmer/scripts/core/work-key.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";

const registry = loadRegistry(join(SKILL_DIR, "assets/registry"));
const rowOf = (kind) => registry.rows.get(`naming.${kind}`);

test("the real registry loader accepts the naming rows next to every other row", () => {
  for (const id of ["naming.branch", "naming.title", "naming.body", "naming.key_pattern"]) assert.ok(registry.rows.has(id), id);
  assert.equal(new Set([...registry.files.entries()].filter(([id]) => id.startsWith("naming.")).map(([, file]) => file)).size, 1);
});

test("every answer a card can store satisfies the type of its row", () => {
  for (const kind of KINDS) {
    const accepts = schemaOf(rowOf(kind).type);
    for (const option of CARD_OPTIONS[kind]) {
      const stored = answerFor(kind, option, "<title>");
      assert.deepEqual(accepts(stored), [], `${kind} ${option}`);
      assert.deepEqual(accepts(rowOf(kind).default), [], `${kind} default`);
    }
  }
});

test("a stored answer that is not a known shape is refused by the row type", () => {
  const accepts = schemaOf(rowOf("branch").type);
  for (const stored of [{}, { mode: "regex" }, { mode: "template", template: 5 }, { mode: "template", extra: 1 }, "<title>", null, { mode: "template", template: "x".repeat(4001) }]) {
    assert.notDeepEqual(accepts(stored), [], JSON.stringify(stored).slice(0, 60));
  }
});

test("the default of each text row is the built-in card and the yield is own rules", () => {
  for (const kind of KINDS) {
    assert.equal(optionOf(kind, rowOf(kind).default), "calmer");
    assert.deepEqual(rowOf(kind).yield, { mode: "own" });
    assert.ok(MODES.includes(rowOf(kind).default.mode));
  }
  assert.deepEqual(OPTION_IDS, ["calmer", "custom", "calmer-prefixed", "own"]);
});

test("the key pattern row holds the default pattern the engine finds keys with", () => {
  const row = registry.rows.get("naming.key_pattern");
  assert.equal(row.default, DEFAULT_KEY_PATTERN);
  assert.deepEqual(schemaOf(row.type)(row.default), []);
  assert.notDeepEqual(schemaOf(row.type)(""), []);
  assert.notDeepEqual(schemaOf(row.type)("x".repeat(201)), []);
});
