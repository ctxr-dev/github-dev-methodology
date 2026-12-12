import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { withFirstSeen } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/first-seen.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { OLD, snapshotOf } from "./lib/snapshots.mjs";

const SKILL = join(import.meta.dirname, "..", "..", "plugins", "calmer", "skills", "calmer");
const sinks = loadSinks(join(SKILL, "assets", "sinks"));
const masker = { mask: async (text) => text, scan: async () => ({ hits: [], complete: true }) };
const identity = { host: "github.com", owner: "o", repo: "r" };
const FIRST = "2026-12-01T09:00:00.000Z";
const LATER = "2026-12-01T09:18:00.000Z";

function homeOf(t) {
  const dir = mkdtempSync(join(tmpdir(), "first-seen-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { home: dir, atomic: createFsAtomic({ sinks, masker }) };
}

const hostAt = (headPushedAt, extra = {}) => ({ snapshot: async () => snapshotOf({ headPushedAt, ...extra }), other: () => "kept" });
const wrapped = (store, host) => withFirstSeen({ ctx: { runtime: store }, changeHost: host });
const folderOf = (store) => readdirSync(join(store.home, "state", "first-seen"));

test("a head that an earlier process saw keeps its first-seen time, so the 15-minute windows can close across bounded calls", async (t) => {
  const store = homeOf(t);
  assert.equal((await wrapped(store, hostAt(FIRST)).snapshot("o/r#7")).headPushedAt, FIRST);
  assert.equal((await wrapped(store, hostAt(LATER)).snapshot("o/r#7")).headPushedAt, FIRST);
  assert.equal(folderOf(store).length, 1);
});

test("a new head starts a new clock and drops the file of the old head", async (t) => {
  const store = homeOf(t);
  await wrapped(store, hostAt(FIRST)).snapshot("o/r#7");
  const next = await wrapped(store, hostAt(LATER, { headSha: OLD })).snapshot("o/r#7");
  assert.equal(next.headPushedAt, LATER);
  assert.equal(folderOf(store).length, 1);
  assert.equal((await wrapped(store, hostAt("2026-12-01T09:30:00.000Z", { headSha: OLD })).snapshot("o/r#7")).headPushedAt, LATER);
});

test("a push time that GitHub holds and that is older than the first sighting is kept", async (t) => {
  const store = homeOf(t);
  await wrapped(store, hostAt(LATER)).snapshot("o/r#7");
  assert.equal((await wrapped(store, hostAt(FIRST)).snapshot("o/r#7")).headPushedAt, FIRST);
});

test("two pull requests keep two clocks", async (t) => {
  const store = homeOf(t);
  await wrapped(store, hostAt(FIRST)).snapshot("o/r#7");
  const other = await wrapped(store, hostAt(LATER, { id: "github.com/o/r#8" })).snapshot("o/r#8");
  assert.equal(other.headPushedAt, LATER);
  assert.equal(folderOf(store).length, 2);
});

test("a runtime with no home or no atomic store leaves the change host as it is", (t) => {
  const store = homeOf(t);
  const host = hostAt(FIRST);
  assert.equal(withFirstSeen({ ctx: { runtime: {} }, changeHost: host }), host);
  assert.equal(withFirstSeen({ ctx: { runtime: { home: store.home } }, changeHost: host }), host);
});

test("the wrapped host keeps its other methods", (t) => {
  assert.equal(wrapped(homeOf(t), hostAt(FIRST)).other(), "kept");
});

test("pr watch: the second bounded call reads the push time that the first call recorded", async (t) => {
  const store = homeOf(t);
  const seenBy = [];
  const callAt = async (headPushedAt) => {
    const provider = createFakeProvider();
    provider.changeHost.snapshot = async () => snapshotOf({ headPushedAt });
    const attention = async (snapshot) => {
      seenBy.push(snapshot.headPushedAt);
      return { verdict: "waiting", event: "review", reason: "review_pending", needs_you: false, exit: 3, since: FIRST, who: [] };
    };
    return watch.run(["7", "--events", "--bounded", "1"], { changeHost: provider.changeHost, identity, runtime: { config: () => undefined, ...store }, attention, sleep: async () => {}, random: () => 0.5, now: () => Date.parse(headPushedAt), output: { line: async () => {} } });
  };
  await callAt(FIRST);
  await callAt(LATER);
  assert.deepEqual([...new Set(seenBy)], [FIRST]);
});
