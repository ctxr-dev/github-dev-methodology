import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../../plugins/calmer/skills/calmer/scripts/commands/secrets.mjs";
import { EXIT } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { liveEntries, readBlockRecord, writeBlockRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { DAY, DATA_DIR, NOW, newEnv } from "./helpers.mjs";

const HIT = { rule: "github-pat", repo: "github.com/acme/shop", file: "docker-compose.dev.yml", value: "SEED-command-value-0001", preview: "SEED-c****...(23)" };
const TEXTS = readCopy(DATA_DIR);

async function setup(extra = {}) {
  const env = newEnv();
  const id = await writeBlockRecord({ ...env, hit: HIT, now: NOW });
  const asked = [];
  const ctx = { ...env, now: NOW, texts: TEXTS, isTerminal: true, ancestor: null, prompt: async (text) => (asked.push(text), "YES"), ...extra };
  return { ...env, id, ctx, asked };
}

test("allow with the typed YES adds one entry for 30 days and shows a question without the value", async () => {
  const { id, ctx, asked, home, atomic } = await setup();
  const result = await run(["allow", id], ctx);
  assert.equal(result.exit, EXIT.ok);
  const [entry] = liveEntries({ home, atomic, now: NOW });
  assert.equal(entry.id, id);
  assert.equal(Date.parse(entry.expiresAt) - NOW, 30 * DAY);
  assert.match(asked[0], /`github-pat`.*\(23 characters\).*`docker-compose\.dev\.yml` of `github\.com\/acme\/shop`.*30 days/s);
  assert.ok(!asked[0].includes(HIT.value));
});

test("anything but YES adds nothing", async () => {
  const { id, ctx, home, atomic } = await setup({ prompt: async () => "yes please" });
  assert.equal((await run(["allow", id], ctx)).exit, EXIT.ok);
  assert.deepEqual(liveEntries({ home, atomic, now: NOW }), []);
});

test("allow refuses without a terminal, under a client, and for an unknown or push-record id", async () => {
  const none = await setup({ isTerminal: false });
  assert.equal((await run(["allow", none.id], none.ctx)).exit, EXIT.needsUser);
  assert.deepEqual(liveEntries({ ...none, now: NOW }), []);
  for (const client of ["claude", "codex", "omp"]) {
    const under = await setup({ ancestor: client });
    const result = await run(["allow", under.id], under.ctx);
    assert.equal(result.errors[0].message, TEXTS.refuseUnderClient);
    assert.deepEqual(liveEntries({ ...under, now: NOW }), []);
  }
  const plain = await setup();
  for (const id of ["ffff", "0123456789abcdef", "../x", undefined]) {
    const result = await run(["allow", id], plain.ctx);
    assert.equal(result.exit, EXIT.error);
    assert.match(result.errors[0].message, /unknown id/);
  }
});

test("allow lasts 365 days at most and refuses a bad day count", async () => {
  const { id, ctx, home, atomic } = await setup();
  await run(["allow", id, "--days", "400"], ctx);
  assert.equal(Date.parse(liveEntries({ home, atomic, now: NOW })[0].expiresAt) - NOW, 365 * DAY);
  assert.equal((await run(["allow", id, "--days", "abc"], ctx)).exit, EXIT.usage);
  assert.notEqual(readBlockRecord({ home, atomic, id }), null);
});

test("off writes the secrets end time only in a terminal outside a client, 24 hours at most", async () => {
  const { ctx, home } = await setup();
  const result = await run(["off", "--for", "30m"], ctx);
  assert.equal(result.exit, EXIT.ok);
  assert.equal(JSON.parse(readFileSync(join(home, "state", "switch.json"), "utf8")).secrets.until, new Date(NOW + 30 * 60_000).toISOString());
  const longer = await run(["off", "--for", "30h"], ctx);
  assert.equal(longer.exit, EXIT.usage);
  assert.equal((await run(["off"], { ...ctx, isTerminal: false })).exit, EXIT.usage);
  assert.equal((await run(["off"], { ...ctx, ancestor: "claude" })).exit, EXIT.usage);
  assert.equal((await run(["frob"], ctx)).exit, EXIT.usage);
});
