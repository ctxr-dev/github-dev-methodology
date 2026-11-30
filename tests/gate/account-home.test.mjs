import assert from "node:assert/strict";
import { test } from "node:test";
import { accountHome } from "../tools/gate/state.mjs";

test("GATE_ACCOUNT_HOME names an absolute folder", () => {
  assert.equal(accountHome({ GATE_ACCOUNT_HOME: "/var/account" }), "/var/account");
});

test("GATE_ACCOUNT_HOME that is relative or empty is refused", () => {
  for (const named of ["", ".", "relative/home", "../up"]) {
    assert.throws(() => accountHome({ GATE_ACCOUNT_HOME: named }), /GATE_ACCOUNT_HOME must be an absolute folder/, JSON.stringify(named));
  }
});

test("without GATE_ACCOUNT_HOME the account is the home folder of the user", () => {
  assert.ok(accountHome({}).startsWith("/"));
});
