import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { REASON_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { CLIENT_FACTS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { PREVIEW_TTL_MS, buildPreview, readStoredPreview, writePreview } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { GATE_REASON, gatePreview } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-gate.mjs";
import { commandOf, countLines, fits } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-question.mjs";
import { SEND_STORED_FIELDS } from "./lib/preview-kit.mjs";

const made = [];
const tmp = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "calmer-gate-")));
  made.push(dir);
  return dir;
};
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const REPO = "github.com/o/r";
const SESSION = "sess-1";
const HOME = "/home/golden/.calmer";
const identity = (text) => text;
const keep = (home) => home;
const KINDS = ["pr-round", "contribute-send", "cleanup", "config-change"];
const ROUND = { repo: REPO, pull: 7, headSha: "a".repeat(40), threads: [{ id: "T1", state: "unresolved" }], replies: ["Fixed in abc1234", "Not changed: the line is correct"], reviewers: ["reviewer[bot]"], failedRuns: ["101"], steps: ["reply T1", "resolve T2", "re-request reviewer[bot]"] };
const SPECS = {
  "pr-round": { touches: [{ type: "remote", ref: "reply to thread T1" }], extra: ROUND },
  "contribute-send": { touches: [{ type: "remote", ref: "push calmer-fix/x" }], extra: { ...SEND_STORED_FIELDS, title: "Fix a typo", body: "One word.\nSecond line.", commits: ["abc1234 fix a typo"], diffStat: "1 file changed, 1 insertion(+)", redaction: { masked: 0 }, writes: ["push calmer-fix/x", "open a pull request"] } },
  cleanup: { touches: [{ type: "path", ref: HOME + "/worktrees/github.com/o/r/fix/1" }], extra: { branches: ["fix/1", "fix/2"] } },
  "config-change": { touches: [{ type: "config", ref: "permissions.merge", from: "ask", to: "scoped" }, { type: "config", ref: "permissions.push", from: "ask", to: "never" }], extra: {} },
};

const make = (kind, patch = {}, overrides = {}) => {
  const spec = SPECS[kind];
  return buildPreview({ kind, repo: REPO, session: SESSION, home: HOME, now: T0, mask: identity, resolveHome: keep, touches: spec.touches, extra: { ...spec.extra, ...patch }, ...overrides });
};
const run = (preview, extra = {}) => gatePreview({ id: preview.id, readPreview: () => preview, mask: identity, now: T0 + 1000, repo: REPO, session: SESSION, home: HOME, resolveHome: keep, ...extra });
const refused = (result, cause) => {
  assert.equal(result.decision, "deny");
  assert.equal(result.rule, "preview-gate");
  assert.equal(result.reason, GATE_REASON);
  assert.equal(result.cause, cause);
};

for (const kind of KINDS) {
  test("a good " + kind + " preview asks, and the question ends with the counts and the fingerprint", async () => {
    const preview = await make(kind);
    const result = await run(preview);
    assert.equal(result.decision, "ask");
    assert.equal(result.reason, result.text);
    assert.match(result.text.split("\n").at(-1), new RegExp("Preview " + preview.id + ", fingerprint " + preview.digest.slice(0, 8) + "[.]$"));
    assert.equal(result.authorityChange, kind === "config-change");
  });

  test("each way a " + kind + " preview can be wrong is a deny with the reason of the gate", async () => {
    const preview = await make(kind);
    refused(await run(preview, { readPreview: () => null }), "missing");
    refused(await run(preview, { now: T0 + PREVIEW_TTL_MS + 1 }), "expired");
    refused(await run(preview, { repo: "github.com/o/other" }), "repo");
    refused(await run(preview, { session: "sess-2" }), "session");
    refused(await run(preview, { home: "/other/.calmer" }), "home");
    refused(await run(preview, { id: "0".repeat(16) }), "id");
    refused(await run(preview, { readPreview: () => ({}) }), "malformed");
    const edited = structuredClone(preview);
    edited.touches[0].ref = "changed after the preview was made";
    refused(await run(edited, { id: edited.id }), "digest");
    refused(await run(preview, { resolveHome: () => { throw new Error("gone"); } }), "unreadable");
  });
}

test("the replies stand in full before the counts and the fingerprint, one line each", async () => {
  const replies = Array.from({ length: 20 }, (_, at) => "Reply number " + at + " is written in full");
  const result = await run(await make("pr-round", { replies }));
  replies.forEach((reply, at) => assert.ok(result.text.includes((at + 1) + ". " + reply)));
  assert.ok(result.text.indexOf("20. Reply number 19") < result.text.indexOf("Send this review round"));
  assert.match(result.text, /20 replies, 1 threads closed, 1 reviewers asked again, 1 checks run again[.]/);
});

test("a contribution shows the exact title and body before the counts", async () => {
  const result = await run(await make("contribute-send"));
  assert.ok(result.text.startsWith("Title: Fix a typo\nOne word.\nSecond line.\nSend this contribution?"));
  assert.match(result.text, /1 commits \(1 file changed, 1 insertion[(][+][)]\), push calmer-fix\/x and open a pull request, 0 values masked/);
});

test("the golden ask of an authority change shows both keys with their old and new values", async () => {
  const preview = await make("config-change");
  const result = await run(preview);
  assert.ok(result.text.startsWith("Change these settings? permissions.merge: ask → scoped; permissions.push: ask → never Preview " + preview.id));
  assert.equal(result.authorityChange, true);
  const edited = structuredClone(preview);
  edited.touches[0].to = "ask";
  refused(await run(edited, { id: edited.id }), "digest");
  const lowering = await make("config-change", {}, { touches: [{ type: "config", ref: "active", from: "true", to: "false" }] });
  assert.equal((await run(lowering)).authorityChange, true);
});

test("the ask of a cleanup lists each path and each branch under one question", async () => {
  const preview = await make("cleanup");
  const result = await run(preview);
  assert.ok(result.text.startsWith("Remove these? " + HOME + "/worktrees/github.com/o/r/fix/1; fix/1; fix/2 Preview " + preview.id));
  assert.equal(result.authorityChange, false);
});

test("a change that the question cannot name in full is refused, never asked", async () => {
  refused(await run(await make("cleanup", {}, { touches: [{ type: "path", ref: HOME + "/worktrees/a" }, { type: "remote", ref: "origin/fix/1" }] })), "unshown");
  refused(await run(await make("cleanup", { branches: [] }, { touches: [] })), "unshown");
  refused(await run(await make("config-change", {}, { touches: [] })), "unshown");
  const mixed = await run(await make("config-change", {}, { touches: [{ type: "config", ref: "permissions.merge", from: "ask", to: "never" }, { type: "path", ref: HOME + "/worktrees/b" }] }));
  assert.ok(mixed.text.startsWith("Change these settings? permissions.merge: ask → never Remove these? " + HOME + "/worktrees/b Preview "));
});

test("text that the masker changes, that the masker cannot judge or that hides a character is refused, and another language passes", async () => {
  const rounds = (replies) => make("pr-round", { replies });
  refused(await run(await rounds(["Fixed in abc1234"]), { mask: (text) => text.replaceAll("abc1234", "****") }), "masker");
  refused(await run(await rounds(["Fixed in abc1234"]), { mask: () => { throw new Error("scan failed"); } }), "mask-failed");
  for (const bad of ["a\u202eb", "a\u001bb", "a\u0085b", "a\u0378b", "a\u200bb"]) refused(await run(await rounds([bad])), "class");
  for (const fine of ["Исправлено в abc1234", "已修复：见 abc1234", "Corregido en abc1234 — ¿vale?"]) assert.equal((await run(await rounds([fine]))).decision, "ask", fine);
  refused(await run(await make("contribute-send", { body: "line one\nsecond \u202e line" })), "class");
});

test("a text of exactly the limit is asked and one over it is denied, by characters and by lines", async () => {
  const replies = Array.from({ length: 20 }, (_, at) => "Reply " + at + ": " + "x".repeat(40));
  const preview = await make("pr-round", { replies });
  const free = await run(preview);
  assert.equal((await run(preview, { limits: { textMax: free.chars, linesMax: null } })).decision, "ask");
  assert.equal((await run(preview, { limits: { textMax: null, linesMax: free.lines } })).decision, "ask");
  for (const limits of [{ textMax: free.chars - 1, linesMax: null }, { textMax: null, linesMax: free.lines - 1 }]) {
    const long = await run(preview, { limits });
    assert.equal(long.decision, "deny");
    assert.equal(long.rule, "preview-too-long");
    assert.equal(long.cause, "too-long");
    assert.ok(long.reason.length <= REASON_MAX);
    assert.ok(!long.reason.includes("Reply 3"));
  }
  assert.equal((await run(preview, { limits: { textMax: null, linesMax: null } })).decision, "ask");
});

test("the denial of a long preview names the command of its kind and the stored path", async () => {
  const limits = { textMax: 10, linesMax: null };
  const cases = {
    "pr-round": "calmer pr round 7 --apply ",
    "contribute-send": "calmer contribute send --apply ",
    cleanup: "calmer cleanup --apply ",
    "config-change": "calmer config set permissions.merge scoped --apply ",
  };
  for (const [kind, command] of Object.entries(cases)) {
    const preview = await make(kind);
    const long = await run(preview, { limits });
    assert.equal(long.decision, "deny", kind);
    assert.ok(long.reason.includes(command + preview.id), kind);
    assert.ok(long.reason.includes("previews/" + preview.id + ".json in your Calmer home"), kind);
    assert.ok(long.reason.startsWith("this preview is longer than one question can show."), kind);
    assert.equal(commandOf(preview), command + preview.id);
  }
});

test("the limits of each client decide, and a client with no limit asks whatever the length", async () => {
  const replies = Array.from({ length: 20 }, (_, at) => "Reply " + at + ": " + "y".repeat(60));
  const big = await make("pr-round", { replies });
  const small = await make("pr-round");
  for (const [client, facts] of Object.entries(CLIENT_FACTS)) {
    const limits = { textMax: facts.askTextMax, linesMax: facts.askLinesMax };
    assert.equal((await run(small, { limits })).decision, "ask", client);
    assert.equal((await run(big, { limits })).decision, facts.askTextMax === null ? "ask" : "deny", client);
  }
});

test("the length counts one line for each 80 characters of a line", () => {
  assert.equal(countLines(""), 1);
  assert.equal(countLines("x".repeat(80)), 1);
  assert.equal(countLines("x".repeat(81)), 2);
  assert.equal(countLines("x".repeat(160) + "\nb"), 3);
  assert.equal(fits("x".repeat(81), { textMax: 81, linesMax: 2 }), true);
  assert.equal(fits("x".repeat(81), { textMax: 81, linesMax: 1 }), false);
  assert.equal(fits("x".repeat(500), undefined), true);
});

function fileAtomic() {
  return {
    async writeKind(kind, path, value) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify(value));
      return { path };
    },
    readKind(kind, path) {
      try {
        return { status: "ok", value: JSON.parse(readFileSync(path, "utf8")) };
      } catch {
        return { status: "missing" };
      }
    },
    removeKind(kind, path) {
      rmSync(path, { force: true });
    },
  };
}

test("a preview that a newer round replaced is not held, so its apply is denied", async () => {
  const home = tmp();
  const atomic = fileAtomic();
  const older = await make("pr-round", {}, { home });
  const newer = await make("pr-round", { replies: ["A newer reply"] }, { home });
  await writePreview({ atomic, home, preview: older });
  await writePreview({ atomic, home, preview: newer });
  const read = (id) => readStoredPreview({ atomic, home, id });
  const gate = (id) => gatePreview({ id, readPreview: read, mask: identity, now: T0 + 1000, repo: REPO, session: SESSION, home, resolveHome: keep });
  refused(await gate(older.id), "missing");
  assert.equal((await gate(newer.id)).decision, "ask");
});

test("the hook reads its own home only, and a preview copied into a second home has another digest", async () => {
  const own = tmp();
  const other = tmp();
  const atomic = fileAtomic();
  const copied = await make("cleanup", {}, { home: other });
  await writePreview({ atomic, home: other, preview: copied });
  const gate = (home) => gatePreview({ id: copied.id, readPreview: (id) => readStoredPreview({ atomic, home: own, id }), mask: identity, now: T0 + 1000, repo: REPO, session: SESSION, home, resolveHome: keep });
  refused(await gate(own), "missing");
  const here = await make("cleanup", {}, { home: own });
  assert.notEqual(here.id, copied.id);
  const edited = structuredClone(copied);
  edited.bound.home = own;
  await writePreview({ atomic, home: own, preview: edited });
  refused(await gatePreview({ id: edited.id, readPreview: (id) => readStoredPreview({ atomic, home: own, id }), mask: identity, now: T0 + 1000, repo: REPO, session: SESSION, home: own, resolveHome: keep }), "digest");
});

test("the reason of a refusal holds nothing of the preview and a binding that is off is not a refusal", async () => {
  const preview = await make("pr-round", { replies: ["secret-looking reply text"] });
  const gone = await run(preview, { readPreview: () => null });
  assert.ok(!gone.reason.includes("secret-looking"));
  assert.ok(gone.reason.length <= REASON_MAX);
  const unbound = await make("pr-round", {}, { session: null });
  assert.equal((await run(unbound, { session: "any-session" })).decision, "ask");
});
