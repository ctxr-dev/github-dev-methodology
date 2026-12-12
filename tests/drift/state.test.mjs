import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ON_DISK_VERSION } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import {
  MAX_GROUPS, STATE_VERSION, applyResults, attentionGroups, emptyState, markProposed, openGroups, readState, setStatus, worstSeverity,
} from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { NOW, broken, later, passing, row, warning } from "./lib/rows.mjs";

const apiOptions = row({ id: "gh.api-options" });
const mergeFlags = row({ id: "gh.pr-merge-flags" });
const version = (value) => passing(row({ id: "gh.version", lock: false }), value);
const GROUP = "gh@2.110.0";

test("the state format is the on-disk version of the file seam", () => {
  assert.equal(STATE_VERSION, ON_DISK_VERSION);
  assert.equal(emptyState().v, STATE_VERSION);
});

test("the first failure opens one group and a repeat only counts", () => {
  const state = emptyState();
  assert.deepEqual(applyResults(state, [version("2.110.0"), broken(apiOptions)], NOW), [{ type: "new", id: GROUP }]);
  assert.deepEqual(applyResults(state, [version("2.110.0"), broken(apiOptions)], later(1)), []);
  const [group] = openGroups(state);
  assert.deepEqual([group.seen, group.observed, group.first_seen, group.last_seen], [2, "2.110.0", NOW, later(1)]);
});

test("two failing checks of one tool and version make one group", () => {
  const state = emptyState();
  assert.deepEqual(applyResults(state, [version("2.110.0"), broken(apiOptions), broken(mergeFlags)], NOW), [{ type: "new", id: GROUP }]);
  assert.equal(openGroups(state).length, 1);
  assert.deepEqual(Object.keys(openGroups(state)[0].rows), ["gh.api-options", "gh.pr-merge-flags"]);
});

test("the last version that passed is remembered for the next group", () => {
  const state = emptyState();
  applyResults(state, [version("2.104.0"), passing(apiOptions)], NOW);
  applyResults(state, [version("2.110.0"), broken(apiOptions)], later(24));
  assert.equal(openGroups(state)[0].last_ok, "2.104.0");
});

test("a dismissed group stays quiet for that version and a new version asks again", () => {
  const state = emptyState();
  applyResults(state, [version("2.110.0"), broken(apiOptions)], NOW);
  setStatus(state, GROUP, "dismissed", NOW);
  assert.deepEqual(applyResults(state, [version("2.110.0"), broken(apiOptions)], later(1)), []);
  assert.deepEqual(openGroups(state), []);
  assert.deepEqual(applyResults(state, [version("2.111.0"), broken(apiOptions)], later(2)), [{ type: "new", id: "gh@2.111.0" }]);
});

test("a group is resolved only when every failing check passes again, and a relapse reopens it", () => {
  const state = emptyState();
  applyResults(state, [version("2.110.0"), broken(apiOptions), broken(mergeFlags)], NOW);
  applyResults(state, [passing(apiOptions)], later(1));
  assert.equal(state.groups[GROUP].status, "open");
  applyResults(state, [passing(mergeFlags)], later(2));
  assert.equal(state.groups[GROUP].status, "resolved");
  assert.deepEqual(applyResults(state, [broken(apiOptions)], later(3)), [{ type: "reopened", id: GROUP }]);
  assert.equal(state.groups[GROUP].status, "open");
});

test("a dismissed or reported group resolves when its checks pass", () => {
  for (const status of ["dismissed", "reported"]) {
    const state = emptyState();
    applyResults(state, [version("2.110.0"), broken(apiOptions)], NOW);
    setStatus(state, GROUP, status, NOW);
    applyResults(state, [passing(apiOptions)], later(1));
    assert.equal(state.groups[GROUP].status, "resolved", status);
  }
});

test("a reported group is unresolved and is not shown as a new proposal", () => {
  const state = emptyState();
  applyResults(state, [version("2.110.0"), broken(apiOptions)], NOW);
  setStatus(state, GROUP, "reported", NOW);
  assert.deepEqual(openGroups(state), []);
  assert.deepEqual(attentionGroups(state).map((group) => group.id), [GROUP]);
});

test("a result that could not run changes nothing", () => {
  const state = emptyState();
  applyResults(state, [{ row: apiOptions, status: "unknown", detail: "gh is not installed" }], NOW);
  assert.deepEqual(state, emptyState());
});

test("broken groups sort before heads-ups", () => {
  const state = emptyState();
  applyResults(state, [warning(row({ id: "a", surface: "git" })), broken(row({ id: "b", surface: "gh" }))], NOW);
  assert.deepEqual(openGroups(state).map((group) => worstSeverity(group)), ["broken", "warn"]);
});

test("a row with no tool version is grouped by what it checks", () => {
  const state = emptyState();
  applyResults(state, [broken(row({ id: "github.rest-versions", surface: "github", kind: "rest" })), broken(row({ id: "secrets.pattern-data", surface: "secrets", kind: "data" })), broken(row({ id: "claude.hook-payload", surface: "claude", kind: "events" }))], NOW);
  assert.deepEqual(Object.keys(state.groups).sort(), ["claude@unknown", "github@api", "secrets@data"]);
});

test("a group that was proposed is marked once", () => {
  const state = emptyState();
  applyResults(state, [version("2.110.0"), broken(apiOptions)], NOW);
  markProposed(state, [GROUP], later(1));
  assert.equal(state.groups[GROUP].proposed_at, later(1));
});

test("a long detail and a long output are cut before they are kept", () => {
  const state = emptyState();
  applyResults(state, [broken(apiOptions, { detail: "d".repeat(5000), output: "o".repeat(50_000) })], NOW);
  const kept = state.groups["gh@unknown"].rows["gh.api-options"];
  assert.ok(kept.detail.length <= 500);
  assert.ok(kept.output.length <= 4000);
});

test("only the newest groups are kept and unresolved ones are never dropped", () => {
  const state = emptyState();
  assert.equal(MAX_GROUPS, 50);
  for (let index = 0; index < 55; index += 1) {
    applyResults(state, [version(`1.0.${index}`), broken(apiOptions)], later(index));
    applyResults(state, [passing(apiOptions)], later(index));
  }
  applyResults(state, [version("9.9.9"), broken(apiOptions)], later(1000));
  assert.ok(Object.keys(state.groups).length <= 50);
  assert.equal(state.groups["gh@9.9.9"]?.status, "open");
});

function withFile(t, content) {
  const dir = mkdtempSync(join(tmpdir(), "drift-state-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "drift.json");
  if (content !== undefined) writeFileSync(path, content);
  return { dir, path };
}

const valid = () => JSON.stringify(emptyState());

test("a file that holds a valid state reads back", (t) => {
  const { path } = withFile(t, valid());
  const loaded = readState(path);
  assert.equal(loaded.status, "ok");
  assert.deepEqual(loaded.state, emptyState());
});

test("a file that is not there is missing", (t) => {
  assert.deepEqual(readState(withFile(t).path), { status: "missing" });
});

test("a path that cannot be read is unreadable and not missing", (t) => {
  const { dir } = withFile(t);
  mkdirSync(join(dir, "folder"));
  assert.equal(readState(join(dir, "folder")).status, "unreadable");
  const locked = join(dir, "locked.json");
  writeFileSync(locked, valid());
  chmodSync(locked, 0o000);
  if (process.getuid?.() !== 0) assert.equal(readState(locked).status, "unreadable");
  chmodSync(locked, 0o600);
});

test("text that is not a state is corrupt, whatever way it is wrong", (t) => {
  const state = JSON.parse(valid());
  const bad = [
    "{broken", "", "[]", "7", "null", '"text"', JSON.stringify({ ...state, v: "2" }), JSON.stringify({ ...state, v: 1 }), JSON.stringify({ ...state, groups: [] }), JSON.stringify({ ...state, groups: 5 }),
    JSON.stringify({ ...state, versions: null }), JSON.stringify({ ...state, last_ok: [] }), JSON.stringify({ ...state, session_checked_at: 5 }),
    JSON.stringify({ ...state, groups: { x: { status: "gone", rows: {} } } }), JSON.stringify({ ...state, groups: { x: { status: "open", rows: [] } } }),
    JSON.stringify({ ...state, groups: { x: { status: "open", rows: { r: { severity: "fatal" } } } } }), JSON.stringify({ ...state, groups: { x: 1 } }),
  ];
  for (const text of bad) assert.equal(readState(withFile(t, text).path).status, "corrupt", text);
});

test("a file from a newer Calmer is newer, whatever else it holds", (t) => {
  const loaded = readState(withFile(t, JSON.stringify({ v: STATE_VERSION + 1, groups: "other shape" })).path);
  assert.deepEqual(loaded, { status: "newer", version: STATE_VERSION + 1 });
});

test("reading a corrupt or newer file leaves it, and its folder, exactly as it was", (t) => {
  for (const text of ["{broken", JSON.stringify({ v: 99 })]) {
    const { dir, path } = withFile(t, text);
    readState(path);
    assert.equal(readFileSync(path, "utf8"), text);
    assert.deepEqual(readdirSync(dir), ["drift.json"]);
  }
});
