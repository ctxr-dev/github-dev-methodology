import assert from "node:assert/strict";
import { readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { createStamps } from "../../plugins/calmer/omp/stamps.js";
import { makeAccount } from "./lib/omp-tree.mjs";

const crypto = createRequire(import.meta.url)("node:crypto");
const FIXED_TOKEN = "deadbeef";

function fixRandomBytes(t) {
  const real = crypto.randomBytes;
  crypto.randomBytes = () => Buffer.from(FIXED_TOKEN, "hex");
  syncBuiltinESMExports();
  t.after(() => {
    crypto.randomBytes = real;
    syncBuiltinESMExports();
  });
}

test("a stamp is never written through a link at its temporary name", (t) => {
  fixRandomBytes(t);
  const sandbox = makeAccount(t);
  const victim = join(sandbox.account, "victim.txt");
  writeFileSync(victim, "keep\n");
  symlinkSync(victim, join(sandbox.state, `hook-pre.omp.${process.pid}.${FIXED_TOKEN}.tmp`));
  assert.equal(createStamps({ client: "omp" }).pre(sandbox.home), false, "the stamp is not written");
  assert.equal(readFileSync(victim, "utf8"), "keep\n", "a file that a link points at is not overwritten");
});
