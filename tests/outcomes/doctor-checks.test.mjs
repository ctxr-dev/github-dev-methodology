import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/outcomes-attention.mjs";

const registry = new Map([["review.reviewers", { id: "review.reviewers", layers: ["global", "org", "repo"], default: {} }]]);
const layerOf = (scope, active, reviewers) => ({ scope, active, set: reviewers === undefined ? {} : { "review.reviewers": reviewers } });
const portsOf = (layers, home = "/h") => ({ home, registry, layersRead: { layers } });

test("doctorChecks prints nothing when the machine has no home", () => {
  assert.deepEqual(doctorChecks(portsOf([layerOf("repo:r", true, { a: { id: "" } })], null)), []);
});

test("doctorChecks gives only the copy line and leaves reviewers with no id to the reviewers check", () => {
  const lines = doctorChecks(portsOf([layerOf("global", false), layerOf("repo:r", true, { a: { id: "" }, b: { id: "u1" } })]));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["outcome-copy", "ok"]]);
  assert.match(lines[0].message, /^\d+ reasons have a sentence$/);
});
