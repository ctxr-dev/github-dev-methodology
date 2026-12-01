import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadSignatures, userTexts, validateRows } from "../../plugins/calmer/skills/calmer/scripts/core/drift/contracts.mjs";
import { createProbes } from "../../plugins/calmer/skills/calmer/scripts/providers/github/contracts/probes.mjs";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";
import { UPSTREAM, upstreamWorld } from "./lib/upstream-world.mjs";

const CONTRACTS = join(SKILL_DIR, "scripts", "providers", "github", "contracts");
const rowsOf = (name) => JSON.parse(readFileSync(join(CONTRACTS, name), "utf8")).rows;
const ROWS = rowsOf("contribute.json");
const ISSUE = { number: 1, id: 1, html_url: `https://github.com/${UPSTREAM}/issues/1`, title: "first report", body: "text", state: "open", created_at: "2026-01-01T00:00:00Z", creator: "bob" };
const BANNED = /\b(?:probe|contract|surface|payload|hook|schema|mutation|introspection|signature|drift|json|graphql|sha|stderr|exit code)s?\b/i;

function probesOf(world) {
  const signatures = loadSignatures(join(SKILL_DIR, "assets", "contracts"));
  return createProbes({ rows: ROWS, transport: world.transport, skillDir: SKILL_DIR, signatures, known: [] });
}

const seeded = (t, extra = {}) => upstreamWorld(t, { contrib: { issues: { [UPSTREAM]: [ISSUE] }, numbers: { [UPSTREAM]: 1 }, ...extra } });
const resultsOf = async (world) => Object.fromEntries(await Promise.all(probesOf(world).map(async (probe) => [probe.row.id, await probe.run()])));

test("the contribute rows pass the row check, files included, and take no id of the other GitHub rows", () => {
  assert.deepEqual(validateRows(ROWS, { root: REPO_ROOT }), []);
  const taken = new Set(rowsOf("github.json").map((row) => row.id));
  assert.deepEqual(ROWS.filter((row) => taken.has(row.id)), []);
  assert.deepEqual(ROWS.map((row) => row.id), ["github.contribute-repository", "github.contribute-issue"]);
});

test("the contribute rows are plain reads of the Calmer repository that run at doctor level and name the adapter", () => {
  for (const row of ROWS) {
    assert.deepEqual([row.surface, row.kind, row.tier, row.lock], ["github", "rest", "doctor", false], row.id);
    assert.ok(row.rest.path.startsWith(`repos/${UPSTREAM}`), row.id);
    assert.deepEqual(row.files, ["plugins/calmer/skills/calmer/scripts/providers/github/upstream.mjs"], row.id);
  }
});

test("every user-visible text of the contribute rows is a sentence that names no internal word", () => {
  for (const text of userTexts(ROWS)) {
    assert.match(text, /^[A-Z].*[.]$/, text);
    assert.ok(!BANNED.test(text), text);
  }
});

test("both checks pass against an upstream that answers as GitHub does, with two reads and no write", async (t) => {
  const world = seeded(t);
  assert.deepEqual(await resultsOf(world), { "github.contribute-repository": { status: "ok" }, "github.contribute-issue": { status: "ok" } });
  assert.deepEqual(world.fake.calls().map((entry) => `${entry.method} ${entry.path}`).sort(), [`GET /repos/${UPSTREAM}`, `GET /repos/${UPSTREAM}/issues/1`]);
});

test("a repository page that lost a field, or names another project, is broken", async (t) => {
  for (const [lost, expected] of [[{ default_branch: undefined }, "default_branch differs"], [{ fork: undefined }, "fork differs"], [{ full_name: "other/calmer" }, "full_name differs"]]) {
    const world = seeded(t);
    const page = (await world.fake.world()).repos[UPSTREAM];
    const body = { full_name: UPSTREAM, default_branch: page.default_branch, fork: false, ...lost };
    await world.fake.inject({ kind: "status", status: 200, body, when: { path: `/repos/${UPSTREAM}` }, times: 1 });
    const found = (await resultsOf(world))["github.contribute-repository"];
    assert.equal(found.status, "broken", expected);
    assert.match(found.detail, new RegExp(expected));
  }
});

test("a report that lost a part Calmer reads back is broken, and a report with no body is not", async (t) => {
  const lost = seeded(t);
  await lost.fake.inject({ kind: "status", status: 200, body: { number: 1, body: "x", state: "open", html_url: "u" }, when: { path: `/repos/${UPSTREAM}/issues/1` }, times: 1 });
  const broken = (await resultsOf(lost))["github.contribute-issue"];
  assert.equal(broken.status, "broken");
  assert.match(broken.detail, /title differs/);
  const empty = seeded(t);
  await empty.fake.inject({ kind: "status", status: 200, body: { number: 1, title: "t", body: null, state: "open", html_url: "u" }, when: { path: `/repos/${UPSTREAM}/issues/1` }, times: 1 });
  assert.deepEqual((await resultsOf(empty))["github.contribute-issue"], { status: "ok" });
});

test("a project that is not public yet is not checked and is never reported as changed", async (t) => {
  const world = seeded(t);
  await world.fake.update((state) => { delete state.repos[UPSTREAM]; });
  const results = await resultsOf(world);
  for (const id of Object.keys(results)) assert.equal(results[id].status, "unknown", id);
});
