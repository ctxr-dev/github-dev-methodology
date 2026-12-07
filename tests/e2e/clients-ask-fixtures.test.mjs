import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ASK_SETTINGS, clientAnswer } from "../../e2e/clients/ask.mjs";
import { CLIENT_FACTS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

const FIXTURES = new URL("../fixtures/live/clients/", import.meta.url);
const ASK_FACTS = Object.freeze(["askWithoutUi", "askUnderBypass"]);
const OTHER_ANSWER = Object.freeze({ denies: "passes", passes: "denies" });

const fixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURES), "utf8"));
const answer = (toolRan) => (toolRan ? "passes" : "denies");
const says = (value, pattern) => pattern.test(JSON.stringify(value));

function claudeRuns() {
  const runs = Object.values(fixture("claude-hooks.json").results.matrix["ask-json"]);
  return { all: runs, underBypass: runs.filter((run) => run.payloadPermissionMode === "bypassPermissions") };
}

function measuredAnswers() {
  const claude = claudeRuns();
  const codex = fixture("codex-hooks.json").results.askBehaviour;
  const omp = fixture("omp-hooks.json").results.askWithoutUi;
  return {
    claude: { askWithoutUi: answer(claude.all.some((run) => run.toolRan)), askUnderBypass: answer(claude.underBypass.some((run) => run.toolRan)) },
    codex: { askWithoutUi: answer(says(codex, /CONTINUES/)), askUnderBypass: answer(says(codex, /every mode tested/)) },
    omp: { askWithoutUi: answer(!says(omp.print, /resolves false/)), askUnderBypass: answer(!says(omp.bypassFlags, /still blocks/)) },
  };
}

const disagreements = (facts, measured) =>
  Object.entries(measured).flatMap(([client, answers]) => ASK_FACTS.filter((name) => facts[client][name] !== answers[name]).map((name) => `${client}.${name}`));

test("the Claude matrix holds seven ask-json runs and two of them ran under bypassPermissions, so no answer is read from an empty list", () => {
  const runs = claudeRuns();
  assert.equal(runs.all.length, 7);
  assert.equal(runs.underBypass.length, 2);
});

test("the recorded measurements say that Claude and OMP refuse an ask and that Codex lets the call run, with and without bypass", () => {
  assert.deepEqual(measuredAnswers(), {
    claude: { askWithoutUi: "denies", askUnderBypass: "denies" },
    codex: { askWithoutUi: "passes", askUnderBypass: "passes" },
    omp: { askWithoutUi: "denies", askUnderBypass: "denies" },
  });
});

test("every adapter fact askWithoutUi and askUnderBypass agrees with the recorded measurement", () => {
  assert.deepEqual(disagreements(CLIENT_FACTS, measuredAnswers()), []);
});

test("a fact that disagrees with its fixture is reported by client and name", () => {
  const measured = measuredAnswers();
  for (const client of Object.keys(measured)) {
    for (const name of ASK_FACTS) {
      const flipped = { ...CLIENT_FACTS, [client]: { ...CLIENT_FACTS[client], [name]: OTHER_ANSWER[CLIENT_FACTS[client][name]] } };
      assert.deepEqual(disagreements(flipped, measured), [`${client}.${name}`]);
    }
  }
});

test("each ask setting of the real-client run reads the fact that the fixture measured", () => {
  const measured = measuredAnswers();
  for (const setting of ASK_SETTINGS) assert.equal(clientAnswer(setting), measured[setting.client][setting.fact], setting.id);
});

test("the ask-ui fixtures agree: OMP has no dialog without a UI and Codex cannot ask", () => {
  assert.match(fixture("omp-ask-ui.json").results.withoutUi, /confirm resolves false/);
  assert.equal(says(fixture("codex-ask-ui.json"), /codex cannot ask/), true);
  assert.deepEqual([CLIENT_FACTS.codex.askTextMax, CLIENT_FACTS.codex.askLinesMax], [null, null]);
});
