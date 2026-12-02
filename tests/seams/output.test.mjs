import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  EXIT, EXIT_MEANINGS, MaskerMissingError, PROTO, WITHHELD, checkEnvelope, createOutput, currentMasker, envelope, failureEnvelope,
  installMasker, printThrown, resetMasker,
} from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";

const SEEDED = "ghp_SEEDEDTOKENSEEDEDTOKENSEEDEDTOKEN1234";
const seededMasker = { mask: (text) => text.replaceAll(SEEDED, "ghp_****...(40)") };

function capture() {
  const out = [];
  const err = [];
  return { out, err, output: (masker) => createOutput({ out: (text) => out.push(text), err: (text) => err.push(text), masker }) };
}

afterEach(() => resetMasker());

test("the eight exit codes are 0 to 7 with their meanings", () => {
  assert.deepEqual({ ...EXIT }, { ok: 0, error: 1, usage: 2, notReady: 3, needsUser: 4, conflict: 5, incompatible: 6, storeUnavailable: 7 });
  assert.equal(Object.keys(EXIT_MEANINGS).length, 8);
  assert.equal(EXIT_MEANINGS[2], "usage or no repo");
  assert.equal(EXIT_MEANINGS[6], "incompatible on-disk format");
});

test("an envelope holds proto, ok, data, warnings and errors and proto is not the on-disk v", () => {
  const value = envelope({ ok: true, data: { rows: [] } });
  assert.deepEqual(Object.keys(value), ["proto", "ok", "data", "warnings", "errors"]);
  assert.equal(value.proto, PROTO);
  assert.equal("v" in value, false);
  assert.deepEqual(checkEnvelope(value), []);
});

test("a failing command still returns one envelope with ok false and one error", () => {
  const value = failureEnvelope("usage: calmer work <key>", { exit: EXIT.usage });
  assert.equal(value.ok, false);
  assert.equal(value.errors.length, 1);
  assert.deepEqual(checkEnvelope(value), []);
});

test("checkEnvelope names every broken rule", () => {
  assert.match(checkEnvelope({ ...envelope({ ok: false }) }).join("\n"), /at least one error/);
  assert.match(checkEnvelope({ ...envelope({ ok: true }), proto: 9 }).join("\n"), /proto must be/);
  assert.match(checkEnvelope({ proto: 1, ok: true }).join("\n"), /envelope keys/);
  assert.match(checkEnvelope("x").join("\n"), /must be an object/);
  assert.match(checkEnvelope({ ...envelope({ ok: true }), errors: [{ message: "x" }] }).join("\n"), /holds no errors/);
});

test("the output seam masks a seeded token before it writes", async () => {
  const io = capture();
  const output = io.output(seededMasker);
  await output.line(`token ${SEEDED}`);
  await output.errorLine(`bad ${SEEDED}`);
  await output.json(envelope({ ok: true, data: { note: SEEDED } }));
  const everything = [...io.out, ...io.err].join("");
  assert.equal(everything.includes(SEEDED), false);
  assert.match(io.out[0], /^token ghp_\*{4}\.\.\.\(40\)\n$/);
  assert.equal(JSON.parse(io.out[1]).data.note, "ghp_****...(40)");
});

test("the seam reads the installed masker when none is given and refuses with none installed", async () => {
  const io = capture();
  await assert.rejects(() => io.output().line("hello"), MaskerMissingError);
  installMasker(seededMasker);
  assert.equal(currentMasker(), seededMasker);
  await io.output().line(SEEDED);
  assert.equal(io.out.join("").includes(SEEDED), false);
  assert.throws(() => installMasker({}), TypeError);
});

test("a thrown value prints through the masker and falls back to a fixed text without one", async () => {
  const io = capture();
  await printThrown(new Error(`boom ${SEEDED}`), io.output(seededMasker));
  assert.equal(io.err.join("").includes(SEEDED), false);
  assert.match(io.err.join(""), /calmer: unexpected error: Error: boom ghp_\*{4}/);
  const bare = capture();
  await printThrown(new Error(SEEDED), bare.output());
  assert.deepEqual(bare.err, [`${WITHHELD}\n`]);
});

test("a thrown value that cannot be printed anywhere still gives its exit code", async () => {
  const gone = () => {
    throw Object.assign(new Error("write EPIPE"), { code: "EPIPE" });
  };
  const dead = createOutput({ out: gone, err: gone, masker: seededMasker });
  assert.equal(await printThrown(new Error("boom"), dead), EXIT.error);
  assert.equal(await printThrown(Object.assign(new Error("bad allow"), { name: "AllowError" }), dead), EXIT.usage);
  assert.equal(await printThrown(new Error(SEEDED), createOutput({ out: gone, err: gone })), EXIT.error);
});
