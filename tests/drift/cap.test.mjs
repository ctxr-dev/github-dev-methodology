import assert from "node:assert/strict";
import { test } from "node:test";
import { capAuthority, lockRowIds, sessionCheckDue } from "../../plugins/calmer/skills/calmer/scripts/core/drift/cap.mjs";
import { applyResults, emptyState, setStatus } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { NOW, broken, later, loadedOk, passing, row, warning } from "./lib/rows.mjs";

const claudeLock = row({ id: "claude.plugin-manifest", surface: "claude", client: "claude", lock: true });
const codexLock = row({ id: "codex.rules-engine", surface: "codex", client: "codex", lock: true });
const ghLock = row({ id: "gh.api-options", surface: "gh", lock: true });
const feature = row({ id: "git.merge-tree-options", surface: "git", lock: false });
const rows = [claudeLock, codexLock, ghLock, feature];
const cap = (authority, loaded, client = "claude") => capAuthority({ authority, loaded, rows, client });
const stateWith = (...failing) => {
  const state = emptyState();
  applyResults(state, failing.map((found) => broken(found)), NOW);
  return loadedOk(state);
};

test("with nothing broken every level stays as configured", () => {
  for (const authority of ["never", "ask", "scoped"]) assert.equal(cap(authority, loadedOk(emptyState())), authority);
});

test("a broken lock for this client lowers scoped to ask and never raises or lowers the rest", () => {
  const loaded = stateWith(claudeLock);
  assert.deepEqual(["scoped", "ask", "never"].map((level) => cap(level, loaded)), ["ask", "ask", "never"]);
});

test("a value that is not a level is handed back unchanged", () => {
  const loaded = stateWith(claudeLock);
  for (const value of [null, undefined, "always", "", 5]) assert.equal(cap(value, loaded), value);
});

test("a broken lock of another client does not cap, a tool shared by all clients does", () => {
  assert.equal(cap("scoped", stateWith(codexLock), "claude"), "scoped");
  assert.equal(cap("scoped", stateWith(codexLock), "codex"), "ask");
  assert.equal(cap("scoped", stateWith(ghLock), "claude"), "ask");
  assert.equal(cap("scoped", stateWith(ghLock), "omp"), "ask");
});

test("a broken row that is no lock never caps", () => {
  assert.equal(cap("scoped", stateWith(feature)), "scoped");
});

test("a warning on a lock row does not cap", () => {
  const state = emptyState();
  applyResults(state, [warning(claudeLock, "deprecated")], NOW);
  assert.equal(cap("scoped", loadedOk(state)), "scoped");
});

test("a check that could not run is no evidence and does not cap", () => {
  const state = emptyState();
  applyResults(state, [{ row: claudeLock, status: "unknown", detail: "claude is not installed" }], NOW);
  assert.equal(cap("scoped", loadedOk(state)), "scoped");
});

test("dismissing or reporting never lifts the cap and only a passing check does", () => {
  const loaded = stateWith(claudeLock);
  setStatus(loaded.state, "claude@unknown", "dismissed", NOW);
  assert.equal(cap("scoped", loaded), "ask");
  setStatus(loaded.state, "claude@unknown", "reported", NOW);
  assert.equal(cap("scoped", loaded), "ask");
  applyResults(loaded.state, [passing(claudeLock)], later(1));
  assert.equal(cap("scoped", loaded), "scoped");
});

test("a resolved group does not cap and a relapse caps again", () => {
  const loaded = stateWith(claudeLock);
  applyResults(loaded.state, [passing(claudeLock)], later(1));
  assert.equal(cap("scoped", loaded), "scoped");
  applyResults(loaded.state, [broken(claudeLock)], later(2));
  assert.equal(cap("scoped", loaded), "ask");
  const resolvedWithBrokenRow = stateWith(claudeLock);
  Object.values(resolvedWithBrokenRow.state.groups).forEach((group) => Object.assign(group, { status: "resolved" }));
  assert.equal(cap("scoped", resolvedWithBrokenRow), "scoped");
});

test("a file that is missing, unreadable, corrupt or newer means capped until a check passes", () => {
  const outcome = (run) => {
    try {
      return run();
    } catch (error) {
      return `threw: ${error.message}`;
    }
  };
  for (const status of ["missing", "unreadable", "corrupt", "newer"]) {
    assert.deepEqual(["scoped", "ask", "never"].map((level) => outcome(() => cap(level, { status }))), ["ask", "ask", "never"], status);
    assert.equal(outcome(() => cap("scoped", { status }, "omp")), "ask", status);
  }
});

test("a deleted state file gains nothing: it caps exactly like a file with a broken lock", () => {
  const withBroken = cap("scoped", stateWith(ghLock));
  const deleted = cap("scoped", { status: "missing" });
  assert.equal(deleted, withBroken);
});

test("the lock rows of a client are the lock rows of that client and the shared ones", () => {
  assert.deepEqual([...lockRowIds(rows, "claude")].sort(), ["claude.plugin-manifest", "gh.api-options"]);
  assert.deepEqual([...lockRowIds(rows, "codex")].sort(), ["codex.rules-engine", "gh.api-options"]);
  assert.deepEqual([...lockRowIds(rows, "omp")], ["gh.api-options"]);
});

test("a file that is not usable makes the next session check due", () => {
  for (const status of ["missing", "unreadable", "corrupt", "newer"]) assert.equal(sessionCheckDue({ status }, NOW), true, status);
});

test("the session check runs at most once in 24 hours", () => {
  const state = emptyState();
  assert.equal(sessionCheckDue(loadedOk(state), NOW), true);
  state.session_checked_at = NOW;
  assert.equal(sessionCheckDue(loadedOk(state), later(1)), false);
  assert.equal(sessionCheckDue(loadedOk(state), later(23.99)), false);
  assert.equal(sessionCheckDue(loadedOk(state), later(24)), true);
  assert.equal(sessionCheckDue(loadedOk(state), later(60)), true);
});

test("a date in the future or a date that is no date is not trusted", () => {
  const state = emptyState();
  state.session_checked_at = later(5);
  assert.equal(sessionCheckDue(loadedOk(state), NOW), true);
  state.session_checked_at = "yesterday";
  assert.equal(sessionCheckDue(loadedOk(state), NOW), true);
});
