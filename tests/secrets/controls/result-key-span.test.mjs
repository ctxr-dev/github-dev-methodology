import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { test } from "node:test";
import { createMasker, genericToken } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { CHUNK_CHARS, maskToolResult } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/toolresult.mjs";
import { writeCandidate } from "../../tools/secrets/scrub.mjs";
import { tempDir } from "./helpers.mjs";

const VALUE = "SEEDa1B2c3D4e5F6g7H8i9J0";
const KEY_TOKEN = "keytok_SEEDAbCd1234EfGh5678";
const rule = (id, literal, regex, example) => ({ id, source: "test", tier: 1, literals: [literal], regex, flags: "i", examples: [example] });
const REACHES_INTO_VALUE = rule("test/key-and-value", "access_key", "access_key[:=]\\s*[A-Za-z0-9]{20,64}", ["access_key: ", VALUE]);
const STAYS_IN_KEY = rule("test/key-token", "keytok_", "keytok_[A-Za-z0-9]{12,}", ["keytok_", "SEEDAbCd1234EfGh5678"]);

function maskerOver(t, ...rules) {
  const dir = tempDir("leaf");
  writeCandidate(dir, { "1-01.jsonl": `${rules.map((item) => JSON.stringify(item)).join("\n")}\n` }, {});
  const masker = createMasker({ dataDir: dir, env: {}, requireManifest: false, minRules: 0 });
  t.after(async () => {
    await masker.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return masker;
}

const maskedResult = (masker, response) => maskToolResult({ tool: "mcp__srv__tool", response, masker });

test("a rule that matches from inside the key never leaves the value unmasked", async (t) => {
  const { value } = await maskedResult(maskerOver(t, REACHES_INTO_VALUE), { MY_ACCESS_KEY: VALUE });
  assert.deepEqual(Object.keys(value), ["MY_ACCESS_KEY"]);
  assert.equal(value.MY_ACCESS_KEY, genericToken(VALUE.length));
});

test("a value longer than one chunk is masked as a whole when a rule reaches it from inside the key", async (t) => {
  const long = `${VALUE}\n${"x".repeat(CHUNK_CHARS)}`;
  const { value } = await maskedResult(maskerOver(t, REACHES_INTO_VALUE), { MY_ACCESS_KEY: long });
  assert.equal(value.MY_ACCESS_KEY, genericToken(long.length));
});

test("a hit that stays inside the key leaves the clean value next to it as it is", async (t) => {
  const { value } = await maskedResult(maskerOver(t, STAYS_IN_KEY), { [KEY_TOKEN]: "plain words here" });
  assert.deepEqual(Object.values(value), ["plain words here"]);
});
