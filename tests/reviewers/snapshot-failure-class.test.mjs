import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { HEAD, contextOf, rawOf, run } from "./lib/raw.mjs";

const checksOf = (nodes) => ({ head: { nodes: [{ commit: { oid: HEAD, statusCheckRollup: { state: "FAILURE", contexts: { pageInfo: { hasNextPage: false }, nodes } } } }] } });
const classesOf = (nodes) => buildSnapshot(rawOf(checksOf(nodes)), contextOf()).checks.filter((row) => row.state !== "missing").map((row) => [row.name, row.attempt, row.failureClass]);

test("a timed out or cancelled run is an infrastructure class and carries its attempt", () => {
  const first = { checkSuite: { workflowRun: { runAttempt: 1 } } };
  assert.deepEqual(classesOf([run("slow", { conclusion: "TIMED_OUT", ...first }), run("stopped", { conclusion: "CANCELLED", ...first })]), [["slow", 1, "infra"], ["stopped", 1, "infra"]]);
});

test("a failed run is a test class, a green and a running run have none", () => {
  const first = { checkSuite: { workflowRun: { runAttempt: 1 } } };
  assert.deepEqual(classesOf([run("unit", { conclusion: "FAILURE", ...first }), run("lint", first), run("build", { status: "IN_PROGRESS", conclusion: null, ...first })]), [["unit", 1, "test"], ["lint", 1, null], ["build", 1, null]]);
});
