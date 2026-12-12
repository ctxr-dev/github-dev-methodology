import assert from "node:assert/strict";
import { test } from "node:test";
import { loadKey } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { PART_CAP_BYTES, checkPush, createReader, scanById } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readPushRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, scanArgs, setup, texts } from "./push-world.mjs";

const LINE = `${"x".repeat(98)}\n`;
const printedBytes = (lines) => lines * (LINE.length + 1);
const fileOfPrintedBytes = (target) => LINE.repeat(Math.floor(target / (LINE.length + 1)));

test("C82: a part of 10 MB less 1 KB as git prints it is checked and passes when it is clean", async () => {
  const { deps, work } = setup();
  const body = fileOfPrintedBytes(PART_CAP_BYTES - 1024);
  assert.ok(printedBytes(body.length / LINE.length) <= PART_CAP_BYTES - 1024 + LINE.length);
  commitFile(work, "near.txt", body);
  assert.deepEqual([(await checkPush(deps)).decision], ["allow"]);
});

test("C82: a part of 10 MB plus 1 KB is denied as too large with an uncleared record and the scan by id finds a token in it", async () => {
  const { deps, work, home, atomic, ...world } = setup();
  commitFile(work, "over.txt", `${fileOfPrintedBytes(PART_CAP_BYTES + 1024)}token ${SEED}\n`);
  const denied = await checkPush(deps);
  assert.equal(denied.reason, texts.pushTooLarge.replace("{id}", denied.id));
  assert.equal(readPushRecord({ home, atomic, key: loadKey(home), id: denied.id }).record.cleared, false);
  const found = await scanById(scanArgs({ ...world, work, home, atomic }, denied.id));
  assert.equal(found.exit, 1);
  assert.match(found.lines[0], /over\.txt:\d+ /);
  assert.ok(!found.lines.join("\n").includes(SEED));
});

test("C82: the hook stops git after the cap plus one chunk, the git process is gone and the reader never holds more", async () => {
  const { deps, work, exec } = setup();
  commitFile(work, "huge.txt", fileOfPrintedBytes(4 * PART_CAP_BYTES));
  let read = 0;
  let finished = 0;
  const watched = {
    ...exec,
    execStream: async (command, args, options) => {
      const isDiff = args.includes("diff-tree") && args.includes("-p");
      const result = await exec.execStream(command, args, { ...options, onChunk: (chunk, stream) => { if (isDiff && stream === "stdout") read += chunk.length; options.onChunk(chunk, stream); } });
      if (isDiff) finished += 1;
      return result;
    },
  };
  const denied = await checkPush({ ...deps, exec: watched });
  assert.equal(denied.reason, texts.pushTooLarge.replace("{id}", denied.id));
  assert.equal(finished, 1);
  assert.ok(read >= PART_CAP_BYTES, `read ${read}`);
  assert.ok(read <= PART_CAP_BYTES + 1024 * 1024, `read ${read}`);
});

test("C82: the cap counts the bytes of a merge part as git prints them, columns included", () => {
  const parts = [];
  const reader = createReader((part) => parts.push(part), 40);
  const header = "diff --cc a.txt\n--- a/a.txt\n+++ b/a.txt\n@@@ -1,1 -1,1 +1,3 @@@\n";
  assert.equal(reader.feed(`${header}${"++123456\n".repeat(4)}`), false);
  assert.equal(reader.feed("++123456\n"), true);
  assert.equal(parts.length, 0);
});
