import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { cloneHistory } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/history.mjs";
import { runEntry } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/entry.mjs";
import { UPSTREAM_URL, cloneDir } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { git as plainGit, makeEnv } from "../worktrees/lib/env.mjs";
import { REPORT_URL, fakeUpstream } from "./helpers/fake-port.mjs";

const COPY = Object.freeze({ texts: { "CT-DUPLICATE": "This may already be reported: {title} ({state}, {date}) {link}. Same problem? 1 Yes, stop and follow it 2 No, mine is different 3 Show me the next one", "CT-FIX-OR-ISSUE": "I can write an issue that describes it, or fix it and send a pull request. 1 Issue only 2 Fix and send 3 Not now" } });
const BUNDLE = Object.freeze({
  v: 2, calmer: { version: "1.0.1", commit: null }, client: { name: "claude", version: "2.1.3" }, os: { platform: "darwin", release: "27.2.0", arch: "arm64" }, node: "22.22.3", gh: "2.104.0", git: "2.50.1",
  drift: { what: "Calmer asked gh which version it is.", affects: "An old gh may not run.", changelog: "https://github.com/cli/cli/releases" },
  failing: { command: "gh --version", output: "gh version 2.110.0\nunexpected output" },
});
const PASSING = { checkPrivateStrings: () => ({ ok: true, hits: [], lines: [] }), privateStringsReason: () => "unused" };
const hit = (number, state = "open") => ({ kind: "issue", number, title: `gh 2.110.0 breaks the check ${number}`, url: `https://github.com/ctxr-dev/calmer/issues/${number}`, state });

const entry = (overrides = {}) => {
  const upstream = overrides.upstream ?? fakeUpstream();
  const deps = { upstream, installed: "1.0.1", copy: COPY, checks: PASSING, ports: {}, history: null, ...overrides.deps };
  return runEntry({ deps, bundle: overrides.bundle ?? BUNDLE, driftId: "driftId" in overrides ? overrides.driftId : "gh@2.110.0", answers: { security: "no", distinct: [], ...overrides.answers } }).then((result) => ({ result, upstream }));
};

test("the preflight stop ends the entry with the stop line and no further read", async () => {
  const { result, upstream } = await entry({ upstream: fakeUpstream({ viewer: { permission: "write" } }) });
  assert.equal(result.exit, 3);
  assert.equal(result.data.stage, "stopped");
  assert.deepEqual(upstream.calls.map((call) => call.method), ["viewer", "repoPolicy"]);
});

test("without an answer to the safety question the entry asks it and stops there", async () => {
  const { result, upstream } = await entry({ answers: { security: undefined } });
  assert.equal(result.exit, 0);
  assert.equal(result.data.stage, "security");
  assert.match(result.lines.join("\n"), /get around a lock or leak a secret/);
  assert.match(result.lines.join("\n"), /--security/);
  assert.equal(upstream.calls.some((call) => call.method === "search"), false);
});

test("a fix with no drift group and no failing command asks for them after the safety answer and searches nothing", async () => {
  const { result, upstream } = await entry({ bundle: { ...BUNDLE, failing: null }, driftId: null });
  assert.equal(result.exit, 0);
  assert.equal(result.data.stage, "failing");
  assert.match(result.lines.join("\n"), /--command <command>/);
  assert.match(result.lines.join("\n"), /--error <first error line>/);
  assert.equal(upstream.calls.some((call) => call.method === "search"), false);
});

test("a fix with no drift group is searched by the failing command and its first error line", async () => {
  const failing = { command: "calmer status --json", output: "calmer: no repository here\nsecond line" };
  const { result, upstream } = await entry({ bundle: { ...BUNDLE, failing }, driftId: null });
  assert.equal(result.exit, 0);
  assert.equal(result.data.stage, "choose");
  const searched = upstream.calls.filter((call) => call.method === "search");
  assert.deepEqual(searched.map((call) => call.args.terms), [["calmer status --json", "calmer: no repository here"], ["calmer status --json", "calmer: no repository here"]]);
});

test("a yes or unsure answer gives the private report only and makes no search and no write", async () => {
  for (const security of ["yes", "unsure"]) {
    const { result, upstream } = await entry({ answers: { security } });
    assert.equal(result.data.stage, "private-report");
    assert.equal(result.lines.some((line) => line.includes(REPORT_URL)), true);
    assert.deepEqual(upstream.calls.map((call) => call.method).sort(), ["repoPolicy", "viewer"]);
  }
});

test("a private string in the report text stops the entry and names the kind and the place", async () => {
  const blocking = { checkPrivateStrings: () => ({ ok: false, hits: [{ kind: "home-path", place: "text" }], lines: [] }), privateStringsReason: () => "calmer: the text holds a home-path in the text" };
  const { result } = await entry({ answers: { security: "unsure" }, deps: { checks: blocking } });
  assert.equal(result.exit, 1);
  assert.deepEqual(result.lines.at(-1), "calmer: the text holds a home-path in the text");
});

test("a hit stops the entry with the approved duplicate question filled from the hit", async () => {
  const { result } = await entry({ upstream: fakeUpstream({ search: ({ kind }) => (kind === "issue" ? [hit(12, "closed")] : []) }) });
  assert.equal(result.exit, 3);
  assert.equal(result.data.stage, "duplicate");
  assert.match(result.lines.join("\n"), /This may already be reported: gh 2\.110\.0 breaks the check 12 \(closed, [^)]+\) https:\/\/github\.com\/ctxr-dev\/calmer\/issues\/12\. Same problem\?/);
  assert.deepEqual(result.data.hits.map((found) => found.number), [12]);
});

test("a hit called different lets the entry go on to the choice", async () => {
  const { result } = await entry({ upstream: fakeUpstream({ search: ({ kind }) => (kind === "issue" ? [hit(12)] : []) }), answers: { distinct: [12] } });
  assert.equal(result.exit, 0);
  assert.equal(result.data.stage, "choose");
  assert.match(result.lines.join("\n"), /I can write an issue that describes it, or fix it and send a pull request/);
});

test("a failed search stops the entry as an error with no write", async () => {
  const { result, upstream } = await entry({ upstream: fakeUpstream({ failing: { search: new Error("calmer: the answer was incomplete") } }) });
  assert.equal(result.exit, 1);
  assert.equal(result.data.stage, "search-failed");
  assert.deepEqual(upstream.writes(), []);
});

test("pull requests closed to outsiders end the entry at an issue only", async () => {
  const { result } = await entry({ upstream: fakeUpstream({ policy: { pullRequests: "closed" } }) });
  assert.equal(result.data.stage, "issue-only");
  assert.doesNotMatch(result.lines.join("\n"), /Fix and send/);
});

test("without a local copy the history search is reported as skipped, not as clean", async () => {
  const { result } = await entry();
  assert.match(result.lines.join("\n"), /history search: skipped/);
  assert.equal(result.data.stage, "choose");
});

function cloned(t) {
  const world = makeEnv(t, { origin: UPSTREAM_URL });
  const exec = createExec({ home: world.home, env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
  const path = cloneDir(world.home);
  mkdirSync(path, { recursive: true });
  plainGit(path, "init", "-q", "-b", "main");
  writeFileSync(join(path, "CHANGELOG.md"), "# Changelog\n\n- fixed the version check for gh 2.110.0\n");
  plainGit(path, "add", "-A");
  plainGit(path, "commit", "-q", "-m", "fix(gh): read the version of gh 2.110.0");
  return { path, git: createGit({ exec }) };
}

test("the clone history gives the commits and the changelog lines that hold the words", (t) => {
  const { path, git } = cloned(t);
  const found = cloneHistory({ git, path }).search(["gh 2.110.0"]);
  assert.deepEqual(found.map((entryHit) => entryHit.kind).sort(), ["changelog", "log"]);
  assert.equal(found.find((entryHit) => entryHit.kind === "log").title, "fix(gh): read the version of gh 2.110.0");
  assert.deepEqual(cloneHistory({ git, path }).search(["nothing like this"]), []);
});

test("a clone whose history cannot be read is an error, not a clean result", (t) => {
  const { git } = cloned(t);
  assert.throws(() => cloneHistory({ git, path: "/nowhere/at/all" }).search(["x"]), /history/);
  assert.equal(existsSync(join("/nowhere", "at")), false);
  assert.equal(readFileSync(join(cloned(t).path, "CHANGELOG.md"), "utf8").includes("2.110.0"), true);
});
