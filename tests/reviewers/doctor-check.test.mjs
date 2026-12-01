import assert from "node:assert/strict";
import { test } from "node:test";
import { runChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/discover.mjs";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/reviewers-watch.mjs";
import { nodeIdEndpoint, readCurrentNodeId } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/node-id.mjs";

const registry = new Map([["review.reviewers", { id: "review.reviewers", layers: ["global", "org", "repo"], default: {} }]]);
const layerOf = (scope, active, reviewers) => ({ scope, active, set: reviewers === undefined ? {} : { "review.reviewers": reviewers } });

function fakeExec(answers) {
  const calls = [];
  return {
    calls,
    run(tool, args) {
      calls.push([tool, ...args]);
      const answer = answers[args.find((word) => /^(users|orgs)\//.test(word))];
      if (answer instanceof Error) throw answer;
      return answer === undefined ? { status: 1, stdout: "" } : { status: 0, stdout: `${answer}\n` };
    },
  };
}

const portsOf = (reviewers, answers = {}, extra = {}) => ({ home: "/h", cwd: "/r", registry, layersRead: { layers: [layerOf("repo:r", true, reviewers)] }, identity: { host: "github.com" }, exec: fakeExec(answers), ...extra });
const dana = { kind: "human", who: "dana", id: "U2", when: "always" };
const levels = (lines) => lines.map((line) => [line.id, line.level]);

test("C207: an entry with no id is red and names the step that stores the id, with no GitHub read", () => {
  const ports = portsOf({ kim: { ...dana, who: "kim", id: undefined }, eli: { ...dana, who: "eli", id: "" } });
  const lines = doctorChecks(ports);
  assert.deepEqual(levels(lines), [["reviewers.kim", "fail"], ["reviewers.eli", "fail"]]);
  assert.match(lines[0].message, /^reviewer "kim" has no id, so it is unavailable: run calmer init and add the reviewer again, which stores its id$/);
  assert.deepEqual(ports.exec.calls, []);
});

test("a changed id is red and names both ids and the step", () => {
  const [line] = doctorChecks(portsOf({ dana }, { "users/dana": "U77" }));
  assert.equal(line.level, "fail");
  assert.match(line.message, /^reviewer "dana" has a changed id: dana now belongs to another account \(stored U2, now U77\)/);
  assert.match(line.message, /run calmer init and add the reviewer again/);
});

test("C179: a renamed account that still has its id is ok, and so is an unchanged one", () => {
  const lines = doctorChecks(portsOf({ dana, kim: { ...dana, who: "kim-old", id: "U5" } }, { "users/dana": "U2", "users/kim-old": "U5" }));
  assert.deepEqual(levels(lines), [["reviewers.dana", "ok"], ["reviewers.kim", "ok"]]);
});

test("a read that fails or returns no id is a warning and never a pass or a fail", () => {
  const lines = doctorChecks(portsOf({ dana, kim: { ...dana, who: "kim", id: "U5" }, eli: { ...dana, who: "eli", id: "U6" } }, { "users/dana": new Error("no recorded gh: run calmer doctor"), "users/eli": "null" }));
  assert.deepEqual(levels(lines), [["reviewers.dana", "warn"], ["reviewers.kim", "warn"], ["reviewers.eli", "warn"]]);
  assert.match(lines[0].message, /was not checked for a changed id: no recorded gh/);
});

test("a team is read through its org endpoint and a bot through its user endpoint", () => {
  const ports = portsOf({ leads: { kind: "team", who: "acme/leads", id: "T1", when: "always" }, bot: { kind: "bot", who: "ci[bot]", id: "B1", when: "always" } }, { "orgs/acme/teams/leads": "T1", "users/ci%5Bbot%5D": "B1" });
  assert.deepEqual(levels(doctorChecks(ports)), [["reviewers.leads", "ok"], ["reviewers.bot", "ok"]]);
});

test("a host other than github.com is passed to gh", () => {
  const ports = portsOf({ dana }, { "users/dana": "U2" }, { identity: { host: "ghe.example.com" } });
  doctorChecks(ports);
  assert.deepEqual(ports.exec.calls, [["gh", "api", "--hostname", "ghe.example.com", "users/dana", "--jq", ".node_id"]]);
});

test("nothing is read or said without a home, without an active repo layer, or with no reviewers", () => {
  assert.deepEqual(doctorChecks(portsOf({ dana }, {}, { home: null })), []);
  assert.deepEqual(doctorChecks({ ...portsOf({ dana }), layersRead: { layers: [layerOf("repo:r", false, { dana })] } }), []);
  assert.deepEqual(doctorChecks({ ...portsOf({ dana }), layersRead: { layers: [layerOf("global", true, { dana })] } }), []);
  assert.deepEqual(doctorChecks(portsOf({ gone: null })), []);
  assert.deepEqual(doctorChecks(portsOf({})), []);
});

test("the discovery loads the check and its lines reach the doctor result", async () => {
  const { lines } = await runChecks({ ports: portsOf({ kim: { ...dana, who: "kim", id: "" } }) });
  assert.ok(lines.some((line) => line.id === "reviewers.kim" && line.level === "fail"));
});

test("the lookup endpoint refuses a name that is not a login or org/team", () => {
  assert.equal(nodeIdEndpoint({ kind: "human", who: "" }), null);
  assert.equal(nodeIdEndpoint({ kind: "team", who: "leads" }), null);
  assert.equal(nodeIdEndpoint({ kind: "human", who: undefined }), null);
  assert.match(readCurrentNodeId({ exec: fakeExec({}), cwd: "/r" }, { kind: "team", who: "leads" }).reason, /no valid who/);
});
