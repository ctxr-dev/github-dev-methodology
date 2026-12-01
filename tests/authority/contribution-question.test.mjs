import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENT_FACTS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { GATE_REASON, gatePreview } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-gate.mjs";
import { PREVIEW_HOME, PREVIEW_REPO, PREVIEW_SESSION, T0, makePreview } from "./lib/preview-kit.mjs";

const DIFF = "diff --git a/docs/a.md b/docs/a.md\n--- a/docs/a.md\n+++ b/docs/a.md\n@@ -1 +1 @@\n-old line\n+new line\n";
const MESSAGE = "fix(docs): correct a line\n\nAssisted-by: claude:opus";
const PULL = {
  mode: "pull", title: "Fix a typo", body: "One word.\nSecond line.", branch: "calmer-fix/x", commits: ["abc1234 fix(docs): correct a line"], shas: ["a".repeat(40)], messages: [MESSAGE],
  diffStat: "1 file changed, 1 insertion(+)", diff: DIFF, paths: ["docs/a.md", "docs/b.md"], redaction: { masked: 0 }, writes: ["push calmer-fix/x", "open a pull request"],
};

const identity = (text) => text;
const ask = (preview, limits = {}) => gatePreview({ id: preview.id, readPreview: () => preview, mask: identity, now: T0 + 1000, repo: PREVIEW_REPO, session: PREVIEW_SESSION, home: PREVIEW_HOME, resolveHome: identity, limits });
const pull = (patch = {}) => makePreview("contribute-send", { ...PULL, ...patch });
const tooLong = (preview) => "this preview is longer than one question can show. Run `calmer contribute send --apply " + preview.id + "` in a terminal: it shows the whole text and asks y or N. The text is in previews/" + preview.id + ".json in your Calmer home.";

test("the question holds the title and body first, then the counts and the fingerprint, then the diff, each message, each path and the branch", async () => {
  const preview = await pull();
  const result = await ask(preview);
  assert.equal(result.decision, "ask");
  const order = ["Title: Fix a typo\nOne word.\nSecond line.\n", "Send this contribution? 1 commits (1 file changed, 1 insertion(+)), push calmer-fix/x and open a pull request, 0 values masked. Preview " + preview.id + ", fingerprint " + preview.digest.slice(0, 8) + ".", DIFF.trimEnd(), "abc1234", "Assisted-by: claude:opus", "docs/a.md", "docs/b.md", "Branch: calmer-fix/x"];
  let at = 0;
  for (const piece of order) {
    const found = result.text.indexOf(piece, at);
    assert.ok(found >= at, "missing or out of order: " + piece);
    at = found + piece.length;
  }
  assert.equal(result.reason, result.text);
});

test("an issue contribution has no diff, messages, paths or branch, and still ends with the fingerprint", async () => {
  const preview = await makePreview("contribute-send", { mode: "issue", title: "A bug", body: "It breaks.", branch: null, commits: [], messages: [], diffStat: "", diff: "", paths: [], writes: ["open an issue"] });
  const result = await ask(preview);
  assert.equal(result.decision, "ask");
  assert.match(result.text.split("\n").at(-1), new RegExp("Preview " + preview.id + ", fingerprint " + preview.digest.slice(0, 8) + "[.]$"));
  assert.ok(!result.text.includes("Branch:"));
});

test("a contribution of exactly the limit is asked and one over is denied with the reason of copy item 35, by characters and by lines", async () => {
  const preview = await pull();
  const free = await ask(preview);
  assert.equal((await ask(preview, { textMax: free.chars, linesMax: free.lines })).decision, "ask");
  for (const limits of [{ textMax: free.chars - 1, linesMax: null }, { textMax: null, linesMax: free.lines - 1 }]) {
    const long = await ask(preview, limits);
    assert.equal(long.decision, "deny");
    assert.equal(long.rule, "preview-too-long");
    assert.equal(long.cause, "too-long");
    assert.equal(long.reason, tooLong(preview));
  }
});

test("a 400-line diff is denied where a client has a limit, and asked where it has none", async () => {
  const diff = DIFF + Array.from({ length: 400 }, (_, at) => "+line " + at).join("\n") + "\n";
  const preview = await pull({ diff });
  for (const [client, facts] of Object.entries(CLIENT_FACTS)) {
    const result = await ask(preview, { textMax: facts.askTextMax, linesMax: facts.askLinesMax });
    assert.equal(result.decision, facts.askTextMax === null ? "ask" : "deny", client);
    if (result.decision === "deny") assert.equal(result.reason, tooLong(preview), client);
  }
});

test("a diff or message with a hidden character goes to the terminal and is never put in the question", async () => {
  for (const patch of [{ diff: DIFF + "+\u001b[31mred\u0085\n" }, { diff: DIFF + "+tab\there\n" }, { messages: ["fix: x\n\nbody \u202e hidden"] }]) {
    const preview = await pull(patch);
    const result = await ask(preview);
    assert.equal(result.decision, "deny", JSON.stringify(patch));
    assert.equal(result.rule, "preview-too-long");
    assert.equal(result.reason, tooLong(preview));
    assert.ok(!/[\u001b\u0085\u202e\t]/.test(result.text));
  }
});

test("a hidden character in the title, the body, a path or the branch is still refused by the gate", async () => {
  for (const patch of [{ title: "a\u202eb" }, { body: "line\u200b" }, { paths: ["a\u001bb"] }, { branch: "x\u0085y" }]) {
    const result = await ask(await pull(patch));
    assert.equal(result.decision, "deny");
    assert.equal(result.reason, GATE_REASON);
    assert.equal(result.cause, "class");
  }
});

test("text that the masker would change is refused wherever it stands in the contribution", async () => {
  const preview = await pull();
  const result = await gatePreview({ id: preview.id, readPreview: () => preview, mask: (text) => text.replaceAll("new line", "****"), now: T0 + 1000, repo: PREVIEW_REPO, session: PREVIEW_SESSION, home: PREVIEW_HOME, resolveHome: identity });
  assert.equal(result.cause, "masker");
});
