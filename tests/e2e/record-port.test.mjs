import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { recordPort } from "../../e2e/clients/record-port.mjs";
import { makeRepo, put } from "../gate/helpers.mjs";
import { describeCommit } from "../tools/gate/fingerprint.mjs";
import { readRecord } from "../tools/gate/record.mjs";
import { CLIENTS } from "../tools/gate/verify.mjs";

const entries = () => CLIENTS.map((name) => ({ name, total: 4, failed: 0, skipped: 0 }));
const portOf = (repo) => recordPort({ cwd: repo.root, env: { GATE_ACCOUNT_HOME: repo.account } });
const attempt = (port) => {
  try {
    return { fingerprint: port.write("e2e-clients", entries()).fingerprint };
  } catch (error) {
    return { refused: error.message };
  }
};

test("the record port writes the section of the commit that its guard cleared", () => {
  const repo = makeRepo();
  const port = portOf(repo);
  port.guard();
  const outcome = attempt(port);
  assert.deepEqual(outcome, { fingerprint: describeCommit(repo.root, repo.head()).fingerprint });
  assert.deepEqual(readRecord(repo.state, outcome.fingerprint)["e2e-clients"], entries());
});

test("the record port refuses to write once HEAD has moved past the commit that its guard cleared, and writes no record", () => {
  const repo = makeRepo();
  const port = portOf(repo);
  port.guard();
  const proven = repo.head();
  put(repo.root, "src/moved.mjs", "export const moved = true;\n");
  const moved = repo.commit("move head");
  assert.throws(() => port.write("e2e-clients", entries()), (error) => error.message.includes(`HEAD moved from ${proven} to ${moved}`));
  assert.equal(existsSync(repo.state), false);
});

test("the record port refuses to write before its guard has cleared a commit, and writes no record", () => {
  const repo = makeRepo();
  assert.throws(() => portOf(repo).write("e2e-clients", entries()), /guard/);
  assert.equal(existsSync(repo.state), false);
});

test("a guard run again after HEAD moved clears the new commit, and the section binds to that one", () => {
  const repo = makeRepo();
  const port = portOf(repo);
  port.guard();
  put(repo.root, "src/moved.mjs", "export const moved = true;\n");
  const moved = repo.commit("move head");
  port.guard();
  assert.deepEqual(attempt(port), { fingerprint: describeCommit(repo.root, moved).fingerprint });
});
