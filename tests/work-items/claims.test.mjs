import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./lib/load.mjs";

const { claimIssue } = await load("providers/github/claims.mjs");

function kit(issue) {
  const rest = [];
  return { rest, query: async () => ({ repository: { issue } }), restCall: null, kit: { query: async () => ({ repository: { issue } }), rest: async (method, path, options) => { rest.push([method, path, options]); }, scope: { owner: "o", repo: "r" }, login: "bot" } };
}
const open = (...numbers) => ({ state: "OPEN", blockedBy: { nodes: numbers.map((number) => ({ number, state: "OPEN" })) } });

test("a claim with an open blocker is refused for an agent and names the blocker", async () => {
  const made = kit(open(7, 9));
  const result = await claimIssue(made.kit, { number: 5, actor: "agent" });
  assert.equal(result.ok, false);
  assert.deepEqual(result.blockers, [7, 9]);
  assert.match(result.lines[0], /#5 is blocked by open #7, #9/);
  assert.deepEqual(made.rest, []);
});

test("toward a human the rule is advisory and the claim goes through", async () => {
  const made = kit(open(7));
  const result = await claimIssue(made.kit, { number: 5, actor: "human" });
  assert.equal(result.ok, true);
  assert.match(result.lines[0], /advisory: #5 is blocked by open #7/);
  assert.deepEqual(made.rest[0].slice(0, 2), ["POST", "repos/o/r/issues/5/assignees"]);
});

test("closed blockers do not block and the assignee is the login", async () => {
  const made = kit({ state: "OPEN", blockedBy: { nodes: [{ number: 3, state: "CLOSED" }] } });
  const result = await claimIssue(made.kit, { number: 5 });
  assert.equal(result.ok, true);
  assert.deepEqual(made.rest[0][2], { body: { assignees: ["bot"] } });
});

test("a missing or closed issue is refused without a write", async () => {
  const gone = kit(null);
  assert.equal((await claimIssue(gone.kit, { number: 1 })).refused, "missing");
  const closed = kit({ state: "CLOSED", blockedBy: { nodes: [] } });
  assert.equal((await claimIssue(closed.kit, { number: 1 })).refused, "closed");
  assert.deepEqual([...gone.rest, ...closed.rest], []);
});

const held = (...logins) => ({ state: "OPEN", blockedBy: { nodes: [] }, assignees: { nodes: logins.map((login) => ({ login })) } });

test("the result names the assignees that the issue had before the claim", async () => {
  const made = kit(held("amy", "bob"));
  const result = await claimIssue(made.kit, { number: 5 });
  assert.equal(result.ok, true);
  assert.deepEqual(result.assignees, ["amy", "bob"]);
});

test("a refusal and a missing issue also carry the assignees, empty when there are none", async () => {
  const blocked = await claimIssue(kit({ ...open(7), assignees: { nodes: [{ login: "amy" }] } }).kit, { number: 5 });
  assert.deepEqual([blocked.ok, blocked.assignees], [false, ["amy"]]);
  assert.deepEqual((await claimIssue(kit(null).kit, { number: 5 })).assignees, []);
  assert.deepEqual((await claimIssue(kit(open()).kit, { number: 5 })).assignees, []);
  assert.deepEqual((await claimIssue(kit({ state: "CLOSED", blockedBy: { nodes: [] }, assignees: { nodes: [{ login: "amy" }] } }).kit, { number: 5 })).assignees, ["amy"]);
});

test("holders are the assignees other than the login", async () => {
  const result = await claimIssue(kit(held("bot", "amy", "bob")).kit, { number: 5 });
  assert.deepEqual([result.ok, result.holders], [true, ["amy", "bob"]]);
  assert.deepEqual((await claimIssue(kit(held()).kit, { number: 5 })).holders, []);
});

test("with stopIfHeld another holder refuses the claim before any write, and the login alone does not", async () => {
  const taken = kit(held("amy"));
  const refused = await claimIssue(taken.kit, { number: 5, stopIfHeld: true });
  assert.deepEqual([refused.ok, refused.refused, refused.holders], [false, "held", ["amy"]]);
  assert.match(refused.lines[0], /claim refused: #5 is already assigned to amy/);
  assert.deepEqual(taken.rest, []);
  assert.equal((await claimIssue(kit(held("bot")).kit, { number: 5, stopIfHeld: true })).ok, true);
  assert.equal((await claimIssue(kit(held("amy")).kit, { number: 5 })).ok, true);
});

test("an open blocker is named before a holder when both apply", async () => {
  const refused = await claimIssue(kit({ ...open(7), assignees: { nodes: [{ login: "amy" }] } }).kit, { number: 5, stopIfHeld: true });
  assert.equal(refused.refused, "blocked");
});
