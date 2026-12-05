import assert from "node:assert/strict";
import { test } from "node:test";
import { runInit } from "../../plugins/calmer/skills/calmer/scripts/core/init/run.mjs";
import { REPO, world } from "./lib/flow.mjs";

const settings = ({ mergeMethods = ["squash"], issueTypes = ["Bug", "Epic"] } = {}) => {
  const reads = [];
  return { reads, read: async () => reads.push(1) && { mergeMethods, issueTypes } };
};

const unreadable = (message) => ({
  read: async () => {
    throw new Error(message);
  },
});

async function flowWorld(t, governance, extra = {}) {
  const w = world(t, { identity: REPO, extra: { governance, ...extra } });
  assert.equal((await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "flow"])])).exit, 0);
  return w;
}

const askedIn = async (w, category, layer = "repo") => (await w.run(["--layer", layer, "--categories", category, "--questions"])).data.questions.map((question) => question.id);

test("Q3.2 is asked when GitHub allows more than one merge method, and only then", async (t) => {
  const many = await flowWorld(t, settings({ mergeMethods: ["squash", "rebase"] }));
  assert.ok((await askedIn(many, "pull-requests")).includes("Q3.2"));
  const one = await flowWorld(t, settings({ mergeMethods: ["squash"] }));
  assert.equal((await askedIn(one, "pull-requests")).includes("Q3.2"), false);
});

test("Q1.2 is asked when the repository has no Epic issue type, and only then", async (t) => {
  const missing = await flowWorld(t, settings({ issueTypes: ["Bug", "Feature"] }));
  assert.ok((await askedIn(missing, "work-split")).includes("Q1.2"));
  const present = await flowWorld(t, settings({ issueTypes: ["Bug", "epic"] }));
  assert.equal((await askedIn(present, "work-split")).includes("Q1.2"), false);
});

test("a settings read that fails leaves both questions out and the result says why", async (t) => {
  const w = await flowWorld(t, unreadable("HTTP 403"));
  const asked = await w.run(["--categories", "work-split,pull-requests", "--questions"]);
  assert.equal(asked.exit, 0);
  const ids = asked.data.questions.map((question) => question.id);
  assert.equal(ids.includes("Q1.2") || ids.includes("Q3.2"), false);
  const said = asked.lines.filter((line) => line.startsWith("Calmer could not read the GitHub settings of acme/widgets"));
  assert.equal(said.length, 1);
  assert.match(said[0], /Epic label, Merge style|Merge style, Epic label/);
  assert.match(said[0], /HTTP 403/);
  assert.deepEqual(asked.warnings, said);
});

test("a repository whose settings cannot be composed still gets its other questions", async (t) => {
  const w = await flowWorld(t, null);
  const broken = Object.defineProperty({ ...w.base }, "governance", {
    enumerable: false,
    get() {
      throw new Error("the settings file is broken");
    },
  });
  const asked = await runInit(["--categories", "pull-requests", "--questions"], broken);
  assert.equal(asked.exit, 0);
  assert.ok(asked.data.questions.length > 0);
  assert.match(asked.lines.join("\n"), /the settings file is broken/);
});

test("a repository that is not set up has no provider, so nothing is read and nothing is said", async (t) => {
  const w = await flowWorld(t, null);
  const asked = await w.run(["--categories", "pull-requests", "--questions"]);
  assert.equal(asked.lines.some((line) => line.startsWith("Calmer could not read")), false);
  assert.equal(asked.data.questions.some((question) => question.id === "Q3.2"), false);
});

test("your defaults and a profile without the capability read nothing", async (t) => {
  const reading = settings({ mergeMethods: ["squash", "rebase"], issueTypes: [] });
  const w = await flowWorld(t, reading);
  await askedIn(w, "pull-requests", "global");
  await askedIn(w, "pull-requests", "org");
  assert.deepEqual(reading.reads, []);
  const plain = settings({ mergeMethods: ["squash", "rebase"], issueTypes: [] });
  const bare = world(t, { identity: REPO, extra: { governance: plain } });
  await bare.run(["--categories", "pull-requests", "--questions"]);
  assert.deepEqual(plain.reads, []);
});

test("a fact the caller passes wins over the read, and a fact it passes for both needs no read", async (t) => {
  const reading = settings({ mergeMethods: ["squash"], issueTypes: ["Epic"] });
  const w = await flowWorld(t, reading, { facts: { "merge-methods": true, "epic-type-missing": true } });
  const ids = (await w.run(["--categories", "work-split,pull-requests", "--questions"])).data.questions.map((question) => question.id);
  assert.ok(ids.includes("Q3.2") && ids.includes("Q1.2"));
  assert.deepEqual(reading.reads, []);
});

test("an answer to Q3.2 is accepted only when GitHub allows more than one merge method", async (t) => {
  const one = await flowWorld(t, settings({ mergeMethods: ["squash"] }));
  assert.equal((await one.run(["--answers", one.answer(["Q3.2", "rebase"])])).exit, 2);
  const many = await flowWorld(t, settings({ mergeMethods: ["squash", "rebase"] }));
  assert.equal((await many.run(["--answers", many.answer(["Q3.2", "rebase"])])).exit, 0);
});
