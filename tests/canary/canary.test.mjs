import assert from "node:assert/strict";
import { test } from "node:test";
import { printThrown } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { createMasker } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { SMALL } from "../secrets/core/helpers.mjs";
import { DATA_DIR, body } from "../secrets/core/maskers.mjs";
import { CANARY_EXEMPT, capture, discoverCommands, runCanary, staleExemptions, withoutFixture } from "./harness.mjs";

const SECRET = `Qm9${body(30, 5)}`;
const SPECIAL = `pa$$ w0rd/"q"+${body(10, 2)}`;
const ENV = Object.freeze({ SERVICE_PASSWORD: SECRET, API_SECRET: SPECIAL });
const encode = (text) => Buffer.from(text).toString("base64");

const formsOf = () => [
  SECRET,
  SPECIAL,
  encode(`k=${SECRET}\n`).slice(2, 40),
  Buffer.from(SECRET).toString("hex"),
  encodeURIComponent(SPECIAL),
  JSON.stringify(SPECIAL).slice(1, -1),
];

const leaked = (text) => formsOf().filter((form) => text.includes(form));

function maskerOf(t) {
  const masker = createMasker({ dataDir: DATA_DIR, env: ENV, ...SMALL });
  t.after(() => masker.close());
  return masker;
}

const printer = (name, canary = { args: [] }) => ({
  name,
  meta: { summary: "fixture", canary },
  run: async (args, { output }) => {
    await output.line(`plain ${SECRET}`);
    await output.line(`wrapped ${encode(`k=${SECRET}\n`.repeat(3))}`);
    await output.line(`hex ${Buffer.from(SECRET).toString("hex")}`);
    await output.line(`url ${encodeURIComponent(SPECIAL)}`);
    await output.json({ value: SPECIAL, nested: { list: [SECRET] } });
    await output.lines([`one ${SECRET}`, `two ${SPECIAL}`]);
    await output.errorLine(`warning ${SECRET}`);
  },
});

test("every command that exists declares a canary fixture or is on the exempt list", async () => {
  const commands = await discoverCommands();
  assert.ok(commands.length >= 1);
  assert.deepEqual(withoutFixture(commands), []);
});

test("the exempt list holds no command that vanished and none that has a fixture now", async () => {
  assert.deepEqual(staleExemptions(await discoverCommands()), []);
  assert.deepEqual(staleExemptions([{ name: "validate-release", meta: { canary: { args: [] } } }]), ["validate-release"]);
  assert.deepEqual(staleExemptions([]), [...CANARY_EXEMPT]);
});

test("a command without a fixture fails the harness", () => {
  assert.deepEqual(withoutFixture([{ name: "orphan", meta: { summary: "no fixture" } }, printer("covered")]), ["orphan"]);
  assert.deepEqual(withoutFixture([{ name: "bare" }]), ["bare"]);
});

test("the output of a command with a fixture holds no secret in plain, base64, hex, URL or JSON form", async (t) => {
  const written = await runCanary(printer("covered"), maskerOf(t));
  assert.ok(written.length > 0);
  assert.deepEqual(leaked(written), []);
  assert.match(written, /\*{4}\.\.\.\(\d+\)/);
});

test("the check can fail: an output that is not masked leaks every form", async () => {
  const identity = { mask: async (text) => text };
  const written = await runCanary(printer("unmasked"), identity);
  assert.ok(leaked(written).length >= 4);
});

test("a thrown error that carries a secret is masked on its way out, for an Error, a string and an object", async (t) => {
  const masker = maskerOf(t);
  for (const thrown of [new Error(`failed with ${SECRET} and ${SPECIAL}`), `plain string ${SECRET}`, { toString: () => `object ${SPECIAL}` }]) {
    const { output, all } = capture(masker);
    await printThrown(thrown, output);
    assert.ok(all().startsWith("calmer: unexpected error: "));
    assert.deepEqual(leaked(all()), []);
  }
});

test("a thrown error that is printed when the masker fails shows a fixed line and no detail", async () => {
  const broken = { mask: async () => { throw new Error("masker down"); } };
  const { output, written } = capture(broken);
  await printThrown(new Error(`secret ${SECRET}`), output);
  assert.equal(written.err.join("").includes(SECRET), false);
  assert.match(written.err.join(""), /details withheld/);
});

test("a secret that is split across two writes is masked in the joined output", async (t) => {
  const masker = maskerOf(t);
  const text = `before ${SECRET} after ${SPECIAL} end`;
  for (let at = 1; at < text.length; at += 2) {
    const stream = masker.createStream();
    const first = await masker.mask(text.slice(0, at), { stream });
    const second = await masker.mask(text.slice(at), { stream, final: true });
    assert.deepEqual(leaked(first + second), [], `split at ${at}`);
    assert.deepEqual(leaked(first), [], `first part at ${at}`);
  }
});

test("a secret split across two separate line writes of the seam is not joined, which the seam documents as its limit", async (t) => {
  const masker = maskerOf(t);
  const { output, all } = capture(masker);
  await output.line(`start ${SECRET.slice(0, 15)}`);
  await output.line(`${SECRET.slice(15)} end`);
  assert.ok(all().includes(SECRET.slice(0, 15)), "separate writes carry no rolling tail in core/output");
});
