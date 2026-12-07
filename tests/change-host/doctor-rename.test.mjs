import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/change-host.mjs";
import { RequestFailed } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";
import { NODE_ID, OTHER_DIGEST, layerOf, portsOf, put, readerOf, recordPath, storedRecord, tmpHome } from "./record-world.mjs";

const OLD = { host: "github.com", owner: "acme", repo: "widgets" };
const NEW = { host: "github.com", owner: "acme", repo: "gadgets" };
const OLD_ID = "github.com/acme/widgets";
const NEW_ID = "github.com/acme/gadgets";
const RENAMED = "change-host.renamed";
const TWO_STEP = "to see a preview. Nothing moves until the user agrees and you run it again with --apply <preview-id>.";

function transportAnswering(answer, calls = []) {
  return {
    calls,
    async rest(method, path) {
      calls.push({ method, path });
      if (answer instanceof Error) throw answer;
      if (answer.status !== 200) throw new RequestFailed(`calmer: github answered ${answer.status}: refused`, { status: answer.status });
      return answer;
    },
  };
}
const gives = (id) => ({ status: 200, body: { id: 101, node_id: id, name: "gadgets", full_name: "acme/gadgets" } });

async function renamedWorld({ old = OLD, nodeId = NODE_ID } = {}) {
  const home = tmpHome();
  layerOf(home, old);
  await storedRecord(home, { nodeId }, old);
  return home;
}

const run = (home, transport, identity = NEW) => doctorChecks({ ...portsOf(home, null, { transport }), identity });

test("a repository with no layer whose node id matches an old layer gets one warning that offers the move", async () => {
  const home = await renamedWorld();
  const transport = transportAnswering(gives(NODE_ID));
  const lines = await run(home, transport);
  assert.deepEqual(lines.map((entry) => [entry.id, entry.level]), [[RENAMED, "warn"]]);
  assert.equal(lines[0].message, `This repository was renamed. Its Calmer settings are still under ${OLD_ID}. Run: calmer config move ${OLD_ID} ${NEW_ID} ${TWO_STEP}`);
  assert.deepEqual(transport.calls, [{ method: "GET", path: "repos/acme/gadgets" }]);
});

test("a repository on a host other than github.com is found and named with that host", async () => {
  const ghe = { host: "ghe.example.com", owner: "acme", repo: "widgets" };
  const home = await renamedWorld({ old: ghe });
  const transport = transportAnswering(gives(NODE_ID));
  const lines = await run(home, transport, { ...ghe, repo: "gadgets" });
  assert.equal(lines[0].message, `This repository was renamed. Its Calmer settings are still under ghe.example.com/acme/widgets. Run: calmer config move ghe.example.com/acme/widgets ghe.example.com/acme/gadgets ${TWO_STEP}`);
  assert.deepEqual(transport.calls, [{ method: "GET", path: "repos/acme/gadgets" }]);
});

test("a repository that moved to another owner is found, because the node id stays with the repository", async () => {
  const home = await renamedWorld();
  const lines = await run(home, transportAnswering(gives(NODE_ID)), { host: "github.com", owner: "other-org", repo: "widgets" });
  assert.equal(lines[0].message, `This repository was renamed. Its Calmer settings are still under ${OLD_ID}. Run: calmer config move ${OLD_ID} github.com/other-org/widgets ${TWO_STEP}`);
});

test("a home with no other layer that stored a node id prints nothing and asks GitHub nothing", async () => {
  const empty = tmpHome();
  const transport = transportAnswering(gives(NODE_ID));
  assert.deepEqual(await run(empty, transport), []);
  const withoutRecord = tmpHome();
  layerOf(withoutRecord, OLD);
  assert.deepEqual(await run(withoutRecord, transport), []);
  const nullId = tmpHome();
  layerOf(nullId, OLD);
  await storedRecord(nullId, { nodeId: null }, OLD);
  assert.deepEqual(await run(nullId, transport), []);
  assert.deepEqual(transport.calls, []);
});

test("an old layer whose config.json is gone is not offered, and GitHub is not asked", async () => {
  const home = tmpHome();
  layerOf(home, OLD, { config: false });
  await storedRecord(home, {}, OLD);
  const transport = transportAnswering(gives(NODE_ID));
  assert.deepEqual(await run(home, transport), []);
  assert.deepEqual(transport.calls, []);
});

test("a layer with another node id is not the same repository", async () => {
  const home = await renamedWorld({ nodeId: "R_kgDOZzZzZz" });
  assert.deepEqual(await run(home, transportAnswering(gives(NODE_ID))), []);
});

test("a layer on another host is not the same repository, even with the same node id", async () => {
  const home = await renamedWorld({ old: { ...OLD, host: "ghe.example.com" } });
  assert.deepEqual(await run(home, transportAnswering(gives(NODE_ID))), []);
});

test("it runs only when the current name has no layer: a layer that exists, even one with no fingerprint, ends the lookup before GitHub is asked", async () => {
  const home = await renamedWorld();
  layerOf(home, NEW);
  const transport = transportAnswering(gives(NODE_ID));
  assert.deepEqual(await run(home, transport), []);
  assert.deepEqual(transport.calls, []);
});

test("it runs only when the current name has no fingerprint file: a stored node id on the current name ends the lookup", async () => {
  const home = await renamedWorld();
  await storedRecord(home, {}, NEW);
  const transport = transportAnswering(gives(NODE_ID));
  assert.deepEqual(await run(home, transport), []);
  assert.deepEqual(transport.calls, []);
});

const NOT_AN_ID = [
  { status: 404, body: null },
  { status: 403, body: { node_id: NODE_ID } },
  { status: 200, body: null },
  { status: 200, body: {} },
  { status: 200, body: { node_id: null } },
  { status: 200, body: { node_id: "" } },
  { status: 200, body: { node_id: 101 } },
  new Error("gh is not recorded"),
];

test("an answer that is not a node id, a refused call or a thrown error gives no line", async () => {
  const home = await renamedWorld();
  for (const answer of NOT_AN_ID) {
    assert.deepEqual(await run(home, transportAnswering(answer)), []);
  }
});

test("two old layers with the same node id give one warning each, in name order", async () => {
  const home = await renamedWorld();
  const first = { host: "github.com", owner: "acme", repo: "anvils" };
  layerOf(home, first);
  await storedRecord(home, {}, first);
  const lines = await run(home, transportAnswering(gives(NODE_ID)));
  assert.deepEqual(lines.map((entry) => entry.message.match(/under (\S+)\./)[1]), ["github.com/acme/anvils", OLD_ID]);
});

test("a repository with no origin and no host is left to the lease change", async () => {
  const home = await renamedWorld();
  const transport = transportAnswering(gives(NODE_ID));
  assert.deepEqual(await run(home, transport, { host: "local", owner: "", repo: "tool" }), []);
  assert.deepEqual(transport.calls, []);
});

test("a context with no transport, no home, no identity or no store prints nothing", async () => {
  const home = await renamedWorld();
  for (const missing of ["transport", "home", "identity", "atomic"]) {
    assert.deepEqual(await doctorChecks({ ...portsOf(home, null, { transport: transportAnswering(gives(NODE_ID)) }), identity: NEW, [missing]: null }), []);
  }
});

test("accepting the rules of a repository that has no reader refuses with one failing line, writes nothing and asks GitHub nothing", async () => {
  const home = await renamedWorld();
  const transport = transportAnswering(gives(NODE_ID));
  const lines = await doctorChecks({ ...portsOf(home, null, { transport, acceptRules: true }), identity: NEW });
  assert.deepEqual(lines.map((entry) => [entry.id, entry.level]), [["change-host.governance", "fail"]]);
  assert.equal(lines[0].message, "--accept-rules did nothing: this repository has no rules that Calmer can read, so the stored fingerprint was not changed");
  assert.equal(existsSync(recordPath(home, NEW)), false);
  assert.deepEqual(transport.calls, []);
});

test("a repository whose layer exists never runs the lookup, reader or not, so a stored node id on another layer changes nothing and GitHub is not asked", async () => {
  const home = await renamedWorld();
  layerOf(home, NEW);
  const transport = transportAnswering(gives(NODE_ID));
  const lines = await doctorChecks({ ...portsOf(home, readerOf({ nodeId: NODE_ID, fingerprint: OTHER_DIGEST }), { transport }), identity: NEW });
  assert.equal(lines.length, 5);
  assert.match(lines[4].message, /^Calmer stored the fingerprint/);
  assert.deepEqual(transport.calls, []);
});

const FOUR = ["change-host.merge-methods", "change-host.required", "change-host.bypass", "change-host.queue"];
const withReader = (home, facts, extra = {}) => doctorChecks({ ...portsOf(home, readerOf(facts), extra), identity: NEW });

test("with a reader and no layer under the current name, the node id of that same read finds the old layer: the rename line takes the place of the fingerprint line, nothing is written and GitHub is not asked again", async () => {
  const home = await renamedWorld();
  const transport = transportAnswering(gives(NODE_ID));
  const lines = await withReader(home, { nodeId: NODE_ID }, { transport });
  assert.deepEqual(lines.map((entry) => entry.id), [...FOUR, RENAMED]);
  assert.equal(lines[4].level, "warn");
  assert.equal(lines[4].message, `This repository was renamed. Its Calmer settings are still under ${OLD_ID}. Run: calmer config move ${OLD_ID} ${NEW_ID} ${TWO_STEP}`);
  assert.equal(existsSync(recordPath(home, NEW)), false);
  assert.deepEqual(transport.calls, []);
});

test("accepting the rules while the rename is pending stores nothing under the new name", async () => {
  const home = await renamedWorld();
  const lines = await withReader(home, { nodeId: NODE_ID }, { acceptRules: true });
  assert.equal(lines[4].id, RENAMED);
  assert.equal(existsSync(recordPath(home, NEW)), false);
});

test("two old layers with the node id of the read give one rename line each, in name order, after the four others", async () => {
  const home = await renamedWorld();
  const first = { host: "github.com", owner: "acme", repo: "anvils" };
  layerOf(home, first);
  await storedRecord(home, {}, first);
  const lines = await withReader(home, { nodeId: NODE_ID });
  assert.deepEqual(lines.map((entry) => entry.id), [...FOUR, RENAMED, RENAMED]);
  assert.deepEqual(lines.slice(4).map((entry) => entry.message.match(/under (\S+)\./)[1]), ["github.com/acme/anvils", OLD_ID]);
});

test("with a reader whose node id matches no old layer, or that gives none, the baseline is stored under the current name as usual", async () => {
  for (const nodeId of ["R_kgDOQqQqQq", null]) {
    const home = await renamedWorld();
    const transport = transportAnswering(gives(NODE_ID));
    const lines = await withReader(home, { nodeId }, { transport });
    assert.equal(lines.length, 5);
    assert.match(lines[4].message, /^Calmer stored the fingerprint/);
    assert.equal(existsSync(recordPath(home, NEW)), true);
    assert.deepEqual(transport.calls, []);
  }
});

test("once the move has carried the file, the next run compares against it and does not name the rename", async () => {
  const home = await renamedWorld();
  layerOf(home, NEW);
  await storedRecord(home, { nodeId: NODE_ID }, NEW);
  const lines = await withReader(home, { nodeId: NODE_ID });
  assert.match(lines[4].message, /the same as the one Calmer stored$/);
});

test("a folder that holds only a fingerprint file for the old name is not a layer, so it is not offered", async () => {
  const home = tmpHome();
  put(recordPath(home, OLD), `${JSON.stringify({ v: 2, nodeId: NODE_ID, fingerprint: OTHER_DIGEST, watched: {}, readAt: "2026-12-01T10:00:00.000Z" })}\n`);
  assert.deepEqual(await run(home, transportAnswering(gives(NODE_ID))), []);
});
