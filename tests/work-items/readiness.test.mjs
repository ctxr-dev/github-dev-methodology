import assert from "node:assert/strict";
import test from "node:test";
import { READY } from "./lib/bodies.mjs";
import { load } from "./lib/load.mjs";

const { scoreReadiness, decideStart, adviseBrief } = await load("core/acceptance/readiness.mjs");
const weak = READY.replace(/## Out of scope[\s\S]*?(?=## Test plan)/, "").replace(/- Prefer[^\n]*\n/, "- Keep it small.\n").replace(/## Stop conditions[\s\S]*$/, "");

test("a complete issue scores 10 with both gates met", () => {
  const result = scoreReadiness({ body: READY, title: "Plan sync ledger" });
  assert.equal(result.score, 10);
  assert.equal(result.ready, true);
});

test("an issue that scores 7 is refused in strict mode with a fix for each failing point", () => {
  const result = scoreReadiness({ body: weak, title: "Plan sync ledger" });
  assert.equal(result.score, 7);
  const decision = decideStart({ mode: "block", result });
  assert.equal(decision.decision, "refuse");
  assert.equal(decision.lines.length, 1 + result.failing.length);
  assert.ok(decision.lines.slice(1).every((line) => /^point \d+: \S/.test(line)));
});

test("advisory warns only and dynamic asks the user", () => {
  const result = scoreReadiness({ body: weak, title: "Plan sync ledger" });
  assert.equal(decideStart({ mode: "warn", result }).decision, "start");
  assert.equal(decideStart({ mode: "ask", result }).decision, "ask");
});

test("a risky title or an epic fails a hard gate even at a high score", () => {
  assert.equal(scoreReadiness({ body: READY, title: "Rotate the password store" }).ready, false);
  assert.equal(scoreReadiness({ body: READY, title: "x", kind: "epic" }).ready, false);
  assert.equal(scoreReadiness({ body: READY, title: "x", labels: ["secrets"] }).gates[0].ok, false);
});

test("more than seven action items fails point 10 and a body over the cap scores zero", () => {
  const many = READY.replace("- Read the ledger before every create", Array.from({ length: 8 }, (_, index) => `- step ${index}`).join("\n"));
  assert.equal(scoreReadiness({ body: many, title: "x" }).points[9].ok, false);
  assert.equal(scoreReadiness({ body: "x".repeat(70000) }).score, 0);
});

test("a brief is scored and every VERIFY line in it is flagged", () => {
  const advice = adviseBrief(`${READY}\n- VERIFY: \`npm test\` -> exit 0\n`);
  assert.equal(advice.result.score, 10);
  assert.equal(advice.verify.length, 1);
  assert.match(advice.verify[0].flag, /ask before running/);
});
