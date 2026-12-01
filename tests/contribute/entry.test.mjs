import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_HITS, findDuplicates, searchTerms } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/duplicates.mjs";
import { buildPrivateReport, privateReportText } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/private-report.mjs";
import { runPreflight } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/preflight.mjs";
import { REPORT_URL, fakeUpstream } from "./helpers/fake-port.mjs";

const BUNDLE = Object.freeze({
  v: 2,
  calmer: { version: "1.0.1", commit: null },
  client: { name: "claude", version: "2.1.3" },
  os: { platform: "darwin", release: "27.2.0", arch: "arm64" },
  node: "22.22.3", gh: "2.104.0", git: "2.50.1",
  drift: { what: "Calmer asked gh which version it is.", affects: "An old gh may not run.", changelog: "https://github.com/cli/cli/releases" },
  failing: { command: "gh --version", output: "gh version 2.110.0\nunexpected output" },
});

const hit = (kind, number, state = "open") => ({ kind, number, title: `${kind} ${number}`, url: `https://github.com/ctxr-dev/calmer/${kind === "issue" ? "issues" : "pull"}/${number}`, state });

test("a read user with open pull requests may fix or file an issue and the preflight makes no write", async () => {
  const upstream = fakeUpstream();
  const result = await runPreflight({ upstream, installed: "1.0.1" });
  assert.deepEqual({ stop: result.stop, mode: result.mode }, { stop: null, mode: "fix" });
  assert.deepEqual(upstream.writes(), []);
  assert.deepEqual(upstream.calls.map((call) => call.method).sort(), ["repoPolicy", "viewer"]);
  assert.match(result.lines.join("\n"), /alice/);
});

test("a newer release stops the flow with update first", async () => {
  const result = await runPreflight({ upstream: fakeUpstream({ policy: { latestRelease: "v1.1.0" } }), installed: "1.0.1" });
  assert.equal(result.stop, "update");
  assert.match(result.lines.join("\n"), /Update Calmer first/);
});

test("the same or an older latest release does not stop the flow", async () => {
  for (const latestRelease of ["v1.0.1", "1.0.0", null]) assert.equal((await runPreflight({ upstream: fakeUpstream({ policy: { latestRelease } }), installed: "1.0.1" })).stop, null);
});

test("a user with write access is sent to calmer work and nothing is written", async () => {
  const upstream = fakeUpstream({ viewer: { permission: "write" }, policy: { permission: "write" } });
  const result = await runPreflight({ upstream, installed: "1.0.1" });
  assert.equal(result.stop, "write");
  assert.match(result.lines.join("\n"), /calmer work/);
  assert.deepEqual(upstream.writes(), []);
});

test("pull requests closed to outsiders narrow the flow to an issue only", async () => {
  const result = await runPreflight({ upstream: fakeUpstream({ policy: { pullRequests: "closed" } }), installed: "1.0.1" });
  assert.deepEqual({ stop: result.stop, mode: result.mode }, { stop: null, mode: "issue" });
});

test("pull requests and issues both closed stop the flow and say so", async () => {
  const result = await runPreflight({ upstream: fakeUpstream({ policy: { pullRequests: "closed", issues: "closed" } }), installed: "1.0.1" });
  assert.equal(result.stop, "closed");
  assert.match(result.lines.join("\n"), /neither|no pull requests and no issues/);
});

test("the search words are the group id, the command and the first error line, once each", () => {
  assert.deepEqual(searchTerms({ bundle: BUNDLE, driftId: "gh@2.110.0" }), ["gh@2.110.0", "gh --version", "gh version 2.110.0"]);
  assert.deepEqual(searchTerms({ bundle: { ...BUNDLE, failing: null }, driftId: null }), []);
});

test("the duplicate check reads issues and pull requests and shows at most five hits", async () => {
  const upstream = fakeUpstream({ search: ({ kind }) => Array.from({ length: 4 }, (_, index) => hit(kind, index + (kind === "issue" ? 1 : 100))) });
  const found = await findDuplicates({ upstream, terms: ["gh@2.110.0"] });
  assert.equal(found.ok, true);
  assert.equal(found.hits.length, MAX_HITS);
  assert.deepEqual(upstream.calls.map((call) => call.args.kind), ["issue", "pull"]);
  assert.deepEqual(upstream.writes(), []);
});

test("a hit the user called different is not shown again", async () => {
  const upstream = fakeUpstream({ search: ({ kind }) => (kind === "issue" ? [hit("issue", 3), hit("issue", 4)] : []) });
  const found = await findDuplicates({ upstream, terms: ["x"], distinct: [3] });
  assert.deepEqual(found.hits.map((entry) => entry.number), [4]);
});

test("a failed search stops the flow and no hit is trusted", async () => {
  const upstream = fakeUpstream({ failing: { search: new Error("calmer: the search answer was incomplete") } });
  const found = await findDuplicates({ upstream, terms: ["x"] });
  assert.deepEqual({ ok: found.ok }, { ok: false });
  assert.match(found.reason, /incomplete/);
  assert.deepEqual(upstream.writes(), []);
});

test("no search words is not a clean result either", async () => {
  const found = await findDuplicates({ upstream: fakeUpstream(), terms: [] });
  assert.equal(found.ok, false);
  assert.match(found.reason, /no words/);
});

test("the history of the clone is searched for the same words and counts as a search", async () => {
  const seen = [];
  const history = { search: (terms) => { seen.push(terms); return [{ kind: "log", number: null, title: "fix(gh): handle 2.110", url: null, state: "merged" }]; } };
  const found = await findDuplicates({ upstream: fakeUpstream(), terms: ["gh@2.110.0"], history });
  assert.deepEqual(seen, [["gh@2.110.0"]]);
  assert.equal(found.hits[0].kind, "log");
  const broken = await findDuplicates({ upstream: fakeUpstream(), terms: ["x"], history: { search: () => { throw new Error("calmer: git could not read the log"); } } });
  assert.equal(broken.ok, false);
});

test("the private report text is built from the bundle only", () => {
  const text = privateReportText({ bundle: BUNDLE });
  assert.match(text, /gh --version/);
  assert.match(text, /Calmer 1\.0\.1/);
  assert.equal(text.includes("acme"), false);
});

const passing = { checkPrivateStrings: () => ({ ok: true, hits: [], lines: [] }), privateStringsReason: () => "unused" };
const blocking = { checkPrivateStrings: () => ({ ok: false, hits: [{ kind: "home-path", place: "text" }], lines: [] }), privateStringsReason: () => "calmer: the text holds a home-path in the text" };

test("an unsure answer prints the private report address and the text and calls nothing", () => {
  const made = buildPrivateReport({ bundle: BUNDLE, policy: { reportUrl: REPORT_URL }, checks: passing, ports: {} });
  assert.equal(made.ok, true);
  assert.equal(made.lines[0].includes(REPORT_URL), true);
  assert.match(made.lines.join("\n"), /do not file it through the API/i);
  assert.match(made.lines.join("\n"), /gh --version/);
});

test("a hit in the report text stops the flow and names the kind and the place, not the string", () => {
  const made = buildPrivateReport({ bundle: BUNDLE, policy: { reportUrl: REPORT_URL }, checks: blocking, ports: {} });
  assert.equal(made.ok, false);
  assert.deepEqual(made.lines, ["calmer: the text holds a home-path in the text"]);
});
