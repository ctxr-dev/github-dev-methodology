import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { doctorPorts } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/ports.mjs";
import { runDoctor } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/run.mjs";
import { IDENTITY, composeWorld, layerOf } from "../seams/lib/compose-world.mjs";
import { SCRIPTS_DIR, tmpDir, writeFiles } from "../seams/lib/tmp.mjs";

const realCheck = (name) => `export { doctorChecks } from "${pathToFileURL(join(SCRIPTS_DIR, "core/doctor-checks", `${name}.mjs`)).href}";\n`;
const needing = (body, needs) => `export const doctorNeeds = ${JSON.stringify(needs)};\nexport const doctorChecks = (ports) => {\n${body}\n};\n`;
const plain = (body) => `export const doctorChecks = (ports) => {\n${body}\n};\n`;
const OTHER_HOST = "git.example.com";
const elsewhere = (t) => composeWorld(t, { origin: `https://${OTHER_HOST}/acme/widgets.git`, host: OTHER_HOST, layer: layerOf({ profile: "solo" }, true, OTHER_HOST) });

async function doctorOver(t, world, files, args = []) {
  const ctx = await world.context();
  Object.assign(ctx, { checksDir: writeFiles(tmpDir(t, "doctor-composed-"), files), account: world.account, isTerminal: false, ancestor: null });
  return runDoctor(args, ctx);
}

test("the work-items check reads the tracker and the work items that the production context composes", async (t) => {
  const result = await doctorOver(t, composeWorld(t), { "work-items.mjs": realCheck("work-items") });
  assert.deepEqual(result.lines, ["the GitHub work-item store is available"]);
  assert.equal(result.exit, 0);
});

test("the work-items check says the tracker is github but the store is missing when the registry has no provider", async (t) => {
  const result = await doctorOver(t, composeWorld(t, { registry: Object.freeze([]) }), { "work-items.mjs": realCheck("work-items") });
  assert.equal(result.exit, 0);
  assert.deepEqual(result.warnings, [{ id: "work-items", message: "the tracker is github but no work-item store is available, so plan sync and validate are off here" }]);
});

test("a check that declares what it needs runs when the production context has it", async (t) => {
  const files = { "needs.mjs": needing('return { id: "needs", level: "ok", message: "the change host is here" };', ["change-host"]) };
  const result = await doctorOver(t, composeWorld(t), files, ["--all"]);
  assert.deepEqual(result.lines, ["the change host is here"]);
});

test("a check that declares what it needs is skipped with the reason of the production context when it lacks it", async (t) => {
  const files = { "needs.mjs": needing('return { id: "needs", level: "ok", message: "the change host is here" };', ["change-host"]) };
  const result = await doctorOver(t, elsewhere(t), files, ["--all"]);
  assert.deepEqual(result.lines, ["Skipped needs: needs change-host"]);
});

test("the drift probes of the host provider reach a check through the production context", async (t) => {
  const files = { "probes.mjs": plain('return { id: "probes", level: "ok", message: ports.probes().length > 0 ? "probes are listed" : "no probe is listed" };') };
  const result = await doctorOver(t, composeWorld(t), files);
  assert.deepEqual(result.lines, ["probes are listed"]);
});

test("a member that refuses is the one failing line of the check that reads it, and the other checks still run", async (t) => {
  const files = { "a.mjs": plain('return { id: "a", level: "ok", message: "A runs" };'), "work-items.mjs": realCheck("work-items") };
  const result = await doctorOver(t, composeWorld(t, { record: false }), files);
  assert.equal(result.exit, 1);
  assert.equal(result.lines[0], "A runs");
  assert.deepEqual(result.errors, [{ id: "work-items", message: "the check work-items could not run: calmer: there is no readable record of git: run calmer doctor" }]);
});

function hiddenMembers(names, reads) {
  const ctx = { env: {}, account: "/nowhere", home: null };
  for (const name of names) Object.defineProperty(ctx, name, { get: () => (reads.push(name), `${name} value`), enumerable: false });
  return ctx;
}

test("every member that the context keeps out of a spread is on the ports, and is read only when a check asks", () => {
  const reads = [];
  const ports = doctorPorts(hiddenMembers(["governance", "workItems", "aMemberAddedLater"], reads));
  assert.deepEqual(reads, []);
  assert.equal(ports.governance, "governance value");
  assert.equal(ports.aMemberAddedLater, "aMemberAddedLater value");
  assert.deepEqual(reads, ["governance", "aMemberAddedLater"]);
  assert.equal(Object.keys(ports).includes("workItems"), false);
});

test("a member that the ports compute themselves is not replaced by the hidden member of the same name", () => {
  const reads = [];
  const ctx = hiddenMembers(["clients", "client"], reads);
  Object.defineProperty(ctx, "identity", { get: () => IDENTITY, enumerable: false });
  const ports = doctorPorts(ctx);
  assert.deepEqual(ports.identity, IDENTITY);
  assert.equal(ports.clients instanceof Map, true);
  assert.equal(ports.clients.size, 0);
  assert.equal(ports.client, "client value");
});

test("the flag --all reaches the ports from the arguments and a context cannot set it", async (t) => {
  const files = { "a.mjs": plain('return { id: "a", level: "ok", message: `all is ${ports.all}` };') };
  const world = composeWorld(t);
  const ctx = await world.context();
  Object.assign(ctx, { checksDir: writeFiles(tmpDir(t, "doctor-composed-"), files), account: world.account, isTerminal: false, ancestor: null, all: true });
  assert.deepEqual((await runDoctor([], ctx)).lines, ["all is false"]);
  assert.deepEqual((await runDoctor(["--all"], ctx)).lines, ["all is true"]);
});
