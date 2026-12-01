import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CARDS, LOCK_KEYS, cardWrites, lockSentence, postureOf } from "../../plugins/calmer/skills/calmer/scripts/core/init/cards.mjs";
import { SCRIPTS_DIR, tmpDir } from "../seams/lib/tmp.mjs";

const answers = (card) => Object.fromEntries(LOCK_KEYS.map((key, index) => [key, card.answers[index]]));
const IMPORT = /\bfrom\s+["'][^"']*init\/cards\.mjs["']|\bpostureOf\b/;

function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const offendersIn = (dir) => filesUnder(dir).filter((path) => IMPORT.test(readFileSync(path, "utf8")));

test("each card writes exactly the five lock keys and the first option and your own mix write none", () => {
  for (const id of Object.keys(CARDS)) assert.deepEqual(Object.keys(cardWrites(id)), LOCK_KEYS, id);
  assert.deepEqual(cardWrites("inherit"), {});
  assert.deepEqual(cardWrites("own"), {});
});

test("the three cards carry the approved answers", () => {
  assert.deepEqual(cardWrites("balanced"), { "permissions.commit": "scoped", "permissions.push": "scoped", "permissions.pr": "ask", "permissions.merge": "ask", "permissions.auto_merge": "ask" });
  assert.ok(Object.values(cardWrites("solo")).every((value) => value === "scoped"));
  assert.ok(Object.values(cardWrites("careful")).every((value) => value === "ask"));
});

test("postureOf names a card only for the three exact answer sets", () => {
  for (const card of Object.values(CARDS)) assert.equal(postureOf(answers(card)), card.name);
  assert.equal(postureOf({ ...answers(CARDS.careful), "permissions.merge": "never" }), null);
  assert.equal(postureOf({ ...answers(CARDS.balanced), "permissions.pr": "scoped" }), null);
  assert.equal(postureOf({}), null);
  assert.equal(postureOf(undefined), null);
});

test("the answer line names the card, writes anything but ask or never in capitals and always lists five answers", () => {
  assert.equal(lockSentence(answers(CARDS.careful)), "What agents may do on their own: Careful team. Commit ask, push ask, pull request steps ask, merge ask, auto-merge ask.");
  assert.equal(lockSentence(answers(CARDS.balanced)), "What agents may do on their own: Balanced. Commit NARROW CASES ONLY, push NARROW CASES ONLY, pull request steps ask, merge ask, auto-merge ask.");
  assert.match(lockSentence({ ...answers(CARDS.careful), "permissions.merge": "scoped" }), /Your own mix\..*merge NARROW CASES ONLY/);
  assert.match(lockSentence({ ...answers(CARDS.careful), "permissions.push": "never" }), /push never/);
  assert.match(lockSentence({ ...answers(CARDS.careful), "permissions.pr": "allow" }), /pull request steps ALLOW/);
});

test("nothing under the authority module imports the card module or postureOf", () => {
  assert.deepEqual(offendersIn(join(SCRIPTS_DIR, "core/authority")), []);
});

test("the import rule fails on an authority folder that holds a file importing the card module or postureOf", (t) => {
  const dir = tmpDir(t, "init-authority-");
  mkdirSync(join(dir, "nested"), { recursive: true });
  writeFileSync(join(dir, "nested", "decide.mjs"), 'import { postureOf } from "../../init/cards.mjs";\n');
  writeFileSync(join(dir, "also.mjs"), "const card = postureOf(effective);\n");
  writeFileSync(join(dir, "clean.mjs"), 'import { pages } from "../init/pages.mjs";\n');
  assert.deepEqual(offendersIn(dir).map((path) => path.slice(dir.length + 1)).sort(), ["also.mjs", "nested/decide.mjs"]);
});
