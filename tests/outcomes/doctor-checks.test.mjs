import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/outcomes-attention.mjs";

const registry = new Map([["review.reviewers", { id: "review.reviewers", layers: ["global", "org", "repo"], default: {} }]]);
const layerOf = (scope, active, reviewers) => ({ scope, active, set: reviewers === undefined ? {} : { "review.reviewers": reviewers } });
const portsOf = (layers, home = "/h") => ({ home, registry, layersRead: { layers } });
const copyLine = { id: "outcome-copy", level: "ok", message: "7 reasons have a sentence" };

test("doctorChecks prints nothing when the machine has no home", () => {
  assert.deepEqual(doctorChecks(portsOf([layerOf("repo:r", true, { a: { id: "" } })], null)), []);
});

test("doctorChecks names a reviewer with no id, passes one that has it, and ends with the copy line", () => {
  const lines = doctorChecks(portsOf([layerOf("global", false), layerOf("repo:r", true, { a: { id: "" }, b: { id: "u1" } })]));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["review.a", "fail"], ["review.b", "ok"], ["outcome-copy", "ok"]]);
  assert.match(lines[0].message, /^a has no id, so Calmer cannot match it; run calmer init/);
  assert.equal(lines[1].message, "b is matched by its id");
  assert.match(lines[2].message, /^\d+ reasons have a sentence$/);
});

test("doctorChecks reads no reviewers from a repository that is not set up", () => {
  const lines = doctorChecks(portsOf([layerOf("repo:r", false, { a: { id: "" } })]));
  assert.deepEqual(lines.map((line) => line.id), ["outcome-copy"]);
  assert.equal(lines[0].level, copyLine.level);
});

test("doctorChecks reads no reviewers when no repo layer exists", () => {
  assert.deepEqual(doctorChecks(portsOf([layerOf("global", true, { a: { id: "" } })])).map((line) => line.id), ["outcome-copy"]);
});
