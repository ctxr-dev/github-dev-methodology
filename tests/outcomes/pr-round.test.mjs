import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { NEEDS_YOU } from "../../plugins/calmer/skills/calmer/scripts/core/config/cmd-guard.mjs";
import { CHARACTER_REASON, SPACE_REASON } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/reply.mjs";
import { textDigest } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/round-apply.mjs";
import { PEOPLE } from "./lib/world.mjs";
import { NOW_MS, PULL, roundWorld } from "./lib/round-world.mjs";

const ROUND = (world) => [
  { thread: "T1", kind: "fixed", line: "Moved the null check before the loop, see {file src/b.mjs:1} and {commit " + world.first + "}" },
  { thread: "T2", kind: "not_changed", line: "The current order is needed because the cache is filled first" },
  { thread: "B1", kind: "fixed", line: "Done" },
];
const preview = (world, list = ROUND(world), overrides = {}) => run([String(PULL), "--replies", world.repliesFile(list)], { ...world.ctx, ...overrides });
const apply = (world, id, overrides = {}) => run([String(PULL), "--apply", id], { ...world.ctx, ...overrides });

test("a round is planned and shown in full and nothing is sent", async (t) => {
  const world = roundWorld(t);
  const found = await preview(world);
  assert.equal(found.exit, 0);
  const id = found.data.previewId;
  assert.match(found.lines[0], new RegExp("^\\*\\*Preview " + id + ", fingerprint [0-9a-f]{8}, valid until \\d\\d:\\d\\d \\(30 minutes\\)\\*\\*$"));
  assert.match(found.lines.at(-1), new RegExp("^\\*\\*End of preview " + id + "\\.\\*\\* Fingerprint [0-9a-f]{8}, valid until \\d\\d:\\d\\d\\. Nothing has been sent\\.$"));
  assert.deepEqual(found.data.steps, ["reply T1", "reply T2", "reply B1", "resolve B1", "re-request dana", "re-run 101"]);
  assert.match(found.lines.join("\n"), /Fixed in \[[0-9a-f]{7}\]\(https:\/\/fake\.example\/fake\/commit\/[0-9a-f]{40}\): Moved the null check before the loop, see \[src\/b\.mjs:1\]\(/);
  assert.match(found.lines.join("\n"), /Not changed: The current order is needed because the cache is filled first/);
  assert.deepEqual(world.sends(), []);
  const stored = JSON.parse(readFileSync(join(world.home, "previews", id + ".json"), "utf8"));
  assert.deepEqual([stored.kind, stored.pull, stored.repo, stored.reviewers, stored.failedRuns], ["pr-round", PULL, "github.com/o/r", ["dana"], ["101"]]);
  assert.deepEqual(stored.touches.map((touch) => touch.ref), ["reply to thread T1", "reply to thread T2", "reply to thread B1", "resolve thread B1", "re-request dana", "re-run check run 101"]);
});

test("a new preview for the same pull request deletes the older one", async (t) => {
  const world = roundWorld(t);
  const first = await preview(world);
  const second = await preview(world, [ROUND(world)[1]]);
  assert.notEqual(first.data.previewId, second.data.previewId);
  assert.equal(existsSync(join(world.home, "previews", first.data.previewId + ".json")), false);
  assert.equal(existsSync(join(world.home, "previews", second.data.previewId + ".json")), true);
});

test("apply sends every step in order after one confirmation and says how to undo each", async (t) => {
  const world = roundWorld(t);
  const { data } = await preview(world);
  const found = await apply(world, data.previewId);
  assert.equal(found.exit, 0);
  assert.deepEqual(world.sends(), ["changeHost.reply", "changeHost.reply", "changeHost.reply", "changeHost.resolveThread", "changeHost.requestReviews", "changeHost.rerunChecks"]);
  assert.equal(found.lines.length, 6);
  for (const line of found.lines) assert.match(line, /^sent .* \(undo: .*\)$/);
  const ref = { id: "github.com/o/r#7", host: "github.com", owner: "o", repo: "r", number: 7 };
  const aimed = { ...ref, nodeId: "PR_node_7" };
  const request = world.provider.calls.find((call) => call.name === "changeHost.requestReviews");
  assert.deepEqual(request.args, [aimed, { userLogins: ["dana"], botLogins: [], teamSlugs: [] }]);
  const named = (name) => world.provider.calls.find((call) => call.name === "changeHost." + name);
  assert.deepEqual([named("reply").args.length, named("reply").args[0], named("reply").args[1], named("reply").args[2].startsWith("Fixed in [")], [3, aimed, "T1", true]);
  assert.deepEqual(named("resolveThread").args, [aimed, "B1"]);
  assert.deepEqual(named("rerunChecks").args, [aimed, [101]]);
  assert.deepEqual(named("checks").args, [ref]);
});

test("a person thread is never closed, a bot thread only when outdated, a declined thread never", async (t) => {
  const world = roundWorld(t);
  const list = [{ thread: "B1", kind: "not_changed", line: "The file is made by a tool" }, { thread: "P1", kind: "fixed", line: "Done" }];
  const found = await preview(world, list);
  assert.deepEqual(found.data.steps.filter((step) => step.startsWith("resolve")), []);
  const open = roundWorld(t, { resolvePerson: true });
  const fixed = await preview(open, [{ thread: "P1", kind: "fixed", line: "Done" }, { thread: "B1", kind: "fixed", line: "Done" }, { thread: "T2", kind: "not_changed", line: "Kept as it is" }]);
  assert.deepEqual(fixed.data.steps.filter((step) => step.startsWith("resolve")), ["resolve B1", "resolve P1"]);
});

test("a changed pull request, an expired id and another session refuse and send nothing", async (t) => {
  const world = roundWorld(t);
  const { data } = await preview(world);
  world.snapshot.threads.push({ id: "T9", author: PEOPLE.dana, resolved: false, outdated: false, lastAuthor: PEOPLE.dana, commenters: [PEOPLE.dana], severity: "top" });
  const drifted = await apply(world, data.previewId);
  assert.equal(drifted.exit, 1);
  assert.match(drifted.lines[0], /thread T9 is new.*nothing was sent/);
  assert.notEqual(drifted.data.previewId, data.previewId);
  assert.match(drifted.lines.at(-1), new RegExp("End of preview " + drifted.data.previewId));
  world.snapshot.threads.pop();
  const fresh = await preview(world);
  const expired = await apply(world, fresh.data.previewId, { now: () => NOW_MS + 31 * 60000 });
  assert.equal(expired.exit, 1);
  assert.match(expired.lines[0], /older than 30 minutes/);
  const other = await apply(world, fresh.data.previewId, { session: "sess-2" });
  assert.match(other.lines[0], /another session/);
  const missing = await apply(world, "0123456789abcdef");
  assert.match(missing.lines[0], /there is no preview 0123456789abcdef/);
  assert.deepEqual(world.sends(), []);
});

test("a failed step stops the round and a second apply resumes by read-back, never a local flag", async (t) => {
  const world = roundWorld(t);
  const { data } = await preview(world);
  let replies = 0;
  let firstText = "";
  const flaky = { ...world.changeHost, reply: async (...args) => { replies += 1; if (replies === 1) firstText = args[2]; if (replies === 2) throw new Error("the host said no"); return world.changeHost.reply(...args); } };
  const stopped = await apply(world, data.previewId, { changeHost: flaky });
  assert.equal(stopped.exit, 1);
  assert.match(stopped.lines.join("\n"), /failed reply T2: the host said no/);
  assert.deepEqual(world.sends(), ["changeHost.reply"]);
  world.snapshot.threads[0] = { ...world.snapshot.threads[0], lastAuthor: PEOPLE.octo, lastDigest: textDigest(firstText) };
  const resumed = await apply(world, data.previewId);
  assert.equal(resumed.exit, 0);
  assert.equal(resumed.lines[0], "already sent reply T1");
  assert.deepEqual(world.sends().slice(1), ["changeHost.reply", "changeHost.reply", "changeHost.resolveThread", "changeHost.requestReviews", "changeHost.rerunChecks"]);
});

test("a reply line that breaks the grammar is refused and names its thread", async (t) => {
  const world = roundWorld(t);
  const bad = [
    ["One. Two", /one sentence/], ["a\nb", /one line of text/], ["Ask @mallory", /mentions @mallory/], ["See https://evil.example/x", /outside the allowed places/],
    ["<b>x</b>", CHARACTER_REASON], ["use `x`", CHARACTER_REASON], ["a &#35; b", CHARACTER_REASON], ["a &amp; b", CHARACTER_REASON], ["see [x]", CHARACTER_REASON], ["a \\ b", CHARACTER_REASON],
    ["done \u{1F680}", CHARACTER_REASON], ["a \uFF1Cb", CHARACTER_REASON], [" x", SPACE_REASON], ["x ", SPACE_REASON], ["x".repeat(201), /more than 200 characters/], ["", /one line of text|empty/],
    ["see abc1234def", /bare commit hash/], ["see #12", /bare #number/], ["see src/b.mjs:1", /bare path and line/],
    ["see {commit deadbee}", /not a commit of this branch/], ["see {file nope.txt:3}", /not a file at the head/], ["see {file ../x:1}", /needs a path/], ["see {bogus 1}", /not a reference/], ["see {pr}", /not a reference|needs/], ["a } b", /brace/],
    ["Sure, done", /filler/], ["This is URGENT", /shouted word/], ["done!", /exclamation/], ["a\u200Bb", CHARACTER_REASON],
  ];
  for (const [line, pattern] of bad) {
    const found = await preview(world, [{ thread: "T1", kind: "not_changed", line }]);
    assert.equal(found.exit, 1, JSON.stringify(line));
    assert.match(found.lines.join("\n"), /^Thread T1: /, JSON.stringify(line));
    if (typeof pattern === "string") assert.ok(found.lines.join("\n").includes(pattern), JSON.stringify(line));
    else assert.match(found.lines.join("\n"), pattern, JSON.stringify(line));
  }
  assert.deepEqual(world.sends(), []);
  assert.match((await preview(world, [{ thread: "T1", kind: "maybe", line: "x" }])).lines[0], /kind must be fixed or not_changed/);
  assert.match((await preview(world, [{ thread: "T99", kind: "fixed", line: "x" }])).lines[0], /no such thread/);
  assert.match((await preview(world, [{ thread: "T1", kind: "fixed", line: "x" }, { thread: "T1", kind: "fixed", line: "y" }])).lines[0], /two replies/);
  assert.match((await preview(world, [{ thread: "T1", kind: "fixed", line: "x", extra: 1 }])).lines[0], /must be \{thread, kind, line\}/);
});

test("good lines are accepted: spaces collapse, the thread author may be mentioned, references become links", async (t) => {
  const world = roundWorld(t);
  const found = await preview(world, [{ thread: "T1", kind: "fixed", line: "The check   moved as @dana asked, see {pr 12} and {issue 3}" }]);
  assert.equal(found.exit, 0, found.lines.join("\n"));
  assert.match(found.lines.join("\n"), /The check moved as @dana asked, see \[#12\]\(https:\/\/fake\.example\/fake\/pr\/12\) and \[#3\]\(https:\/\/fake\.example\/fake\/issue\/3\)/);
});

test("a text that another Node folds differently fails the re-check and gets a new preview", async (t) => {
  const world = roundWorld(t);
  const { data } = await preview(world);
  t.mock.method(String.prototype, "normalize", function () {
    return String(this) + "\u0301";
  });
  const refused = await apply(world, data.previewId);
  t.mock.restoreAll();
  assert.equal(refused.exit, 1);
  assert.equal(refused.lines[0], "calmer: a reply text has another normal form on this Node than at the preview, so nothing was sent. This is the new preview:");
  assert.notEqual(/\*\*Preview (\S+), fingerprint/.exec(refused.lines.join("\n"))[1], data.previewId);
  assert.deepEqual(world.sends(), []);
});

test("a failed check row without a run id or a first attempt is never re-run", async (t) => {
  for (const row of [{ name: "lint", state: "completed", result: "failure", attempt: 1, failureClass: "infra" }, { runId: 101, name: "lint", state: "completed", result: "failure", attempt: null, failureClass: "infra" }, { runId: 101, name: "lint", state: "completed", result: "failure", attempt: 1, failureClass: "test" }]) {
    const world = roundWorld(t, { runs: [row] });
    const found = await preview(world);
    assert.deepEqual(found.data.steps.filter((step) => step.startsWith("re-run")), [], JSON.stringify(row));
  }
});

test("a secret in a reply is refused before the style rules", async (t) => {
  const world = roundWorld(t);
  const refusing = async () => { throw new Error("refusing to send: 1 possible secret found"); };
  const found = await preview(world, [{ thread: "T1", kind: "fixed", line: "SHOUTING token" }], { assertSendable: refusing });
  assert.equal(found.exit, 1);
  assert.deepEqual(found.lines, ["Thread T1: refusing to send: 1 possible secret found"]);
});

test("the terminal path refuses under a client, asks y or N, and sends nothing on n, empty or closed input", async (t) => {
  const world = roundWorld(t);
  const { data } = await preview(world);
  const under = { isTerminal: true, exec: { ...world.ctx.exec, clientAncestor: () => "claude" } };
  assert.deepEqual((await apply(world, data.previewId, under)).lines, [NEEDS_YOU]);
  const alone = { isTerminal: true, exec: { ...world.ctx.exec, clientAncestor: () => null } };
  for (const answer of ["n", "N", "", "no", undefined, " "]) {
    const found = await apply(world, data.previewId, { ...alone, prompt: async () => answer });
    assert.deepEqual([found.exit, found.lines], [0, ["Nothing was sent."]], JSON.stringify(answer));
  }
  assert.deepEqual(world.sends(), []);
  world.output.length = 0;
  const yes = await apply(world, data.previewId, { ...alone, prompt: async () => "y" });
  assert.equal(yes.exit, 0);
  assert.match(world.output.at(-1), new RegExp("End of preview " + data.previewId));
  assert.equal(world.sends().length, 6);
});

test("misuse: a missing number, a flag, both modes and no review host", async (t) => {
  const world = roundWorld(t);
  for (const args of [[], ["x"], ["0"], ["7", "--bogus"], ["7", "--apply", "a", "--replies", "b"], ["7", "--replies"]]) assert.equal((await run(args, world.ctx)).exit, 2, JSON.stringify(args));
  assert.equal((await run(["7"], { ...world.ctx, changeHost: null })).exit, 1);
  assert.equal((await run(["7", "--replies", join(world.dir, "nothing.json")], world.ctx)).exit, 1);
});
