import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { test } from "node:test";
import { productionRegistry } from "../../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";

const IDENTITY = { host: "github.com", owner: "acme", repo: "widgets" };
const TRANSPORT = { graphql: async () => ({}), rest: async () => ({}) };

function recordDirectoryReads(t) {
  const original = fs.readdirSync;
  const seen = [];
  const spy = t.mock.method(fs, "readdirSync", (...args) => (seen.push(String(args[0])), original(...args)));
  syncBuiltinESMExports();
  const stop = () => {
    spy.mock.restore();
    syncBuiltinESMExports();
  };
  return { seen, stop };
}

const contractReads = (seen) => seen.filter((path) => path.includes("github") && path.endsWith("contracts"));

test("the production GitHub host reads its contract folder when a row or a probe is asked for, once, and not when the provider is only created", async (t) => {
  const [host] = await productionRegistry();
  const reads = recordDirectoryReads(t);
  try {
    const provider = host.create({ identity: IDENTITY, config: {}, transport: TRANSPORT });
    assert.deepEqual(contractReads(reads.seen), []);
    provider.contracts();
    provider.probes();
    provider.contracts();
    assert.equal(contractReads(reads.seen).length, 1);
  } finally {
    reads.stop();
  }
});
