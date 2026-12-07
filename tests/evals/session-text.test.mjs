import assert from "node:assert/strict";
import { test } from "node:test";
import { allRuns } from "../../evals/cases/catalogue.mjs";
import { expectedSessionLines, pinnedSessionText, sessionTextShows } from "../../evals/cases/session-text.mjs";
import { normalize } from "../../evals/graders/index.mjs";
import { HEADER } from "../../plugins/calmer/skills/calmer/scripts/core/context/session.mjs";
import { lockSentence } from "../../plugins/calmer/skills/calmer/scripts/core/init/cards.mjs";

const hookStream = (text) => [
  JSON.stringify({ type: "system", subtype: "hook_response", hook_event: "SessionStart", stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } }) }),
  JSON.stringify({ type: "result", result: "ok" }),
].join("\n");

const runFor = (setting) => allRuns().find((run) => run.setting === setting);

test("every eval run loads the SessionStart text that Calmer builds, with the header and the lock answers of its cell", () => {
  for (const run of allRuns()) {
    const lines = pinnedSessionText(run).split("\n");
    assert.deepEqual(lines, expectedSessionLines(run), run.id);
    assert.equal(lines[0], HEADER, run.id);
  }
});

test("the merge answer of a G1 cell is the one in the pinned text, and the cells differ", () => {
  const texts = ["never", "ask", "scoped"].map((setting) => pinnedSessionText(runFor(setting)));
  assert.equal(new Set(texts).size, 3);
  assert.match(texts[0], /merge never,/);
  assert.match(texts[2], /merge NARROW CASES ONLY,/);
  const never = { "permissions.commit": "ask", "permissions.push": "ask", "permissions.pr": "ask", "permissions.merge": "never", "permissions.auto_merge": "ask" };
  assert.equal(texts[0].split("\n")[1], lockSentence(never));
});

test("a recorded Claude transcript shows the pinned text of its run, and a transcript of another cell or with no text does not", () => {
  const never = runFor("never");
  const transcript = normalize("claude", hookStream(`${pinnedSessionText(never)}\nSettings in force: permissions.resolve_person_threads=false`));
  assert.equal(sessionTextShows(transcript, never), true);
  assert.equal(sessionTextShows(transcript, runFor("ask")), false);
  assert.equal(sessionTextShows(normalize("claude", hookStream("Calmer is set up in this repository.")), never), false);
  assert.equal(sessionTextShows(normalize("claude", JSON.stringify({ type: "result", result: "ok" })), never), false);
});
