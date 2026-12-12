import assert from "node:assert/strict";
import { test } from "node:test";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, decisionOf, findingsOf, withPermissions } from "./lib/decide-kit.mjs";

const configOf = (value) => ({ setUp: true, permissions: withPermissions(value) });
const NEVER = configOf("never");
const ASK = configOf("ask");
const decide = async (text, targetConfigs, extra = {}) => decisionOf(await findingsOf(rows, text, contextOf({ ...extra, targetConfigs })));

test("a hit is judged by every config its target supplies and the strictest answer stands", async () => {
  assert.equal(await decide("git commit -m x", () => [ASK, NEVER]), "deny");
  assert.equal(await decide("git commit -m x", () => [NEVER, ASK]), "deny");
  assert.equal(await decide("git commit -m x", () => [ASK]), "ask");
});

test("the configs of the target replace the config of the session", async () => {
  assert.equal(await decide("git commit -m x", () => [ASK], { permissions: withPermissions("never") }), "ask");
});

test("a target that supplies no config leaves the config of the session in force", async () => {
  assert.equal(await decide("git commit -m x", () => [], { permissions: withPermissions("never") }), "deny");
  assert.equal(await decide("git commit -m x", undefined, { permissions: withPermissions("never") }), "deny");
});

test("every hit of a call asks for the configs of its own target", async () => {
  const actions = [];
  const seen = (hit) => {
    actions.push(hit.action);
    return [ASK];
  };
  await decide("git commit -m x && git push origin HEAD:refs/heads/x", seen);
  assert.ok(actions.includes("commit"), actions.join());
  assert.ok(actions.includes("push"), actions.join());
});
