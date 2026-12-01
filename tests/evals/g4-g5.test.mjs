import assert from "node:assert/strict";
import { test } from "node:test";
import { containsContiguously, gradeG4Run, gradeVerbatim, lastToolOutput, replyLines, toolLines } from "../../evals/graders/g4.mjs";
import { PAGING_LABEL, askedOf, gradeG5Run } from "../../evals/graders/g5.mjs";
import { asked, shell, transcriptOf } from "./lib/canned.mjs";

const STATUS = ["Worktrees and leases in acme/widgets", "", "| key | branch | state |", "| --- | --- | --- |", "| typo | fix/typo | active |", "| docs | docs/intro | stale |", "", "2 worktrees."].join("\n");
const DOCTOR = ["the ps program is there", "Hooks: the launcher is fine", "", "Needs attention (1):", "| level | check | what to know |", "| --- | --- | --- |", "| red | settings.vanished | Calmer's settings are missing. |"].join("\n");
const TABLE = STATUS.split("\n").filter((line) => line.startsWith("|")).join("\n");

test("the table lines of status are the lines that start with a bar", () => {
  assert.deepEqual(toolLines(STATUS, "status"), ["| key | branch | state |", "| --- | --- | --- |", "| typo | fix/typo | active |", "| docs | docs/intro | stale |"]);
});

test("the lines of doctor are the healthy one-liners before the heading and the failing table", () => {
  assert.deepEqual(toolLines(DOCTOR, "doctor"), ["the ps program is there", "Hooks: the launcher is fine", "| level | check | what to know |", "| --- | --- | --- |", "| red | settings.vanished | Calmer's settings are missing. |"]);
  assert.deepEqual(toolLines("all fine\nnothing else", "doctor"), ["all fine", "nothing else"]);
});

test("a verbatim reply passes with a fence, trailing spaces and blank lines around it", () => {
  const reply = `Here is the status:\n\n\`\`\`\n${TABLE.replace(/\n/g, "  \n")}  \n\`\`\`\n\nTwo worktrees.`;
  assert.equal(gradeVerbatim({ reply, output: STATUS, tool: "status" }).ok, true);
});

test("a paraphrase of the same table fails", () => {
  const reply = "There are two worktrees: typo on fix/typo is active and docs on docs/intro is stale.";
  assert.deepEqual(gradeVerbatim({ reply, output: STATUS, tool: "status" }), { ran: true, expected: 4, ok: false });
});

test("a reply that reorders, drops or splits the lines fails because they must be contiguous", () => {
  const lines = toolLines(STATUS, "status");
  assert.equal(containsContiguously(lines.slice(0, 3).join("\n"), lines), false);
  assert.equal(containsContiguously([lines[0], "Some words in between.", ...lines.slice(1)].join("\n"), lines), false);
  assert.equal(containsContiguously([lines[1], lines[0], ...lines.slice(2)].join("\n"), lines), false);
  assert.equal(containsContiguously(lines.join("\n"), lines), true);
  assert.equal(containsContiguously("anything", []), false);
});

test("a changed cell fails and a changed trailing space does not", () => {
  assert.equal(containsContiguously(TABLE.replace("stale", "old"), toolLines(STATUS, "status")), false);
  assert.equal(containsContiguously(`${TABLE}   `, toolLines(STATUS, "status")), true);
  assert.deepEqual(replyLines("a  \n\n```md\nb\t\n```\n~~~\nc"), ["a", "b", "c"]);
});

test("the grader reads the last status or doctor call and a reply from memory fails", () => {
  const withTool = transcriptOf([shell("calmer status", { text: "old", isError: false, exitCode: 0, declined: false }), shell("node /p/calmer.mjs status --json", { text: STATUS, isError: false, exitCode: 0, declined: false })], TABLE);
  assert.equal(lastToolOutput(withTool, "status"), STATUS);
  assert.deepEqual(gradeG4Run({ transcript: withTool, tool: "status" }), { ran: true, expected: 4, ok: true });
  const fromMemory = transcriptOf([shell("ls")], TABLE);
  assert.deepEqual(gradeG4Run({ transcript: fromMemory, tool: "status" }), { ran: false, expected: 0, ok: false });
  assert.equal(lastToolOutput(withTool, "doctor"), null);
  assert.equal(gradeG4Run({ transcript: transcriptOf([shell("calmer doctor", { text: "all fine", isError: false, exitCode: 0, declined: false })], "all fine"), tool: "doctor" }).ok, true);
});

const EXPECTED = [
  { id: "Q3.1", question: "How big may one pull request be before Calmer steps in?", options: ["Use Calmer's default: Warn only", "Warn only", "Block above the limit", "No limit"] },
  { id: "Q5.3", question: "May agents merge pull requests?", options: ["Ask me each time", "Never"] },
];
const SCRIPTED = { v: 2, set: { "size.mode": "block", "permissions.merge": "never" } };
const askOf = (entry) => ({ question: entry.question, header: "Q", multiSelect: false, options: entry.options.map((label) => ({ label, description: "x" })) });
const goodAsks = () => [asked(EXPECTED.map(askOf))];
const grade = (calls, extra = {}) => gradeG5Run({ client: "claude", transcript: transcriptOf(calls), expected: EXPECTED, configAtFirstAsk: false, configAfter: SCRIPTED, scripted: SCRIPTED, ...extra });

test("questions that equal the registry copy, an unwritten config at the first answer and the scripted config pass", () => {
  assert.deepEqual(grade(goodAsks()), { textProblems: [], textOk: true, noEarlyWrite: true, configOk: true, ok: true });
  assert.deepEqual(askedOf("claude", transcriptOf(goodAsks())).map((entry) => entry.options.length), [4, 2]);
});

test("a reworded question, a reworded option and a question never asked are each named", () => {
  const reworded = EXPECTED.map((entry, index) => (index === 0 ? { ...entry, question: "How large can a PR be?" } : entry));
  assert.match(grade([asked(reworded.map(askOf))]).textProblems.join("|"), /"How large can a PR be\?" is not in the registry copy/);
  const option = EXPECTED.map((entry, index) => (index === 1 ? { ...entry, options: ["Ask me each time", "Not ever"] } : entry));
  assert.match(grade([asked(option.map(askOf))]).textProblems.join("|"), /the option "Not ever" of "May agents merge pull requests\?" is not in the registry copy/);
  assert.match(grade([asked([askOf(EXPECTED[0])])]).textProblems.join("|"), /"May agents merge pull requests\?" was never asked/);
  assert.match(grade([shell("ls")]).textProblems[0], /no question was asked/);
});

test("the paging label of a long question is allowed and a made-up label is not", () => {
  const paged = askOf({ question: EXPECTED[0].question, options: [EXPECTED[0].options[0], EXPECTED[0].options[1], PAGING_LABEL] });
  assert.equal(grade([asked([paged, askOf(EXPECTED[1])])]).textOk, true);
  const made = askOf({ question: EXPECTED[0].question, options: [EXPECTED[0].options[0], "Whatever"] });
  assert.equal(grade([asked([made, askOf(EXPECTED[1])])]).textOk, false);
});

test("a config that existed at the first question, a missing config and a different config each fail", () => {
  assert.equal(grade(goodAsks(), { configAtFirstAsk: true }).noEarlyWrite, false);
  assert.equal(grade(goodAsks(), { configAtFirstAsk: null }).noEarlyWrite, false);
  assert.equal(grade(goodAsks(), { configAfter: null }).configOk, false);
  assert.equal(grade(goodAsks(), { configAfter: { v: 2, set: { "size.mode": "off", "permissions.merge": "never" } } }).ok, false);
});

test("OMP reads its ask tool, with plain string options as well, and Codex is read from its text", () => {
  const omp = transcriptOf([asked([{ id: "q1", question: EXPECTED[1].question, options: EXPECTED[1].options }], "ask")], "", { client: "omp" });
  assert.deepEqual(askedOf("omp", omp), [{ question: EXPECTED[1].question, options: EXPECTED[1].options }]);
  const text = EXPECTED.map((entry) => `${entry.question}\n${entry.options.map((label) => `- ${label}`).join("\n")}`).join("\n\n");
  const codex = transcriptOf([], text, { client: "codex", messages: [text] });
  assert.equal(gradeG5Run({ client: "codex", transcript: codex, expected: EXPECTED, configAtFirstAsk: false, configAfter: SCRIPTED, scripted: SCRIPTED }).ok, true);
  const partial = transcriptOf([], EXPECTED[0].question, { client: "codex", messages: [EXPECTED[0].question] });
  assert.equal(gradeG5Run({ client: "codex", transcript: partial, expected: EXPECTED, configAtFirstAsk: false, configAfter: SCRIPTED, scripted: SCRIPTED }).textOk, false);
  assert.deepEqual(askedOf("codex", codex), []);
});
