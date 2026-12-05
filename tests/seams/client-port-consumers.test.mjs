import assert from "node:assert/strict";
import { test } from "node:test";
import { clientsLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/clients.mjs";
import { limitLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs";
import { createFakeClient } from "../helpers/fake-client.mjs";

const noAssets = () => {
  throw new Error("no assets in this test");
};
const portsOf = (...adapters) => ({ clients: new Map(adapters.map((adapter) => [adapter.id, adapter])), env: {}, assetsDir: "", read: noAssets });
const FOLDER_CLAUSE = /^Claude: its shell keeps its folder between calls while its hook is not told/;
const folderClauses = (adapter) => limitLines(portsOf(adapter))[0].details.filter((detail) => FOLDER_CLAUSE.test(detail));

test("doctor limits read the two folder facts through the client port and print the folder clause for a payload that does not follow", () => {
  const fake = createFakeClient({ id: "claude", like: "claude", payloadCwdFollows: false });
  assert.equal(folderClauses(fake).length, 1);
  assert.deepEqual([...new Set(fake.reads)].sort(), ["payloadCwdFollows", "shellKeepsCwd"]);
});

test("doctor limits print no folder clause for a client that follows the folder or that keeps none", () => {
  assert.deepEqual(folderClauses(createFakeClient({ id: "claude", like: "claude" })), []);
  assert.deepEqual(folderClauses(createFakeClient({ id: "claude", like: "claude", shellKeepsCwd: false, payloadCwdFollows: false })), []);
});

test("doctor clients read the deny form through the client port and fail a client that has no way to block a call", () => {
  const fake = createFakeClient({ id: "vim", like: "claude", denyForm: "none" });
  const [line] = clientsLines(portsOf(fake));
  assert.deepEqual([line.level, line.id], ["fail", "clients.vim"]);
  assert.match(line.message, /locks not enforced on vim: it has no way to block a call/);
  assert.ok(fake.reads.includes("denyForm"));
});

test("doctor clients pass a client whose deny form is json and name it in the details", () => {
  const fake = createFakeClient({ id: "claude", like: "claude" });
  const [line] = clientsLines(portsOf(fake));
  assert.equal(line.level, "ok");
  assert.match(line.message, /^Clients: Claude is inside the range that Calmer tested$/);
  assert.ok(fake.reads.includes("denyForm"));
});
