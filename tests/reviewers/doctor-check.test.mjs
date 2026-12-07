import assert from "node:assert/strict";
import { test } from "node:test";
import { runChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/discover.mjs";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/reviewers-watch.mjs";
import { RequestFailed } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";
import { nodeIdEndpoint, readCurrentNodeId } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/node-id.mjs";

const registry = new Map([["review.reviewers", { id: "review.reviewers", layers: ["global", "org", "repo"], default: {} }]]);
const layerOf = (scope, active, reviewers) => ({ scope, active, set: reviewers === undefined ? {} : { "review.reviewers": reviewers } });

function fakeTransport(answers) {
  const calls = [];
  return {
    calls,
    async rest(method, path) {
      calls.push([method, path]);
      const answer = answers[path];
      if (answer instanceof Error) throw answer;
      if (answer === undefined) throw new RequestFailed("calmer: github answered 404: Not Found", { status: 404 });
      return { status: 200, body: { node_id: answer } };
    },
  };
}

const portsOf = (reviewers, answers = {}, extra = {}) => ({ home: "/h", registry, layersRead: { layers: [layerOf("repo:r", true, reviewers)] }, transport: fakeTransport(answers), ...extra });
const dana = { kind: "human", who: "dana", id: "U2", when: "always" };
const levels = (lines) => lines.map((line) => [line.id, line.level]);

test("C207: an entry with no id is red and names the step that stores the id, with no GitHub read", async () => {
  const ports = portsOf({ kim: { ...dana, who: "kim", id: undefined }, eli: { ...dana, who: "eli", id: "" } });
  const lines = await doctorChecks(ports);
  assert.deepEqual(levels(lines), [["reviewers.kim", "fail"], ["reviewers.eli", "fail"]]);
  assert.match(lines[0].message, /^reviewer "kim" has no id, so it is unavailable: run calmer init and add the reviewer again, which stores its id$/);
  assert.deepEqual(ports.transport.calls, []);
});

test("a changed id is red and names both ids and the step", async () => {
  const [line] = await doctorChecks(portsOf({ dana }, { "users/dana": "U77" }));
  assert.equal(line.level, "fail");
  assert.match(line.message, /^reviewer "dana" has a changed id: dana now belongs to another account \(stored U2, now U77\)/);
  assert.match(line.message, /run calmer init and add the reviewer again/);
});

test("C179: a renamed account that still has its id is ok, and so is an unchanged one", async () => {
  const lines = await doctorChecks(portsOf({ dana, kim: { ...dana, who: "kim-old", id: "U5" } }, { "users/dana": "U2", "users/kim-old": "U5" }));
  assert.deepEqual(levels(lines), [["reviewers.dana", "ok"], ["reviewers.kim", "ok"]]);
});

test("a read that fails or returns no id is a warning and never a pass or a fail", async () => {
  const lines = await doctorChecks(portsOf({ dana, kim: { ...dana, who: "kim", id: "U5" }, eli: { ...dana, who: "eli", id: "U6" } }, { "users/dana": new Error("no recorded gh: run calmer doctor"), "users/eli": null }));
  assert.deepEqual(levels(lines), [["reviewers.dana", "warn"], ["reviewers.kim", "warn"], ["reviewers.eli", "warn"]]);
  assert.match(lines[0].message, /was not checked for a changed id: no recorded gh/);
  assert.match(lines[1].message, /was not checked for a changed id: GitHub gave no id for kim/);
  assert.match(lines[2].message, /was not checked for a changed id: GitHub gave no id for eli/);
});

test("a refusal other than not found is a warning that carries the reason GitHub gave", async () => {
  const denied = new RequestFailed("calmer: github answered 403: Resource not accessible (request R1)", { status: 403, verdict: "forbidden" });
  const [line] = await doctorChecks(portsOf({ dana }, { "users/dana": denied }));
  assert.equal(line.level, "warn");
  assert.match(line.message, /was not checked for a changed id: calmer: github answered 403/);
});

test("a team is read through its org endpoint and a bot through its user endpoint", async () => {
  const ports = portsOf({ leads: { kind: "team", who: "acme/leads", id: "T1", when: "always" }, bot: { kind: "bot", who: "ci[bot]", id: "B1", when: "always" } }, { "orgs/acme/teams/leads": "T1", "users/ci%5Bbot%5D": "B1" });
  assert.deepEqual(levels(await doctorChecks(ports)), [["reviewers.leads", "ok"], ["reviewers.bot", "ok"]]);
});

test("each read is one GET through the request transport on the lookup endpoint of the entry", async () => {
  const ports = portsOf({ dana }, { "users/dana": "U2" });
  await doctorChecks(ports);
  assert.deepEqual(ports.transport.calls, [["GET", "users/dana"]]);
});

test("ports with no transport give a warning for each entry and no crash", async () => {
  const [line] = await doctorChecks(portsOf({ dana }, {}, { transport: undefined }));
  assert.equal(line.level, "warn");
  assert.match(line.message, /was not checked for a changed id: no GitHub transport is available/);
});

test("nothing is read or said without a home, without an active repo layer, or with no reviewers", async () => {
  assert.deepEqual(await doctorChecks(portsOf({ dana }, {}, { home: null })), []);
  assert.deepEqual(await doctorChecks({ ...portsOf({ dana }), layersRead: { layers: [layerOf("repo:r", false, { dana })] } }), []);
  assert.deepEqual(await doctorChecks({ ...portsOf({ dana }), layersRead: { layers: [layerOf("global", true, { dana })] } }), []);
  assert.deepEqual(await doctorChecks(portsOf({ gone: null })), []);
  assert.deepEqual(await doctorChecks(portsOf({})), []);
});

test("the discovery loads the check and its lines reach the doctor result", async () => {
  const { lines } = await runChecks({ ports: portsOf({ kim: { ...dana, who: "kim", id: "" } }) });
  assert.ok(lines.some((line) => line.id === "reviewers.kim" && line.level === "fail"));
});

test("the lookup endpoint refuses a name that is not a login or org/team", async () => {
  assert.equal(nodeIdEndpoint({ kind: "human", who: "" }), null);
  assert.equal(nodeIdEndpoint({ kind: "team", who: "leads" }), null);
  assert.equal(nodeIdEndpoint({ kind: "human", who: undefined }), null);
  assert.match((await readCurrentNodeId({ transport: fakeTransport({}) }, { kind: "team", who: "leads" })).reason, /no valid who/);
});
