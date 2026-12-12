import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as merge from "../../plugins/calmer/skills/calmer/scripts/commands/merge.mjs";
import * as prCheck from "../../plugins/calmer/skills/calmer/scripts/commands/pr-check.mjs";
import * as stackStatus from "../../plugins/calmer/skills/calmer/scripts/commands/stack-status.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { DEFAULTS, prSettings } from "../../plugins/calmer/skills/calmer/scripts/core/size/settings.mjs";
import { REPO } from "../tools/classify-operations.mjs";
import { SHA, check, reviewer, snapshotOf } from "./transport-stub.mjs";
import { buildSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { contextOf, rawOf } from "../reviewers/lib/raw.mjs";

const identity = { host: "github.com", owner: "acme", repo: "widgets" };
const file = (path, additions, deletions = 0) => ({ path, additions, deletions });
const pullOf = (change = {}) => ({ title: "feat: add x", body: "", base: "main", labels: [], files: [file("a.mjs", 10)], filesComplete: true, commits: [{ sha: SHA, message: "feat: add x" }], commitsComplete: true, ...change });

function world({ config = {}, snapshot = {}, built = null, pull = {}, queue = [{ state: "merged" }], mergeError = null, exec } = {}) {
  const calls = [];
  const queued = [...queue];
  const changeHost = {
    snapshot: async (ref, options) => { calls.push(["snapshot", ref.number, options]); return { ...(built ?? snapshotOf(snapshot)), pull: pullOf(pull) }; },
    merge: async (ref, options) => { calls.push(["merge", ref.number, options]); if (mergeError !== null) throw mergeError; return { accepted: true }; },
    queue: async () => { calls.push(["queue"]); return queued.length > 1 ? queued.shift() : queued[0]; },
  };
  let clock = 0;
  const output = [];
  const ctx = { changeHost, identity, runtime: { config: (key) => config[key], now: () => clock, exec, cwd: process.cwd() }, sleep: async (ms) => { clock += ms; }, output: { line: async (text) => output.push(text) } };
  return { ctx, calls, output };
}

const refused = (reason) => Object.assign(new Error(`calmer: ${reason}`), { name: "MergeRefused", reason });

const ALL = ["claude", "omp", "codex"];

test("every command carries its meta and a usage and refuses missing, extra and unknown arguments with a usage exit", async () => {
  const commands = [
    [merge, true, { description: "merge one pull request that is ready, and print what the merge was based on", surfaces: ALL, needs: ["github"] }],
    [stackStatus, true, { description: "show the stack a pull request belongs to, without changing anything", surfaces: "none", needs: ["github"] }],
    [prCheck, false, { description: "check the size, the title and the disclosure of your change or of a pull request", surfaces: "none", needs: [] }],
  ];
  for (const [command, needsPull, expected] of commands) {
    assert.deepEqual([command.meta.description, command.meta.surfaces, command.meta.needs], [expected.description, expected.surfaces, expected.needs]);
    assert.equal(command.meta.summary, undefined);
    assert.match(command.meta.usage, /^calmer /);
    const bad = needsPull ? [[], ["1", "2"], ["1", "--nope"], ["not-a-pr"]] : [["1", "2"], ["--nope"], ["not-a-pr"]];
    for (const args of bad) assert.equal((await command.run(args, world().ctx)).exit, 2, `${command.meta.usage}: ${args.join(" ")}`);
  }
});

test("without a change host every command says so and makes no call", async () => {
  for (const command of [merge, stackStatus, prCheck]) {
    const result = await command.run(["7"], { identity, runtime: { config: () => undefined } });
    assert.equal(result.exit, 0);
    assert.match(result.lines[0], /no change host/);
  }
});

test("the settings reader returns the registry default for an unset key and the defaults equal the real registry rows", () => {
  assert.deepEqual(prSettings(() => undefined), { sizeMode: "warn", exclude: [], guide: "on", mergeStyle: "squash", release: "off", label: "hidden", trailer: "tool", mergePermission: "ask" });
  assert.equal(prSettings((key) => (key === "size.mode" ? "block" : undefined)).sizeMode, "block");
  assert.deepEqual(prSettings((key) => (key === "size.exclude" ? ["a", "", 7, "b"] : undefined)).exclude, ["a", "b"]);
  assert.deepEqual(prSettings((key) => (key === "size.exclude" ? "lock" : undefined)).exclude, []);
  const { rows } = loadRegistry(join(REPO, "plugins/calmer/skills/calmer/assets/registry"));
  for (const [key, value] of Object.entries(DEFAULTS)) assert.deepEqual(rows.get(key).default, value, key);
});

test("pr check on a pull request prints the size line, names the largest file and exits 0 in warn mode even when it is large", async () => {
  const { ctx } = world({ pull: { files: [file("big.mjs", 500), file("small.mjs", 5)] } });
  const result = await prCheck.run(["7"], ctx);
  assert.equal(result.exit, 0);
  assert.equal(result.lines[0], "size: 505 changed lines in 2 files");
  assert.match(result.lines.join("\n"), /largest files: big\.mjs \(500\), small\.mjs \(5\)/);
  assert.match(result.lines.join("\n"), /much larger than 400 lines or 20 files/);
  assert.equal(result.data.size.level, "loud");
});

test("pr check in block mode exits 3 above the limit and is quiet in off mode, and a declared exclusion is not counted", async () => {
  const big = { files: [file("big.mjs", 450)] };
  assert.equal((await prCheck.run(["7"], world({ config: { "size.mode": "block" }, pull: big }).ctx)).exit, 3);
  assert.deepEqual((await prCheck.run(["7"], world({ config: { "size.mode": "off" }, pull: big }).ctx)).lines, []);
  const lock = world({ config: { "size.mode": "block", "size.exclude": ["package-lock.json"] }, pull: { files: [file("package-lock.json", 9000), file("a.mjs", 4)] } });
  const result = await prCheck.run(["7"], lock.ctx);
  assert.deepEqual([result.exit, result.data.size.lines, result.data.size.excluded], [0, 4, 1]);
});

test("pr check reports a squash title that is not Conventional with exit 3, and a merge-commit style reports no title finding", async () => {
  const bad = await prCheck.run(["7"], world({ pull: { title: "update stuff" } }).ctx);
  assert.equal(bad.exit, 3);
  assert.match(bad.lines.join("\n"), /finding: the title is not Conventional/);
  assert.doesNotMatch(bad.lines.join("\n"), /update stuff/);
  const merged = await prCheck.run(["7"], world({ config: { "merge.style": "merge" }, pull: { title: "update stuff" } }).ctx);
  assert.deepEqual([merged.exit, merged.data.findings], [0, []]);
  const rebase = await prCheck.run(["7"], world({ config: { "merge.style": "rebase" }, pull: { title: "anything", commits: [{ sha: SHA, message: "fix: ok" }, { sha: `${SHA.slice(0, 8)}${"b".repeat(32)}`, message: "oops" }] } }).ctx);
  assert.equal(rebase.data.findings.length, 1);
  assert.match(rebase.data.findings[0], /^commit [0-9a-f]{7} is not Conventional/);
  assert.doesNotMatch(rebase.data.findings[0], /oops/);
});

test("automatic releases make the title count under any style and hint at squash", async () => {
  const result = await prCheck.run(["7"], world({ config: { "merge.style": "merge", "release.automatic": "on" }, pull: { title: "update stuff" } }).ctx);
  assert.equal(result.exit, 3);
  assert.match(result.lines.join("\n"), /hint: automatic releases are on: the one-commit merge style \(squash\)/);
});

test("a Signed-off-by line in a commit or the description is reported, and the default disclosure answer needs no label, block or trailer", async () => {
  const signed = await prCheck.run(["7"], world({ pull: { commits: [{ sha: SHA, message: "feat: x\n\nSigned-off-by: Agent <a@example.com>" }], body: "Signed-off-by: A <a@b.c>" } }).ctx);
  assert.equal(signed.exit, 3);
  assert.equal(signed.data.findings.length, 2);
  const quiet = await prCheck.run(["7"], world({ pull: { labels: [], body: "" } }).ctx);
  assert.deepEqual(quiet.data.findings, []);
});

test("the label answer needs the ai label and an Authorship section, and the assisted-by answer needs the line on every non-merge commit", async () => {
  const config = { "disclosure.label": "label", "disclosure.trailer": "assisted-by" };
  const missing = await prCheck.run(["7"], world({ config, pull: {} }).ctx);
  assert.equal(missing.data.findings.length, 3);
  const full = await prCheck.run(["7"], world({ config, pull: { labels: ["ai"], body: "## Authorship\nWritten by an agent.", commits: [{ sha: SHA, message: "feat: x\n\nAssisted-by: tool" }, { sha: SHA, message: "Merge branch main" }] } }).ctx);
  assert.deepEqual([full.exit, full.data.findings], [0, []]);
});

const sh = (cwd, ...args) => {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
  assert.equal(result.status, 0, result.stderr);
};

test("pr check without a number measures the working diff, before any pull request exists, with the exclusions applied", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pr-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  sh(dir, "init", "-q", "-b", "main");
  writeFileSync(join(dir, "keep.mjs"), "a\n");
  sh(dir, "add", ".");
  sh(dir, "commit", "-q", "-m", "init");
  writeFileSync(join(dir, "new.mjs"), `${"x\n".repeat(250)}`);
  writeFileSync(join(dir, "yarn.lock"), `${"y\n".repeat(900)}`);
  const exec = { run: (tool, args, options = {}) => spawnSync(tool, args, { cwd: options.cwd, encoding: "utf8" }) };
  const ctx = { identity, runtime: { config: (key) => ({ "size.exclude": ["yarn.lock"] })[key], exec, cwd: dir, now: () => 0 } };
  const result = await prCheck.run([], ctx);
  assert.equal(result.exit, 0);
  assert.equal(result.lines[0], "size: 250 changed lines in 1 files, 1 excluded");
  assert.match(result.lines.join("\n"), /larger than 200 lines or 10 files/);
  assert.deepEqual(result.data.findings, []);
});

test("C148: merge prints the head, the checks and the reviewer verdicts before it calls merge, with the judged sha and the merge style", async () => {
  const { ctx, calls, output } = world({ config: { "merge.style": "rebase" } });
  const result = await merge.run(["7"], ctx);
  assert.equal(result.exit, 0);
  assert.deepEqual(output.slice(0, 3), [`head: ${SHA}`, "checks: build success (required)", "reviews: alice approved"]);
  assert.deepEqual(calls.filter((call) => call[0] === "merge"), [["merge", 7, { sha: SHA, method: "rebase" }]]);
  assert.equal(output.at(-1), "merged");
  assert.equal(calls.filter((call) => call[0] === "snapshot").length, 1);
  assert.equal(result.data.merged, true);
});

test("merge refuses a pull request that is not ready and calls nothing that writes", async () => {
  for (const change of [{ checks: [check("build", "running", null)] }, { checks: [check("build", "completed", "failure")] }, { draft: true }, { decision: "changes_requested" }, { mergeState: "behind" }, { headSha: "abc1234" }]) {
    const { ctx, calls } = world({ snapshot: change });
    const result = await merge.run(["7"], ctx);
    assert.equal(result.exit, 3, JSON.stringify(change));
    assert.match(result.lines.join("\n"), /not ready: /);
    assert.equal(calls.some((call) => call[0] === "merge"), false);
  }
});

test("C145: a scoped posture needs one successful required check and an ask posture merges and says no checks ran", async () => {
  const noChecks = { ci: { state: "missing", result: null }, checks: [] };
  const scoped = world({ config: { "permissions.merge": "scoped" }, snapshot: noChecks });
  const refusedRun = await merge.run(["7"], scoped.ctx);
  assert.equal(refusedRun.exit, 3);
  assert.match(refusedRun.lines.join("\n"), /no checks ran, and an automatic merge needs one required check/);
  const ask = world({ config: { "permissions.merge": "ask" }, snapshot: noChecks });
  const run = await merge.run(["7"], ask.ctx);
  assert.equal(run.exit, 0);
  assert.ok(ask.output.includes("checks: no checks ran"));
});

test("merge refuses when merging is switched off and before any read", async () => {
  const { ctx, calls } = world({ config: { "permissions.merge": "never" } });
  const result = await merge.run(["7"], ctx);
  assert.deepEqual([result.exit, calls.length], [1, 0]);
  assert.match(result.lines[0], /switched off/);
});

test("a block size limit refuses the merge with the size finding, a warn limit does not", async () => {
  const big = { files: [file("big.mjs", 450)] };
  const blocked = world({ config: { "size.mode": "block" }, pull: big });
  const result = await merge.run(["7"], blocked.ctx);
  assert.equal(result.exit, 3);
  assert.match(result.lines.join("\n"), /size: 450 changed lines/);
  assert.match(result.lines.join("\n"), /refused: the pull request is over the size limit/);
  assert.equal(blocked.calls.some((call) => call[0] === "merge"), false);
  assert.equal((await merge.run(["7"], world({ config: { "size.mode": "warn" }, pull: big }).ctx)).exit, 0);
});

test("C148: a head that moved is a refusal that names it and merges nothing", async () => {
  const { ctx } = world({ mergeError: refused("the head of the pull request moved after it was checked, so nothing was merged") });
  const result = await merge.run(["7"], ctx);
  assert.equal(result.exit, 3);
  assert.match(result.lines.at(-1), /^refused: the head of the pull request moved/);
  assert.equal(result.data.merged, false);
});

test("any other merge failure reaches the dispatcher and a snapshot failure is an error line", async () => {
  await assert.rejects(merge.run(["7"], world({ mergeError: new Error("boom") }).ctx), /boom/);
  const { ctx } = world();
  ctx.changeHost.snapshot = async () => { throw new Error("down"); };
  const result = await merge.run(["7"], ctx);
  assert.deepEqual([result.exit, result.lines[0]], [1, "calmer: the pull request could not be read: down"]);
});

test("a queued entry is printed as queued, position N once per change and watched until merged", async () => {
  const entry = (position) => ({ state: "enqueued", enabled: true, entry: { state: "queued", position } });
  const { ctx, output } = world({ queue: [{ state: "open" }, entry(2), entry(2), entry(1), { state: "merged" }] });
  const result = await merge.run(["7"], ctx);
  assert.equal(result.exit, 0);
  assert.deepEqual(output.filter((line) => /^queued|^merged/.test(line)), ["queued, position 2", "queued, position 1", "merged"]);
});

test("an entry that leaves the queue exits 1 with the reason, and a closed pull request is not a merge", async () => {
  const entry = { state: "enqueued", enabled: true, entry: { state: "queued", position: 1 } };
  const left = await merge.run(["7"], world({ queue: [entry, { state: "open" }] }).ctx);
  assert.deepEqual([left.exit, left.lines.at(-1)], [1, "calmer: the pull request left the merge queue without a merge"]);
  const closed = await merge.run(["7"], world({ queue: [{ state: "closed" }] }).ctx);
  assert.deepEqual([closed.exit, closed.data.merged], [1, false]);
});

test("a merge that is still not done after the wait is exit 3 and points to pr watch; only merged counts as a merge", async () => {
  const { ctx } = world({ queue: [{ state: "enqueued", enabled: true, entry: { state: "queued", position: 4 } }] });
  const result = await merge.run(["7"], ctx);
  assert.equal(result.exit, 3);
  assert.match(result.lines.at(-1), /not merged yet, queued, position 4: run calmer pr watch 7/);
  assert.equal(result.data.merged, false);
});

test("a merged pull request is done and a closed one is an error, read from the real snapshot, and neither is a queue entry or a merge call", async () => {
  const ended = (change) => buildSnapshot(rawOf(change), contextOf());
  const merged = world({ built: ended({ merged: true }) });
  const done = await merge.run(["7"], merged.ctx);
  assert.deepEqual([done.exit, done.lines.at(-1), done.data.merged], [0, "the pull request is already merged", true]);
  const closed = world({ built: ended({ closed: true }) });
  const stopped = await merge.run(["7"], closed.ctx);
  assert.deepEqual([stopped.exit, stopped.lines.at(-1), stopped.data.merged], [1, "calmer: the pull request was closed without a merge", false]);
  for (const { calls } of [merged, closed]) assert.deepEqual(calls.map(([name]) => name), ["snapshot"]);
});

test("stack status prints the stack and makes no write call, and says when there is none", async () => {
  const calls = [];
  const stack = { stack: { number: 3, size: 2, base: "main", complete: true, entries: [{ position: 1, number: 6, state: "merged", draft: false, title: "feat: a" }, { position: 2, number: 7, state: "open", draft: false, title: "feat: b" }] }, entry: { position: 2 } };
  const changeHost = { snapshot: async (ref, options) => { calls.push([ref.number, options]); return { stack }; } };
  const result = await stackStatus.run(["7"], { changeHost, identity });
  assert.equal(result.exit, 0);
  assert.equal(result.lines[0], "#7 is entry 2 of 2 in stack 3, on main");
  assert.deepEqual(calls, [[7, { stack: true }]]);
  assert.equal(result.data.stack.entries.every((row) => !("title" in row)), true);
  assert.deepEqual([result.data.stack.number, result.data.entry], [3, { position: 2 }]);
  assert.match(result.data.untrusted, /^untrusted text from [^\n]+\n#6 \(title\): feat: a\n#7 \(title\): feat: b\nend of untrusted text$/);
  const none = await stackStatus.run(["7"], { changeHost: { snapshot: async () => ({ stack: { stack: null, entry: null } }) }, identity });
  assert.deepEqual(none.lines, ["#7 is not part of a stack"]);
  const broken = await stackStatus.run(["7"], { changeHost: { snapshot: async () => { throw new Error("down"); } }, identity });
  assert.deepEqual([broken.exit, broken.lines[0]], [1, "calmer: the stack could not be read: down"]);
});
