import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/request-layer.mjs";
import { FIXTURES_DIR, REPO_ROOT, TRANSPORT_FILE, tmpDir } from "./lib/paths.mjs";

const CHECK_NAME = "request-layer changelog record covers the API version";
const RECORD = "tests/fixtures/request/changelog-reread.json";
const TRANSPORT = "plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";

const changelogCheck = () => checks.find((check) => check.name === CHECK_NAME);
const realRecord = () => JSON.parse(readFileSync(join(FIXTURES_DIR, "changelog-reread.json"), "utf8"));

function rootWith(t, record) {
  const root = tmpDir(t);
  mkdirSync(dirname(join(root, TRANSPORT)), { recursive: true });
  copyFileSync(TRANSPORT_FILE, join(root, TRANSPORT));
  if (record !== undefined) {
    mkdirSync(dirname(join(root, RECORD)), { recursive: true });
    writeFileSync(join(root, RECORD), typeof record === "string" ? record : JSON.stringify(record));
  }
  return root;
}

test("the real tree carries a changelog record that satisfies the release check", async () => {
  assert.ok(changelogCheck(), "the release check is registered");
  assert.deepEqual(await changelogCheck().run(REPO_ROOT), []);
});

test("without the wave-0 changelog record the release check fails and names the path", async (t) => {
  const problems = await changelogCheck().run(rootWith(t));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /tests\/fixtures\/request\/changelog-reread\.json is missing/);
});

test("a record that is not JSON fails", async (t) => {
  const problems = await changelogCheck().run(rootWith(t, "{not json"));
  assert.match(problems[0], /is not valid JSON/);
});

test("a record for another API version than the transport sends fails and names both", async (t) => {
  const problems = await changelogCheck().run(rootWith(t, { ...realRecord(), apiVersion: "2025-01-01" }));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /apiVersion is 2025-01-01/);
  assert.match(problems[0], /transport sends 2026-03-10/);
});

const BROKEN = [
  ["a record for another decision", (record) => { record.decision = "D080"; }, /decision/],
  ["no GraphQL source", (record) => { delete record.sources.graphql; }, /sources\.graphql is missing/],
  ["no REST source", (record) => { delete record.sources.rest; }, /sources\.rest is missing/],
  ["a source that starts after the API version date", (record) => { record.sources.rest.readFrom = "2026-03-11"; }, /sources\.rest\.readFrom .* starts after the API version date/],
  ["a source that ends before it starts", (record) => { record.sources.graphql.readThrough = "2026-03-09"; }, /sources\.graphql\.readThrough/],
  ["a source read past the day of the read", (record) => { record.sources.graphql.readThrough = "2027-01-01"; }, /sources\.graphql\.readThrough .* after readOn/],
  ["a read dated before the API version", (record) => { record.readOn = "2026-03-09"; }, /readOn/],
  ["a source that names nothing it read", (record) => { record.sources.rest.documents = []; }, /sources\.rest\.documents/],
  ["no finding of kind removed", (record) => { record.findings = record.findings.filter((finding) => finding.kind !== "removed"); }, /no finding of kind "removed"/],
  ["no finding of kind deprecated", (record) => { record.findings = record.findings.filter((finding) => finding.kind !== "deprecated"); }, /no finding of kind "deprecated"/],
  ["a finding without a Calmer verdict", (record) => { record.findings[0].calmer = " "; }, /findings\[0\]\.calmer is empty/],
  ["a finding of an unknown kind", (record) => { record.findings[0].kind = "fixed"; }, /findings\[0\]\.kind/],
  ["a finding of an unknown source", (record) => { record.findings[0].source = "soap"; }, /findings\[0\]\.source/],
];

for (const [name, mutate, expected] of BROKEN) {
  test(`the release check rejects ${name}`, async (t) => {
    const record = realRecord();
    mutate(record);
    const problems = await changelogCheck().run(rootWith(t, record));
    assert.ok(problems.some((line) => expected.test(line)), `${expected} not in ${JSON.stringify(problems)}`);
  });
}
