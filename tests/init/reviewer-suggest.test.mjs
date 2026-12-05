import assert from "node:assert/strict";
import { test } from "node:test";
import { REPO, world } from "./lib/flow.mjs";

const SETTINGS = { mergeMethods: ["squash"], issueTypes: ["Bug", "Epic"] };

const history = (people) => {
  const reads = [];
  return { reads, read: async () => SETTINGS, recentReviewers: async () => reads.push(1) && people };
};

const failing = (message) => ({
  read: async () => SETTINGS,
  recentReviewers: async () => {
    throw new Error(message);
  },
});

async function flowWorld(t, governance, layer = "repo") {
  const w = world(t, { identity: REPO, extra: { governance } });
  assert.equal((await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "flow"])])).exit, 0);
  return { w, layer };
}

const askReviewers = ({ w, layer }) => w.run(["--layer", layer, "--categories", "review", "--questions"]);

test("Q4.2 is preceded by one line per person who reviewed 3 or more of the last 30 pull requests", async (t) => {
  const asked = await askReviewers(await flowWorld(t, history([{ login: "dana", reviewed: 9 }, { login: "lee", reviewed: 3 }, { login: "amy", reviewed: 2 }])));
  const notes = asked.data.notes.filter((entry) => entry.id === "Q4.2-LINE");
  assert.deepEqual(notes.map((note) => [note.before, note.text]), [["Q4.2", "dana reviewed 9 of your last 30 pull requests."], ["Q4.2", "lee reviewed 3 of your last 30 pull requests."]]);
  const at = asked.lines.indexOf("dana reviewed 9 of your last 30 pull requests.");
  assert.ok(at >= 0 && asked.lines[at + 1] === "lee reviewed 3 of your last 30 pull requests.");
  assert.match(asked.lines[at + 2], /^Q4\.2 /);
  assert.equal(asked.lines.some((line) => line.startsWith("amy reviewed")), false);
});

test("nobody reviewed 3 pull requests: Q4.2 has no suggestion line", async (t) => {
  const asked = await askReviewers(await flowWorld(t, history([{ login: "amy", reviewed: 2 }])));
  assert.equal(asked.data.notes.some((entry) => entry.id === "Q4.2-LINE"), false);
  assert.ok(asked.data.questions.some((question) => question.id === "Q4.2"));
});

test("the history is read once, and only when the review questions are asked", async (t) => {
  const governance = history([{ login: "dana", reviewed: 4 }]);
  const { w } = await flowWorld(t, governance);
  await w.run(["--layer", "repo", "--categories", "work-split", "--questions"]);
  await w.run(["--layer", "repo"]);
  assert.equal(governance.reads.length, 0);
  await w.run(["--layer", "repo", "--categories", "review", "--questions"]);
  assert.equal(governance.reads.length, 1);
});

test("the global layer and a host without the history read nothing and print no suggestion", async (t) => {
  const governance = history([{ login: "dana", reviewed: 4 }]);
  const global = await flowWorld(t, governance);
  await global.w.run(["--layer", "global", "--categories", "review", "--questions"]);
  assert.equal(governance.reads.length, 0);
  const bare = await askReviewers(await flowWorld(t, { read: async () => SETTINGS }));
  assert.equal(bare.exit, 0);
  assert.equal(bare.data.notes.some((entry) => entry.id === "Q4.2-LINE"), false);
});

test("a history read that fails leaves the suggestion out, keeps Q4.2 and says why once", async (t) => {
  const asked = await askReviewers(await flowWorld(t, failing("HTTP 502")));
  assert.equal(asked.exit, 0);
  assert.ok(asked.data.questions.some((question) => question.id === "Q4.2"));
  const said = asked.lines.filter((line) => line.startsWith("Calmer could not read the recent pull requests of acme/widgets"));
  assert.equal(said.length, 1);
  assert.match(said[0], /HTTP 502/);
  assert.match(said[0], /suggests no reviewers/);
  assert.deepEqual(asked.warnings, said);
});
