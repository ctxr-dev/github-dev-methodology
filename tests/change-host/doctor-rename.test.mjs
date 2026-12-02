import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/change-host.mjs";
import { NODE_ID, OTHER_DIGEST, layerOf, portsOf, put, readerOf, recordPath, storedRecord, tmpHome } from "./record-world.mjs";

const OLD = { host: "github.com", owner: "acme", repo: "widgets" };
const NEW = { host: "github.com", owner: "acme", repo: "gadgets" };
const OLD_ID = "github.com/acme/widgets";
const NEW_ID = "github.com/acme/gadgets";
const RENAMED = "change-host.renamed";

function execAnswering(answer, calls = []) {
  return {
    calls,
    run: (tool, args, options) => {
      calls.push({ tool, args, cwd: options?.cwd });
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}
const gives = (id) => ({ status: 0, stdout: `${id}\n` });

async function renamedWorld({ old = OLD, nodeId = NODE_ID } = {}) {
  const home = tmpHome();
  layerOf(home, old);
  await storedRecord(home, { nodeId }, old);
  return home;
}

const run = (home, exec, identity = NEW) => doctorChecks({ ...portsOf(home, null, { exec, cwd: "/work/gadgets" }), identity });

test("a repository with no layer whose node id matches an old layer gets one warning that offers the move", async () => {
  const home = await renamedWorld();
  const exec = execAnswering(gives(NODE_ID));
  const lines = await run(home, exec);
  assert.deepEqual(lines.map((entry) => [entry.id, entry.level]), [[RENAMED, "warn"]]);
  assert.equal(lines[0].message, `This repository was renamed. Its Calmer settings are still under ${OLD_ID}. Run: calmer config move ${OLD_ID} ${NEW_ID}.`);
  assert.deepEqual(exec.calls, [{ tool: "gh", args: ["api", "repos/acme/gadgets", "--jq", ".node_id"], cwd: "/work/gadgets" }]);
});

test("a host other than github.com is asked for by name", async () => {
  const ghe = { host: "ghe.example.com", owner: "acme", repo: "widgets" };
  const home = await renamedWorld({ old: ghe });
  const exec = execAnswering(gives(NODE_ID));
  const lines = await run(home, exec, { ...ghe, repo: "gadgets" });
  assert.equal(lines[0].message, "This repository was renamed. Its Calmer settings are still under ghe.example.com/acme/widgets. Run: calmer config move ghe.example.com/acme/widgets ghe.example.com/acme/gadgets.");
  assert.deepEqual(exec.calls[0].args, ["api", "--hostname", "ghe.example.com", "repos/acme/gadgets", "--jq", ".node_id"]);
});

test("a repository that moved to another owner is found, because the node id stays with the repository", async () => {
  const home = await renamedWorld();
  const lines = await run(home, execAnswering(gives(NODE_ID)), { host: "github.com", owner: "other-org", repo: "widgets" });
  assert.equal(lines[0].message, `This repository was renamed. Its Calmer settings are still under ${OLD_ID}. Run: calmer config move ${OLD_ID} github.com/other-org/widgets.`);
});

test("a home with no other layer that stored a node id prints nothing and asks GitHub nothing", async () => {
  const empty = tmpHome();
  const exec = execAnswering(gives(NODE_ID));
  assert.deepEqual(await run(empty, exec), []);
  const withoutRecord = tmpHome();
  layerOf(withoutRecord, OLD);
  assert.deepEqual(await run(withoutRecord, exec), []);
  const nullId = tmpHome();
  layerOf(nullId, OLD);
  await storedRecord(nullId, { nodeId: null }, OLD);
  assert.deepEqual(await run(nullId, exec), []);
  assert.deepEqual(exec.calls, []);
});

test("an old layer whose config.json is gone is not offered, and GitHub is not asked", async () => {
  const home = tmpHome();
  layerOf(home, OLD, { config: false });
  await storedRecord(home, {}, OLD);
  const exec = execAnswering(gives(NODE_ID));
  assert.deepEqual(await run(home, exec), []);
  assert.deepEqual(exec.calls, []);
});

test("a layer with another node id is not the same repository", async () => {
  const home = await renamedWorld({ nodeId: "R_kgDOZzZzZz" });
  assert.deepEqual(await run(home, execAnswering(gives(NODE_ID))), []);
});

test("a layer on another host is not the same repository, even with the same node id", async () => {
  const home = await renamedWorld({ old: { ...OLD, host: "ghe.example.com" } });
  assert.deepEqual(await run(home, execAnswering(gives(NODE_ID))), []);
});

test("it runs only when the current name has no layer: a layer that exists, even one with no fingerprint, ends the lookup before GitHub is asked", async () => {
  const home = await renamedWorld();
  layerOf(home, NEW);
  const exec = execAnswering(gives(NODE_ID));
  assert.deepEqual(await run(home, exec), []);
  assert.deepEqual(exec.calls, []);
});

test("it runs only when the current name has no fingerprint file: a stored node id on the current name ends the lookup", async () => {
  const home = await renamedWorld();
  await storedRecord(home, {}, NEW);
  const exec = execAnswering(gives(NODE_ID));
  assert.deepEqual(await run(home, exec), []);
  assert.deepEqual(exec.calls, []);
});

test("an answer that is not a node id, a failed call or a thrown error gives no line", async () => {
  const home = await renamedWorld();
  for (const answer of [{ status: 1, stdout: "" }, { status: 0, stdout: "\n" }, { status: 0, stdout: "null\n" }, new Error("gh is not recorded")]) {
    assert.deepEqual(await run(home, execAnswering(answer)), []);
  }
});

test("two old layers with the same node id give one warning each, in name order", async () => {
  const home = await renamedWorld();
  const first = { host: "github.com", owner: "acme", repo: "anvils" };
  layerOf(home, first);
  await storedRecord(home, {}, first);
  const lines = await run(home, execAnswering(gives(NODE_ID)));
  assert.deepEqual(lines.map((entry) => entry.message.match(/under (\S+)\./)[1]), ["github.com/acme/anvils", OLD_ID]);
});

test("a repository with no origin and no host is left to the lease change", async () => {
  const home = await renamedWorld();
  const exec = execAnswering(gives(NODE_ID));
  assert.deepEqual(await run(home, exec, { host: "local", owner: "", repo: "tool" }), []);
  assert.deepEqual(exec.calls, []);
});

test("a context with no exec, no home, no identity or no store prints nothing", async () => {
  const home = await renamedWorld();
  for (const missing of ["exec", "home", "identity", "atomic"]) {
    assert.deepEqual(await doctorChecks({ ...portsOf(home, null, { exec: execAnswering(gives(NODE_ID)) }), identity: NEW, [missing]: null }), []);
  }
});

test("a repository that has a reader never runs the lookup, so a stored node id on another layer changes nothing and GitHub is not asked", async () => {
  const home = await renamedWorld();
  layerOf(home, NEW);
  const exec = execAnswering(gives(NODE_ID));
  const lines = await doctorChecks({ ...portsOf(home, readerOf({ nodeId: NODE_ID, fingerprint: OTHER_DIGEST }), { exec }), identity: NEW });
  assert.equal(lines.length, 5);
  assert.deepEqual(exec.calls, []);
});

test("a folder that holds only a fingerprint file for the old name is not a layer, so it is not offered", async () => {
  const home = tmpHome();
  put(recordPath(home, OLD), `${JSON.stringify({ v: 2, nodeId: NODE_ID, fingerprint: OTHER_DIGEST, watched: {}, readAt: "2026-12-01T10:00:00.000Z" })}\n`);
  assert.deepEqual(await run(home, execAnswering(gives(NODE_ID))), []);
});
