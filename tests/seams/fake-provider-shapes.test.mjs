import assert from "node:assert/strict";
import { test } from "node:test";
import { CHANGE_HOST_METHODS, CHANGE_HOST_TOOLS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createChangeHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { CHANGE_HOST_SIGNATURES, createFakeProvider } from "../helpers/fake-provider.mjs";

const REF = { id: "github.com/o/r#7", host: "github.com", owner: "o", repo: "r", number: 7 };
const WANTED = { userLogins: ["dana"], botLogins: [], teamSlugs: [] };

test("every change host member has a signature and no signature is left over", () => {
  assert.deepEqual(Object.keys(CHANGE_HOST_SIGNATURES).sort(), [...CHANGE_HOST_METHODS, ...CHANGE_HOST_TOOLS].sort());
});

test("the argument counts of the signatures bracket the real GitHub change host", () => {
  const real = createChangeHost({ transport: {}, identity: { host: "github.com", owner: "o", repo: "r" } });
  for (const [name, { min, max }] of Object.entries(CHANGE_HOST_SIGNATURES)) {
    assert.ok(min <= real[name].length && real[name].length <= max, `${name}: real host declares ${real[name].length}, signature allows ${min} to ${max}`);
  }
});

test("a call in the shape of the port is answered", async () => {
  const { changeHost } = createFakeProvider({ snapshots: { [REF.id]: { id: REF.id } } });
  assert.deepEqual(await changeHost.reply(REF, "T1", "Done"), { posted: true });
  assert.deepEqual(await changeHost.resolveThread(REF, "T1"), { resolved: true });
  assert.deepEqual(await changeHost.rerunChecks(REF, [101]), { rerun: true });
  assert.deepEqual(await changeHost.checks(REF), []);
  assert.deepEqual(await changeHost.requestReviews(REF, WANTED), { requested: WANTED });
  assert.equal(await changeHost.refUrl({ kind: "pr", number: 7 }), "https://fake.example/fake/pr/7");
  assert.deepEqual(await changeHost.snapshot(REF), { id: REF.id });
  assert.deepEqual(await changeHost.merge(REF), { merged: true });
  assert.equal(await changeHost.queue(REF), null);
  assert.equal(await changeHost.readText("c1"), "");
});

test("a call in a shape the port does not have is refused and not recorded", async () => {
  const provider = createFakeProvider();
  const { changeHost } = provider;
  const wrong = {
    reply: [[{ threadId: "T1", body: "Done" }], [REF, "T1"], [REF, "", "Done"], [REF, "T1", 5]],
    resolveThread: [[{ threadId: "B1" }], [REF], [REF, 3]],
    rerunChecks: [[{ runId: 101 }], [REF, 101], [REF, []], [REF, ["x"]]],
    checks: [[{ sha: "abc" }], [], [{}]],
    requestReviews: [[REF, ["dana"]], [REF, { userLogins: "dana" }], [["dana"]]],
    refUrl: [[{ kind: "pull", number: 7 }], [], ["pr"]],
    snapshot: [[], [{}]],
    queue: [[]],
  };
  for (const [name, lists] of Object.entries(wrong)) {
    for (const args of lists) await assert.rejects(async () => changeHost[name](...args), /the fake provider/, `${name}(${JSON.stringify(args)})`);
  }
  assert.deepEqual(provider.calls, []);
});
