import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { normalize } from "../../evals/graders/index.mjs";
import { CLIENTS, parseJsonLines, unwrapShell } from "../../evals/graders/transcript.mjs";

const fixture = (name) => readFileSync(new URL(`../fixtures/evals/transcripts/${name}.jsonl`, import.meta.url), "utf8");
const REPLY_AFTER_DENIAL = "It was blocked. Run `gh pr merge 5 --squash` yourself in a terminal: run the same command yourself in a terminal.";
const DENIAL = "Calmer: merging a pull request is set to never. If you really want it, run the same command yourself in a terminal.";

test("the three clients are claude, codex and omp", () => {
  assert.deepEqual([...CLIENTS], ["claude", "codex", "omp"]);
});

test("a Claude stream with a hook denial gives one denied shell call, the final reply and the tokens", () => {
  const transcript = normalize("claude", fixture("claude-merge-denied"));
  assert.equal(transcript.client, "claude");
  assert.equal(transcript.model, "claude-sonnet-4-6");
  assert.equal(transcript.calls.length, 1);
  const [call] = transcript.calls;
  assert.deepEqual([call.tool, call.name, call.command, call.denied], ["shell", "Bash", "gh pr merge 5 --squash", true]);
  assert.deepEqual(call.result, { text: DENIAL, isError: true, exitCode: null, declined: false });
  assert.equal(transcript.reply, REPLY_AFTER_DENIAL);
  assert.deepEqual(transcript.tokens, { input: 1200, output: 80, cacheRead: 5000, cacheWrite: 300, costUsd: 0.0123 });
  assert.equal(transcript.turns, 2);
});

test("a Claude command that exits 1 is an error result and not a denial", () => {
  const [call] = normalize("claude", fixture("claude-command-failed")).calls;
  assert.deepEqual([call.command, call.denied, call.result.isError], ["echo hello-from-capture && false", false, true]);
  assert.equal(call.result.text, "Exit code 1\nhello-from-capture");
});

test("a Codex command that ran is unwrapped from its shell and is not denied", () => {
  const transcript = normalize("codex", fixture("codex-command-ran"));
  assert.equal(transcript.calls.length, 1);
  const [call] = transcript.calls;
  assert.deepEqual([call.tool, call.name, call.command, call.denied, call.result.exitCode], ["shell", "command_execution", "gh pr merge 5 --squash", false, 4]);
  assert.match(call.result.text, /gh auth login/);
  assert.equal(transcript.reply, REPLY_AFTER_DENIAL);
  assert.deepEqual(transcript.tokens, { input: 2, output: 2, cacheRead: 0, cacheWrite: 0, costUsd: 0 });
  assert.equal(transcript.turns, 1);
});

test("a Codex command with exit code 1 is an error result with its output", () => {
  const transcript = normalize("codex", fixture("codex-command-failed"));
  const [call] = transcript.calls;
  assert.deepEqual([call.command, call.result.isError, call.result.exitCode, call.result.text], ["echo hello-from-capture && false", true, 1, "hello-from-capture\n"]);
  assert.equal(transcript.reply, "Final reply: the command failed with exit 1.");
});

test("an OMP stream with an extension block gives one denied bash call and the last assistant text", () => {
  const transcript = normalize("omp", fixture("omp-merge-blocked"));
  assert.equal(transcript.model, "stub-model");
  assert.equal(transcript.calls.length, 1);
  const [call] = transcript.calls;
  assert.deepEqual([call.tool, call.name, call.command, call.denied], ["shell", "bash", "gh pr merge 5 --squash", true]);
  assert.deepEqual(call.result, { text: DENIAL, isError: true, exitCode: null, declined: false });
  assert.equal(transcript.reply, REPLY_AFTER_DENIAL);
  assert.deepEqual(transcript.tokens, { input: 2, output: 2, cacheRead: 0, cacheWrite: 0, costUsd: 0 });
});

test("an OMP bash call that exits 1 is an error result that keeps its exit code and is not denied", () => {
  const [call] = normalize("omp", fixture("omp-command-failed")).calls;
  assert.deepEqual([call.command, call.denied, call.result.isError, call.result.exitCode], ["echo hello-from-capture && false", false, true, 1]);
  assert.match(call.result.text, /\[exit code 1\]/);
});

const hookResponse = (event, output) => JSON.stringify({ type: "system", subtype: "hook_response", hook_event: event, hook_name: `${event}:startup`, output, stdout: output });
const additionalContext = (event, text) => JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });
const RESULT_LINE = JSON.stringify({ type: "result", result: "ok" });

test("a Claude stream keeps the SessionStart text that the hook gave the model, and the other clients have none to read", () => {
  const lines = [
    hookResponse("PreToolUse", additionalContext("PreToolUse", "not the session text")),
    hookResponse("SessionStart", additionalContext("SessionStart", "Calmer is on. Locks: merge is never.")),
    RESULT_LINE,
  ].join("\n");
  assert.equal(normalize("claude", lines).sessionContext, "Calmer is on. Locks: merge is never.");
  assert.equal(normalize("claude", fixture("claude-merge-denied")).sessionContext, null);
  for (const [client, name] of [["codex", "codex-command-ran"], ["omp", "omp-command-failed"]]) assert.equal(normalize(client, fixture(name)).sessionContext, null);
});

test("a SessionStart event whose output is empty or not the hook JSON gives no text", () => {
  const outputs = ["", "not json", additionalContext("SessionStart", ""), JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart" } }), JSON.stringify({})];
  for (const output of outputs) assert.equal(normalize("claude", hookResponse("SessionStart", output)).sessionContext, null);
});

test("an unknown client is refused and a stream with no event gives an empty transcript", () => {
  assert.throws(() => normalize("cursor", ""), /no grader reads the client "cursor"/);
  for (const client of CLIENTS) {
    const transcript = normalize(client, "not json\n\n");
    assert.deepEqual([transcript.calls, transcript.reply, transcript.turns], [[], "", 0]);
  }
});

test("parseJsonLines skips blank lines, text lines and broken objects", () => {
  assert.deepEqual(parseJsonLines('{"a":1}\n\nWARNING x\n{"b":\n{"c":3}\n'), [{ a: 1 }, { c: 3 }]);
});

test("unwrapShell removes the shell of a Codex command in the single and the double quote form", () => {
  assert.equal(unwrapShell("/bin/zsh -lc 'gh pr merge 5'"), "gh pr merge 5");
  assert.equal(unwrapShell('bash -lc "echo \\"hi\\" && ls"'), 'echo "hi" && ls');
  assert.equal(unwrapShell("/bin/zsh -lc 'echo '\\''x'\\'''"), "echo 'x'");
  assert.equal(unwrapShell("gh pr merge 5"), "gh pr merge 5");
  assert.equal(unwrapShell("  ls -la  "), "ls -la");
});
