import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { loggedOverrides, logOverride, overrideFile } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/override.mjs";
import { SCRIPTS, inputOf } from "./lib/world.mjs";

const sinks = loadSinks(join(SCRIPTS, "..", "assets", "sinks"));
const masker = { mask: async (text) => text, scan: async () => ({ hits: [], complete: true }) };
const PR = "github.com/o/r#12";

function home(t) {
  const dir = mkdtempSync(join(tmpdir(), "overrides-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("a gate override is logged per pull request and read back sorted", async (t) => {
  const dir = home(t);
  const atomic = createFsAtomic({ sinks, masker });
  await logOverride({ atomic, home: dir, pr: PR, thread: "T2", who: "octo", at: "2026-12-01T09:00:00.000Z" });
  await logOverride({ atomic, home: dir, pr: PR, thread: "T1", who: "octo", at: "2026-12-01T09:01:00.000Z" });
  await logOverride({ atomic, home: dir, pr: "github.com/o/r#99", thread: "T9", who: "octo", at: "2026-12-01T09:02:00.000Z" });
  assert.deepEqual(loggedOverrides({ atomic, home: dir, pr: PR }), ["T1", "T2"]);
  assert.deepEqual(loggedOverrides({ atomic, home: dir, pr: "github.com/o/r#5" }), []);
  assert.equal(readdirSync(join(dir, "overrides")).length, 2);
  assert.match(overrideFile(dir, "../../etc", "../x"), /overrides\/[0-9a-f]{16}\/[0-9a-f]{16}\.json$/);
});

test("a logged override clears the gate thread it names and no other", async (t) => {
  const dir = home(t);
  const atomic = createFsAtomic({ sinks, masker });
  await logOverride({ atomic, home: dir, pr: PR, thread: "T1", who: "octo", at: "2026-12-01T09:00:00.000Z" });
  const bot = { id: "b1", login: "reviewer[bot]", kind: "bot", association: "none", writeAccess: false };
  const thread = (id) => ({ id, author: bot, resolved: false, outdated: false, lastAuthor: bot, commenters: [bot], severity: "top" });
  const input = (threads) => inputOf({ patch: { threads }, reviewers: { "bot-gate": "@bot-gate" }, policy: { overrides: loggedOverrides({ atomic, home: dir, pr: PR }) } });
  assert.equal(attention(input([thread("T1")])).verdict, "ready");
  assert.notEqual(attention(input([thread("T1"), thread("T2")])).verdict, "ready");
});
