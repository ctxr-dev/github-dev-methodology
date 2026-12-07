import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REF_KINDS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { REF_SPECS, refUrlProblems, runProviderContract, snapshotProblems } from "./lib/provider-contract.mjs";
import { REPO_ROOT } from "./lib/tmp.mjs";

const read = JSON.parse(readFileSync(join(REPO_ROOT, "tests/fixtures/contracts/snapshot.json"), "utf8"));
const ref = { id: read.id };
const providerOf = (snapshot) => createFakeProvider({ snapshots: { [read.id]: snapshot } });
const withRefUrl = (refUrl) => {
  const provider = createFakeProvider();
  provider.changeHost.refUrl = refUrl;
  return provider;
};

test("a fake that answers the frozen snapshot fixture and links of every kind passes both contract reads", async () => {
  assert.deepEqual(await snapshotProblems(providerOf(read), ref), []);
  assert.deepEqual(await refUrlProblems(createFakeProvider()), []);
});

test("a fake whose snapshot has a decision outside the neutral enum fails the snapshot read", async () => {
  const problems = await snapshotProblems(providerOf({ ...read, decision: "APPROVED" }), ref);
  assert.deepEqual(problems, ["snapshot.decision must be one of approved, changes_requested, review_required, none"]);
});

test("an out-of-enum word deeper in the snapshot fails the read too: a review state, a merge state and a check result", async () => {
  const reviews = read.reviews.map((review) => ({ ...review, state: "APPROVED" }));
  const checks = read.checks.map((check) => ({ ...check, result: "SUCCESS" }));
  const text = (await snapshotProblems(providerOf({ ...read, reviews, checks, mergeState: "CLEAN" }), ref)).join("\n");
  assert.match(text, /snapshot\.reviews\[0\]\.state must be one of approved, changes_requested/);
  assert.match(text, /snapshot\.mergeState must be one of clean, blocked/);
  assert.match(text, /snapshot\.checks\[0\]\.result must be null or one of success, failure/);
});

test("a snapshot that lacks a neutral key fails the read", async () => {
  const { headSha, ...without } = read;
  assert.deepEqual(await snapshotProblems(providerOf(without), ref), ["headSha is missing"]);
});

test("the specs that the suite builds links from cover exactly the kinds that the port names", () => {
  assert.deepEqual(Object.keys(REF_SPECS).sort(), [...REF_KINDS].sort());
  for (const kind of REF_KINDS) assert.equal(REF_SPECS[kind].kind, kind);
});

test("a refUrl that answers a link that is not https fails for every kind", async () => {
  const problems = await refUrlProblems(withRefUrl(async ({ kind }) => `http://fake.example/${kind}`));
  assert.equal(problems.filter((problem) => problem.includes("must be an https link")).length, REF_KINDS.length);
});

test("a refUrl whose link names nothing of its subject fails", async () => {
  const problems = await refUrlProblems(withRefUrl(async () => "https://fake.example/elsewhere"));
  assert.match(problems.join("\n"), /refUrl of kind pr must be an https link that names 7/);
  assert.match(problems.join("\n"), /refUrl of kind commit must be an https link that names 0123456789abcdef/);
});

test("a refUrl that builds a link for a kind outside the port fails", async () => {
  const lenient = async ({ kind, number, sha }) => `https://fake.example/${kind}/${number ?? sha}`;
  assert.deepEqual(await refUrlProblems(withRefUrl(lenient)), ["refUrl must refuse a kind that the port does not name with a TypeError"]);
});

test("a refUrl that refuses a kind with an error that is not a TypeError fails", async () => {
  const stubborn = async (spec) => {
    if (!REF_KINDS.includes(spec.kind)) throw new Error("no");
    return `https://fake.example/${spec.kind}/${spec.number ?? spec.sha}`;
  };
  assert.deepEqual(await refUrlProblems(withRefUrl(stubborn)), ["refUrl must refuse a kind that the port does not name with a TypeError"]);
});

const unregistered = () => assert.fail("a suite was registered for a caller without a usable reference");

test("a caller that omits the reference is refused before any test is registered, and names the suite", () => {
  assert.throws(() => runProviderContract("omitting suite", () => createFakeProvider(), { register: unregistered }), { name: "TypeError", message: /omitting suite: runProviderContract needs a ref/ });
  assert.throws(() => runProviderContract("empty suite", () => createFakeProvider(), { register: unregistered }), TypeError);
});

test("a caller whose reference has no id is refused", () => {
  assert.throws(() => runProviderContract("idless suite", () => createFakeProvider(), { ref: {}, register: unregistered }), TypeError);
  assert.throws(() => runProviderContract("numeric suite", () => createFakeProvider(), { ref: { id: 7 }, register: unregistered }), TypeError);
});
