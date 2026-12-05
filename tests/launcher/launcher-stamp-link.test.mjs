import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { HANG_GUARD_MS, SHELLS, copyProduct, makeAccount, pointAtAccount } from "./lib/sandbox.mjs";

const PLANT_THEN_RUN = 'ln -s "$LINK_TARGET" "$STATE/.hook-failed.claude.$$" && exec "$SHELL_UNDER_TEST" "$LAUNCHER" --client claude --event pre';

let product;
let account;
let launcher;
before(() => {
  product = copyProduct();
  account = makeAccount(product.root, { record: null });
  writeFileSync(join(account.state, "node-path"), "/calmer-no-such-folder/node\n");
  launcher = pointAtAccount(product.plugin, account.account);
});
after(() => product.drop());

function runWithLinkAtTemporaryName(shell, target) {
  const env = { PATH: process.env.PATH, LINK_TARGET: target, STATE: account.state, SHELL_UNDER_TEST: shell, LAUNCHER: launcher };
  return spawnSync(shell, ["-c", PLANT_THEN_RUN], { input: "{}", encoding: "utf8", timeout: HANG_GUARD_MS, env });
}

test("a stamp that finds no link in its way is written and leaves no temporary file", () => {
  const result = spawnSync("sh", [launcher, "--client", "claude", "--event", "pre"], { input: "{}", encoding: "utf8", timeout: HANG_GUARD_MS, env: { PATH: process.env.PATH } });
  assert.equal(result.status, 70);
  assert.match(readFileSync(join(account.state, "hook-failed.claude"), "utf8"), /^\d+\n$/);
  assert.deepEqual(readdirSync(account.state).filter((name) => name.startsWith(".")), []);
});

for (const shell of SHELLS) {
  test(`the launcher under ${shell} never writes a stamp through a link at its temporary name`, () => {
    const victim = join(account.account, `victim-${shell}.txt`);
    writeFileSync(victim, "keep\n");
    const result = runWithLinkAtTemporaryName(shell, victim);
    assert.equal(result.status, 70, "the launcher still fails closed");
    assert.equal(readFileSync(victim, "utf8"), "keep\n", "a file that a link points at is not overwritten");
  });

  test(`the launcher under ${shell} creates no file at the end of a dangling link at its temporary name`, () => {
    const missing = join(account.account, `missing-${shell}.txt`);
    const result = runWithLinkAtTemporaryName(shell, missing);
    assert.equal(result.status, 70, "the launcher still fails closed");
    assert.equal(existsSync(missing), false, "a dangling link does not make the launcher create its target");
  });
}
