import assert from "node:assert/strict";
import { chmodSync, mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SETTINGS_STATE, homeHoldsSettings, loadSettingsState } from "../../plugins/calmer/skills/calmer/scripts/core/authority/sentinel-state.mjs";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";

const SENTINEL = ".calmer.configured";

function machine(t, { sentinel, home = "calmer-home", files = {} } = {}) {
  const account = tmpDir(t, "sentinel-account-");
  const homePath = join(account, home);
  if (sentinel !== undefined) writeFiles(account, { [SENTINEL]: typeof sentinel === "function" ? sentinel(homePath) : sentinel });
  writeFiles(homePath, files);
  return { account, homePath };
}

const named = (path) => `${path}\n`;
const stateOf = (given) => loadSettingsState({ account: given.account });

test("the three states are named once", () => {
  assert.deepEqual(SETTINGS_STATE, { never: "never-configured", configured: "configured", vanished: "vanished" });
});

test("a missing sentinel means that Calmer was never configured, whatever the folders hold", (t) => {
  const given = machine(t, { files: { "config.json": "{}" } });
  assert.deepEqual(stateOf(given), { state: "never-configured", home: null });
});

test("a missing sentinel reads no home", (t) => {
  const given = machine(t);
  const probed = [];
  assert.equal(loadSettingsState({ account: given.account, holdsSettings: (home) => probed.push(home) }).state, "never-configured");
  assert.deepEqual(probed, []);
});

test("a sentinel that is empty, relative, a legacy line or a lone newline is the vanished state with no home", (t) => {
  for (const sentinel of ["", "\n", "calmer-home\n", "./h\n", "~/.calmer\n", "configured 12\n"]) {
    const given = machine(t, { sentinel, files: { "config.json": "{}" } });
    assert.deepEqual(stateOf(given), { state: "vanished", home: null }, JSON.stringify(sentinel));
  }
});

test("a sentinel that names a missing folder or a folder with no settings is the vanished state", (t) => {
  const missing = machine(t, { sentinel: (home) => named(`${home}-gone`), files: { "config.json": "{}" } });
  assert.equal(stateOf(missing).state, "vanished");
  const empty = machine(t, { sentinel: named });
  assert.deepEqual(stateOf(empty), { state: "vanished", home: join(empty.account, "calmer-home") });
  const other = machine(t, { sentinel: named, files: { "state/switch.json": "{}", "profiles/p.json": "{}", "orgs/github.com/o/config.json": "{}", "previews/a.json": "{}" } });
  assert.equal(stateOf(other).state, "vanished");
});

test("a global file or any repo layer file in the named home is a configured machine", (t) => {
  const withGlobal = machine(t, { sentinel: named, files: { "config.json": "{}" } });
  assert.deepEqual(stateOf(withGlobal), { state: "configured", home: join(withGlobal.account, "calmer-home") });
  const withRepoLayer = machine(t, { sentinel: named, files: { "repos/github.com/o/r/config.json": "{}" } });
  assert.equal(stateOf(withRepoLayer).state, "configured");
  const both = machine(t, { sentinel: named, files: { "config.json": "{}", "repos/github.com/o/r/config.json": "{}" } });
  assert.equal(stateOf(both).state, "configured");
});

test("empty repo layer folders hold no settings and a folder where the global file belongs is no file", (t) => {
  const folders = machine(t, { sentinel: named });
  mkdirSync(join(folders.homePath, "repos", "github.com", "o", "r"), { recursive: true });
  assert.equal(stateOf(folders).state, "vanished");
  const wrongKind = machine(t, { sentinel: named });
  mkdirSync(join(wrongKind.homePath, "config.json"), { recursive: true });
  assert.equal(stateOf(wrongKind).state, "vanished");
});

test("a link to a folder is not followed and a link to a file is a file", (t) => {
  const looped = machine(t, { sentinel: named });
  mkdirSync(join(looped.homePath, "repos"), { recursive: true });
  symlinkSync(looped.homePath, join(looped.homePath, "repos", "again"));
  assert.equal(stateOf(looped).state, "vanished");
  const linked = machine(t, { sentinel: named, files: { "real.json": "{}" } });
  symlinkSync(join(linked.homePath, "real.json"), join(linked.homePath, "config.json"));
  assert.equal(stateOf(linked).state, "configured");
});

test("a redirected home never lowers a lock: the named home decides and the default home is not asked", (t) => {
  const account = tmpDir(t, "sentinel-redirect-");
  const elsewhere = tmpDir(t, "sentinel-elsewhere-");
  writeFiles(account, { [SENTINEL]: named(elsewhere), ".calmer/config.json": "{}" });
  assert.deepEqual(loadSettingsState({ account }), { state: "vanished", home: elsewhere });
  writeFiles(elsewhere, { "config.json": "{}" });
  assert.deepEqual(loadSettingsState({ account }), { state: "configured", home: elsewhere });
});

test("the lookup uses the account folder it is given and never the HOME variable or CALMER_HOME", (t) => {
  const saved = { HOME: process.env.HOME, CALMER_HOME: process.env.CALMER_HOME };
  t.after(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const real = machine(t, { sentinel: named, files: { "config.json": "{}" } });
  const planted = machine(t, { sentinel: named });
  process.env.HOME = planted.account;
  process.env.CALMER_HOME = planted.homePath;
  assert.deepEqual(stateOf(real), { state: "configured", home: real.homePath });
  const never = tmpDir(t, "sentinel-never-");
  assert.deepEqual(loadSettingsState({ account: never }), { state: "never-configured", home: null });
});

test("a lookup that throws reaches the caller and is never read as a state", (t) => {
  const asDirectory = tmpDir(t, "sentinel-dir-");
  mkdirSync(join(asDirectory, SENTINEL));
  assert.throws(() => loadSettingsState({ account: asDirectory }), { code: "EISDIR" });
  const broken = new Error("account lookup failed");
  assert.throws(() => loadSettingsState({ account: "/a", sentinel: () => { throw broken; } }), broken);
  assert.throws(() => loadSettingsState({ account: "/a", sentinel: () => ({ state: "ok", home: "/h" }), holdsSettings: () => { throw broken; } }), broken);
});

test("a home that cannot be read is a failure and not a state", (t) => {
  if (process.getuid?.() === 0) return t.skip("root reads every folder");
  const given = machine(t, { sentinel: named, files: { "repos/github.com/o/r/config.json": "{}" } });
  const locked = join(given.homePath, "repos", "github.com");
  chmodSync(locked, 0);
  try {
    assert.throws(() => homeHoldsSettings(given.homePath), { code: "EACCES" });
  } finally {
    chmodSync(locked, 0o755);
  }
});

test("the sentinel states of the core path reader that the rule does not name count as vanished", () => {
  for (const state of ["legacy", "invalid"]) assert.equal(loadSettingsState({ account: "/a", sentinel: () => ({ state, home: null }) }).state, "vanished", state);
  assert.equal(loadSettingsState({ account: "/a", sentinel: () => ({ state: "missing", home: null }) }).state, "never-configured");
});
